import React, { type ReactElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  slots: [] as unknown[], cursor: 0, effects: [] as (() => void)[],
  fetch: vi.fn(), push: vi.fn(), dispatch: vi.fn(),
  savedSession: false, sessionId: "session-a",
}));

vi.mock("react", async original => {
  const react = await original<typeof import("react")>();
  const same = (a?: unknown[], b?: unknown[]) =>
    Boolean(a && b && a.length === b.length && a.every((value, i) => Object.is(value, b[i])));
  return {
    ...react,
    useState: (initial: unknown) => {
      const slot = mocks.cursor++;
      if (!(slot in mocks.slots)) mocks.slots[slot] = initial;
      return [mocks.slots[slot], (value: unknown) => {
        mocks.slots[slot] = typeof value === "function" ? value(mocks.slots[slot]) : value;
      }];
    },
    useRef: (initial: unknown) => {
      const slot = mocks.cursor++;
      if (!(slot in mocks.slots)) mocks.slots[slot] = { current: initial };
      return mocks.slots[slot];
    },
    useCallback: (callback: unknown, deps: unknown[]) => {
      const slot = mocks.cursor++;
      const old = mocks.slots[slot] as { callback: unknown; deps: unknown[] } | undefined;
      if (!old || !same(old.deps, deps)) mocks.slots[slot] = { callback, deps };
      return (mocks.slots[slot] as { callback: unknown }).callback;
    },
    useEffect: (effect: () => (() => void) | void, deps?: unknown[]) => {
      const slot = mocks.cursor++;
      const old = mocks.slots[slot] as { deps?: unknown[]; cleanup?: () => void } | undefined;
      if (!old || !same(old.deps, deps)) mocks.effects.push(() => {
        old?.cleanup?.();
        mocks.slots[slot] = { deps, cleanup: effect() };
      });
    },
  };
});
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push }),
  useParams: () => ({ sessionId: mocks.sessionId }),
}));
vi.mock("@/contexts/UserProfileContext", () => ({ useProfile: () => ({ subjects: [], profile: null }) }));
vi.mock("@/components/MathMarkdown", () => ({ default: () => null }));
vi.mock("@/components/LogoMark", () => ({ default: () => null }));
vi.mock("@/components/dashboard/UsageCredits", () => ({ default: () => null }));
vi.mock("@/components/chat/CitationCard", () => ({ default: () => null }));
vi.mock("@/components/chat/ChatSessions", () => ({ default: () => null }));

import ChatPage from "@/app/(authenticated)/chat/page";
import ChatSessionPage from "@/app/(authenticated)/chat/[sessionId]/page";
import ChatSessions from "@/components/chat/ChatSessions";

type ElementProps = {
  children?: ReactNode; content?: string; className?: string; disabled?: boolean; value?: string;
  onClick?: () => Promise<void>; onChange?: (event: { target: { value: string } }) => void;
  onNewChat?: () => void; onSelectSession?: (sessionId: string) => void; activeSessionId?: string | null;
};
function elements(node: ReactNode): ReactElement<ElementProps>[] {
  return React.Children.toArray(node).flatMap(child =>
    React.isValidElement<ElementProps>(child) ? [child, ...elements(child.props.children)] : []);
}
function text(node: ReactNode): string {
  return React.Children.toArray(node).map(child => {
    if (typeof child === "string" || typeof child === "number") return String(child);
    return React.isValidElement<ElementProps>(child) ? child.props.content ?? text(child.props.children) : "";
  }).join("");
}
function render() {
  mocks.cursor = 0;
  const tree = mocks.savedSession ? ChatSessionPage() : ChatPage();
  mocks.effects.splice(0).forEach(effect => effect());
  const nodes = elements(tree);
  const input = nodes.find(node => node.type === "input")!;
  const send = nodes.find(node => node.type === "button" && "disabled" in node.props)!;
  const sidebar = nodes.find(node => node.type === ChatSessions)!;
  return {
    input: input?.props ?? {}, send: send?.props ?? {}, sidebar: sidebar?.props ?? {},
    back: nodes.find(node => node.type === "button")?.props,
    text: text(tree),
    messages: nodes.filter(node => node.props.className?.startsWith("mb-4 flex ")).map(text),
  };
}
function send(question: string) {
  render().input.onChange!({ target: { value: question } });
  return render().send.onClick!();
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function stream() {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start(value) { controller = value; } });
  // Deliberately ignore AbortSignal here: already queued bytes must also be harmless.
  return {
    response: new Response(body),
    emit: (...events: Record<string, unknown>[]) => controller.enqueue(new TextEncoder().encode(
      events.map(event => `data: ${JSON.stringify(event)}\n\n`).join(""),
    )),
    close: () => controller.close(),
  };
}
function unmount() {
  mocks.slots.forEach(slot => (slot as { cleanup?: () => void } | undefined)?.cleanup?.());
}

