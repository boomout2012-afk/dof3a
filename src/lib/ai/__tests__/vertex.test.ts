import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VertexProvider } from "../vertex";
import { GeminiProvider } from "../gemini";
import { getProvider, _resetProvider } from "../index";
import { quizOutputJsonSchema } from "@/lib/quiz-output";

const mocks = vi.hoisted(() => ({ headers: vi.fn(), authOptions: vi.fn() }));
vi.mock("googleapis", () => ({ google: { auth: {
  GoogleAuth: class {
    constructor(options: unknown) { mocks.authOptions(options); }
    getRequestHeaders(url: string) { return mocks.headers(url); }
  },
} } }));

const completed = (text: string) => Response.json({
  candidates: [{ finishReason: "STOP", content: { parts: [{ text }] } }],
});
const vector = Array.from({ length: 768 }, (_, i) => i / 768);
const vectorResponse = (values: unknown) => Response.json({ predictions: [{ embeddings: { values } }] });

beforeEach(() => {
  vi.stubEnv("GOOGLE_CLOUD_PROJECT", "test-project");
  vi.stubEnv("GOOGLE_CLOUD_LOCATION", "global");
  vi.stubEnv("VERTEX_MODEL", "gemini-4-argon");
  vi.stubEnv("VERTEX_EMBED_LOCATION", "us-central1");
  vi.stubEnv("VERTEX_SERVICE_ACCOUNT_JSON", "");
  vi.stubEnv("VERTEX_WIF_PROVIDER", "");
  vi.stubEnv("VERTEX_WIF_SERVICE_ACCOUNT", "");
  vi.stubEnv("GEMINI_API_KEY", "must-not-be-used");
  mocks.headers.mockReset().mockResolvedValue(new Headers({ Authorization: "Bearer synthetic-oauth-token" }));
  mocks.authOptions.mockReset();
  _resetProvider();
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); vi.useRealTimers(); _resetProvider(); });