beforeEach(() => {
  mocks.slots = []; mocks.cursor = 0; mocks.effects = [];
  mocks.savedSession = false; mocks.sessionId = "session-a";
  mocks.fetch.mockReset(); mocks.push.mockReset(); mocks.dispatch.mockReset();
  vi.stubGlobal("React", React);
  vi.stubGlobal("fetch", mocks.fetch);
  vi.stubGlobal("window", { location: { search: "" }, dispatchEvent: mocks.dispatch });
});
afterEach(() => { unmount(); vi.unstubAllGlobals(); });

describe("chat request cancellation", () => {
  it("keeps a new conversation and its loading state when the previous stream finishes late", async () => {
    const oldStream = stream();
    const newStream = stream();
    mocks.fetch.mockResolvedValueOnce(oldStream.response).mockResolvedValueOnce(newStream.response)
      .mockResolvedValue(Response.json({ ok: true }));
    const oldRequest = send("old question");
    oldStream.emit({ type: "text", text: "old partial" });
    await vi.waitFor(() => expect(render().messages).toEqual(["old question", "old partial"]));

    render().sidebar.onNewChat!();
    const newRequest = send("new question");
    await vi.waitFor(() => expect(render().messages).toEqual(["new question", ""]));
    oldStream.emit({ type: "session", sessionId: "old-session" },
      { type: "text", text: "OLD RESPONSE" }, { type: "done" });
    oldStream.close();
    await oldRequest;

    expect(render().messages).toEqual(["new question", ""]);
    expect(mocks.fetch.mock.calls[0][1].signal.aborted).toBe(true);
    expect(render().sidebar.activeSessionId).toBeNull();
    expect(render().input.disabled).toBe(true);
    expect(mocks.dispatch).not.toHaveBeenCalled();

    newStream.emit({ type: "session", sessionId: "new-session" },
      { type: "text", text: "NEW RESPONSE" }, { type: "persist", success: true }, { type: "done" });
    newStream.close();
    await newRequest;
    expect(render().messages).toEqual(["new question", "NEW RESPONSE"]);
    expect(render().sidebar.activeSessionId).toBe("new-session");
    expect(render().input.disabled).toBe(false);
    const progress = mocks.fetch.mock.calls.filter(([url]) => url === "/api/progress");
    expect(progress).toHaveLength(1);
    expect(JSON.parse(progress[0][1].body).title).toBe("new question");
    expect(mocks.dispatch).toHaveBeenCalledOnce();
  });

  it.each(["reject", "limit"])("ignores a stale %s response while the replacement request is pending", async outcome => {
    const oldResponse = deferred<Response>();
    const newResponse = deferred<Response>();
    mocks.fetch.mockReturnValueOnce(oldResponse.promise).mockReturnValueOnce(newResponse.promise);
    const oldRequest = send("old question");
    render().sidebar.onNewChat!();
    const newRequest = send("new question");
    if (outcome === "reject") oldResponse.reject(new Error("late network error"));
    else oldResponse.resolve(Response.json({ error: "daily_limit_reached" }, { status: 429 }));
    await oldRequest;
    expect(render().messages).toEqual(["new question"]);
    expect(render().input.disabled).toBe(true);
    expect(mocks.push).not.toHaveBeenCalledWith("/limit-reached?feature=chat");
    expect(mocks.dispatch).not.toHaveBeenCalled();
    render().sidebar.onNewChat!();
    newResponse.reject(new DOMException("Aborted", "AbortError"));
    await newRequest;
  });

  it.each(["session switch", "unmount"])("aborts and ignores pending work on %s", async action => {
    const response = deferred<Response>();
    mocks.fetch.mockReturnValueOnce(response.promise);
    const request = send("old question");
    if (action === "unmount") unmount();
    else render().sidebar.onSelectSession!("other-session");
    expect(mocks.fetch.mock.calls[0][1].signal.aborted).toBe(true);
    response.reject(new DOMException("Aborted", "AbortError"));
    await request;
    expect(render().messages).toEqual(["old question"]);
    expect(mocks.dispatch).not.toHaveBeenCalled();
  });
});

function savedSession(id: string) {
  return Response.json({
    session: { id, title: id, subjects: null },
    messages: [{ role: "assistant", content: `${id} history` }],
  });
}
async function openSavedSession() {
  mocks.savedSession = true;
  render();
  await vi.waitFor(() => expect(render().messages).toEqual(["session-a history"]));
}