describe("opt-in Google Cloud provider", () => {
  it("leaves Gemini as the default and selects Vertex only explicitly", () => {
    vi.stubEnv("AI_PROVIDER", "");
    expect(getProvider()).toBeInstanceOf(GeminiProvider);
    expect(getProvider()).not.toBeInstanceOf(VertexProvider);
    _resetProvider();
    vi.stubEnv("AI_PROVIDER", "vertex");
    const provider = getProvider();
    expect(provider).toBeInstanceOf(VertexProvider);
    expect(getProvider()).toBe(provider);
    expect(mocks.authOptions).not.toHaveBeenCalled();
  });

  it("uses the scoped global endpoint, OAuth and Argon LOW thinking for text", async () => {
    const fetch = vi.fn().mockResolvedValue(completed("مرحبا"));
    vi.stubGlobal("fetch", fetch);
    expect(await new VertexProvider().generateText("Question", "Instruction")).toBe("مرحبا");
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe("https://aiplatform.googleapis.com/v1/projects/test-project/locations/global/publishers/google/models/gemini-4-argon:generateContent");
    expect(Object.fromEntries(init.headers)).toEqual({ "content-type": "application/json", authorization: "Bearer synthetic-oauth-token" });
    expect(mocks.headers).toHaveBeenCalledWith(url);
    expect(url).not.toContain("synthetic-oauth-token");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(JSON.parse(init.body)).toEqual({
      contents: [{ role: "user", parts: [{ text: "Question" }] }],
      systemInstruction: { parts: [{ text: "Instruction" }] },
      generationConfig: { thinkingConfig: { thinkingLevel: "LOW" } },
    });
    expect(init.body).not.toContain("thinkingBudget");
    expect(mocks.authOptions).toHaveBeenCalledWith({
      projectId: "test-project", scopes: ["https://www.googleapis.com/auth/cloud-platform"],
    });
  });

  it("preserves schema-constrained JSON and math with the Argon thinking configuration", async () => {
    const quiz = [{ question: String.raw`احسب \(\frac{1}{2}\)` }];
    const fetch = vi.fn().mockResolvedValue(completed(JSON.stringify(quiz)));
    vi.stubGlobal("fetch", fetch);
    expect(await new VertexProvider().generateJSON("Quiz", quizOutputJsonSchema)).toEqual(quiz);
    expect(JSON.parse(fetch.mock.calls[0][1].body).generationConfig).toEqual({
      thinkingConfig: { thinkingLevel: "LOW" }, responseMimeType: "application/json", responseJsonSchema: quizOutputJsonSchema,
    });
  });

  it("reads SSE text parts and requires a successful completion marker", async () => {
    const events = [
      { candidates: [{ content: { parts: [{ text: "hidden", thought: true }, { text: "مرحبا " }] } }] },
      { candidates: [{ finishReason: "STOP", content: { parts: [{ text: "دفعة" }] } }] },
    ];
    const fetch = vi.fn().mockResolvedValue(new Response(events.map(e => `data: ${JSON.stringify(e)}\n\n`).join("")));
    vi.stubGlobal("fetch", fetch);
    let answer = "";
    for await (const part of await new VertexProvider().generateTextStream("Question", "System")) answer += part.text();
    expect(answer).toBe("مرحبا دفعة");
    expect(fetch.mock.calls[0][0]).toContain(":streamGenerateContent?alt=sse");
    expect(JSON.parse(fetch.mock.calls[0][1].body).generationConfig).toEqual({ thinkingConfig: { thinkingLevel: "LOW" } });
  });

  it("rejects truncated streaming output through the shared parser", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response('data: {"candidates":[{"content":{"parts":[{"text":"partial"}]}}]}\n\n')));
    const consume = async () => { for await (const part of await new VertexProvider().generateTextStream("Question")) void part; };
    await expect(consume()).rejects.toThrow("incomplete");
  });

  it("supports configured model/region without imposing Argon settings on other models", async () => {
    vi.stubEnv("VERTEX_MODEL", "gemini-2.5-flash"); vi.stubEnv("GOOGLE_CLOUD_LOCATION", "us-central1");
    const fetch = vi.fn().mockResolvedValue(completed("answer"));
    vi.stubGlobal("fetch", fetch);
    await new VertexProvider().generateText("Question");
    expect(fetch.mock.calls[0][0]).toBe("https://us-central1-aiplatform.googleapis.com/v1/projects/test-project/locations/us-central1/publishers/google/models/gemini-2.5-flash:generateContent");
    expect(JSON.parse(fetch.mock.calls[0][1].body)).not.toHaveProperty("generationConfig");
  });

  it("loads a whitelisted service account credential and reuses its auth client", async () => {
    const credential = { type: "service_account", client_email: "runtime@test.iam.gserviceaccount.com",
      private_key: "-----BEGIN PRIVATE KEY-----\nsynthetic\n-----END PRIVATE KEY-----" };
    vi.stubEnv("VERTEX_SERVICE_ACCOUNT_JSON", JSON.stringify({ ...credential, token_uri: "https://not-google.invalid/token" }));
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => completed("answer")));
    const provider = new VertexProvider();
    await provider.generateText("one"); await provider.generateText("two");
    expect(mocks.authOptions).toHaveBeenCalledOnce();
    expect(mocks.authOptions.mock.calls[0][0].credentials).toEqual(credential);
    expect(mocks.headers).toHaveBeenCalledTimes(2);
  });

  it.each(["bad-secret-json", JSON.stringify({ type: "external_account", private_key: "PRIVATE" })])("rejects malformed credential JSON without echoing it", value => {
    vi.stubEnv("VERTEX_SERVICE_ACCOUNT_JSON", value);
    expect(() => new VertexProvider()).toThrow("valid service account credential");
    try { new VertexProvider(); } catch (error) { expect(String(error)).not.toContain(value); }
  });

  it.each(["GOOGLE_CLOUD_PROJECT", "GOOGLE_CLOUD_LOCATION", "VERTEX_MODEL", "VERTEX_EMBED_LOCATION"])("rejects path/host injection in %s", name => {
    vi.stubEnv(name, "evil.example/../other?key=secret");
    expect(() => new VertexProvider()).toThrow(/valid|region/);
  });

  it("fails with an actionable sanitized OAuth error and never uses the Gemini key", async () => {
    mocks.headers.mockRejectedValue(new Error("private credential content"));
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    const provider = new VertexProvider();
    await expect(provider.generateEmbedding("query")).rejects.toThrow("Configure ADC, Vercel workload identity federation");
    await expect(provider.generateText("question")).rejects.not.toThrow("private credential content");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("cancels while OAuth is pending without making a provider request", async () => {
    mocks.headers.mockReturnValue(new Promise(() => {}));
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    const controller = new AbortController();
    const result = new VertexProvider().generateText("question", undefined, { signal: controller.signal });
    const assertion = expect(result).rejects.toThrow("cancelled");
    controller.abort();
    await assertion;
    expect(fetch).not.toHaveBeenCalled();
  });

  it("bounds embedding authentication by its timeout", async () => {
    vi.useFakeTimers();
    vi.spyOn(AbortSignal, "timeout").mockImplementation(ms => {
      const controller = new AbortController(); setTimeout(() => controller.abort(), ms); return controller.signal;
    });
    mocks.headers.mockReturnValue(new Promise(() => {}));
    const result = new VertexProvider().generateEmbedding("query");
    const assertion = expect(result).rejects.toThrow("cancelled");
    await vi.advanceTimersByTimeAsync(10_000);
    await assertion;
  });

  it("does not retry permission failures or disclose their response bodies", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response("private detail", { status: 403 }));
    vi.stubGlobal("fetch", fetch);
    await expect(new VertexProvider().generateText("Question")).rejects.toThrow("Check the Agent Platform API");
    expect(fetch).toHaveBeenCalledOnce();
  });

  it("uses the scoped embedding predict endpoint with OAuth and preserves task omission", async () => {
    const fetch = vi.fn().mockResolvedValue(vectorResponse(vector));
    vi.stubGlobal("fetch", fetch);
    expect(await new VertexProvider().generateEmbedding("curriculum query")).toEqual(vector);
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe("https://us-central1-aiplatform.googleapis.com/v1/projects/test-project/locations/us-central1/publishers/google/models/gemini-embedding-001:predict");
    expect(init.headers.get("authorization")).toBe("Bearer synthetic-oauth-token");
    expect(JSON.parse(init.body)).toEqual({
      instances: [{ content: "curriculum query" }], parameters: { outputDimensionality: 768, autoTruncate: false },
    });
    expect(init.body).not.toMatch(/task_type|taskType/);
  });

  it.each([[], [0.1], Array(3072).fill(0), Array(768).fill("invalid"), null])("rejects unusable embedding vectors (%#)", async values => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(vectorResponse(values)));
    await expect(new VertexProvider().generateEmbedding("query")).rejects.toThrow("768 finite values");
  });

  it("rejects nonfinite embedding values", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true,
      json: async () => ({ predictions: [{ embeddings: { values: [...vector.slice(1), Infinity] } }] }),
    }));
    await expect(new VertexProvider().generateEmbedding("query")).rejects.toThrow("768 finite values");
  });

  it("forwards Google-auth quota headers without overriding the configured project", async () => {
    mocks.headers.mockResolvedValue(new Headers({
      Authorization: "Bearer synthetic-oauth-token", "x-goog-user-project": "adc-quota-project",
    }));
    const fetch = vi.fn().mockResolvedValue(completed("answer"));
    vi.stubGlobal("fetch", fetch);
    await new VertexProvider().generateText("Question");
    expect(fetch.mock.calls[0][1].headers.get("x-goog-user-project")).toBe("adc-quota-project");
  });

  it("rejects missing authorization rather than sending an anonymous provider request", async () => {
    mocks.headers.mockResolvedValue(new Headers({ "x-goog-user-project": "adc-quota-project" }));
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    await expect(new VertexProvider().generateEmbedding("query")).rejects.toThrow("OAuth authentication unavailable");
    expect(fetch).not.toHaveBeenCalled();
  });
});