describe("saved chat session cancellation", () => {
  it("isolates a pending stream when session A changes to B in the same mounted component", async () => {
    const oldStream = stream();
    const newStream = stream();
    const streams = [oldStream.response, newStream.response];
    mocks.fetch.mockImplementation((url: string) => Promise.resolve(
      url.startsWith("/api/chat/sessions/") ? savedSession(url.split("/").at(-1)!)
        : url === "/api/chat" ? streams.shift()! : Response.json({ ok: true }),
    ));
    await openSavedSession();
    const oldRequest = send("question A");
    oldStream.emit({ type: "text", text: "A partial" });
    await vi.waitFor(() => expect(render().messages.at(-1)).toBe("A partial"));

    // Changing route params alone must cancel too (e.g. browser navigation).
    mocks.sessionId = "session-b";
    render();
    await vi.waitFor(() => expect(render().messages).toEqual(["session-b history"]));
    expect(render().input.disabled).toBe(false);
    expect(render().input.value).toBe("");
    const newRequest = send("question B");
    await vi.waitFor(() => expect(render().messages.at(-1)).toBe(""));
    oldStream.emit({ type: "text", text: "STALE A" }, { type: "done" });
    oldStream.close();
    await oldRequest;
    expect(render().messages).toEqual(["session-b history", "question B", ""]);
    expect(render().input.disabled).toBe(true);
    expect(mocks.fetch.mock.calls.find(([url]) => url === "/api/chat")![1].signal.aborted).toBe(true);
    expect(mocks.dispatch).not.toHaveBeenCalled();

    newStream.emit({ type: "text", text: "B answer" }, { type: "persist", success: true }, { type: "done" });
    newStream.close();
    await newRequest;
    expect(render().messages).toEqual(["session-b history", "question B", "B answer"]);
    expect(render().input.disabled).toBe(false);
    const progress = mocks.fetch.mock.calls.filter(([url]) => url === "/api/progress");
    expect(progress).toHaveLength(1);
    expect(JSON.parse(progress[0][1].body).title).toBe("question B");
  });

  it.each([200, 404])("ignores a stale session-load HTTP %s after loading another conversation", async status => {
    const oldLoad = deferred<Response>();
    mocks.fetch.mockReturnValueOnce(oldLoad.promise).mockResolvedValueOnce(savedSession("session-b"));
    mocks.savedSession = true;
    render();
    mocks.sessionId = "session-b";
    render();
    await vi.waitFor(() => expect(render().messages).toEqual(["session-b history"]));
    oldLoad.resolve(status === 200 ? savedSession("session-a") : new Response(null, { status }));
    await oldLoad.promise;
    await new Promise(resolve => setImmediate(resolve));
    expect(render().messages).toEqual(["session-b history"]);
    expect(render().text).not.toContain("المحادثة غير موجودة");
    expect(mocks.fetch.mock.calls[0][1].signal.aborted).toBe(true);
  });

  it.each(["new chat", "back", "session selection", "unmount"])("cancels the active POST on %s before it can append an error", async action => {
    const response = deferred<Response>();
    mocks.fetch.mockResolvedValueOnce(savedSession("session-a")).mockReturnValueOnce(response.promise);
    await openSavedSession();
    const request = send("pending question");
    if (action === "unmount") unmount();
    else if (action === "back") render().back!.onClick!();
    else if (action === "session selection") render().sidebar.onSelectSession!("session-b");
    else render().sidebar.onNewChat!();
    expect(mocks.fetch.mock.calls[1][1].signal.aborted).toBe(true);
    response.reject(new DOMException("Aborted", "AbortError"));
    await request;
    expect(render().messages).toEqual(["session-a history", "pending question"]);
    expect(mocks.dispatch).not.toHaveBeenCalled();
  });

  it("keeps streaming when the user selects the already open session", async () => {
    const activeStream = stream();
    mocks.fetch.mockResolvedValueOnce(savedSession("session-a")).mockResolvedValueOnce(activeStream.response)
      .mockResolvedValue(Response.json({ ok: true }));
    await openSavedSession();
    const request = send("current question");
    render().sidebar.onSelectSession!("session-a");
    expect(mocks.fetch.mock.calls[1][1].signal.aborted).toBe(false);
    activeStream.emit({ type: "text", text: "current answer" }, { type: "persist", success: true }, { type: "done" });
    activeStream.close();
    await request;
    expect(render().messages).toEqual(["session-a history", "current question", "current answer"]);
    expect(render().input.disabled).toBe(false);
  });
});
