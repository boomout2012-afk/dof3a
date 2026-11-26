import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createVertexAuth, readVertexAuthConfig } from "../vertex-auth";

const mocks = vi.hoisted(() => ({
  authOptions: vi.fn(), external: vi.fn(), oidc: vi.fn(), context: vi.fn(),
}));
vi.mock("googleapis", () => ({ google: { auth: {
  GoogleAuth: class { constructor(options: unknown) { mocks.authOptions(options); } },
  ExternalAccountClient: { fromJSON: mocks.external },
} } }));
vi.mock("@vercel/oidc", () => ({ getVercelOidcToken: mocks.oidc, getContext: mocks.context }));

const provider = "https://iam.googleapis.com/projects/123456789/locations/global/workloadIdentityPools/dof3a-production/providers/vercel";
const serviceAccountEmail = "dof3a-runtime@target-project.iam.gserviceaccount.com";
const configureWif = () => {
  vi.stubEnv("VERTEX_WIF_PROVIDER", provider);
  vi.stubEnv("VERTEX_WIF_SERVICE_ACCOUNT", serviceAccountEmail);
};
beforeEach(() => {
  vi.stubEnv("VERTEX_WIF_PROVIDER", "");
  vi.stubEnv("VERTEX_WIF_SERVICE_ACCOUNT", "");
  vi.stubEnv("VERTEX_SERVICE_ACCOUNT_JSON", "");
  vi.stubEnv("VERCEL_OIDC_TOKEN", "static-build-token-must-not-be-used");
  mocks.authOptions.mockReset();
  mocks.external.mockReset().mockReturnValue({ kind: "mock-identity-pool" });
  mocks.oidc.mockReset().mockResolvedValue("runtime-audience-specific-token");
  mocks.context.mockReset().mockReturnValue({ headers: { "x-vercel-oidc-token": "runtime-token" } });
  vi.stubGlobal("fetch", vi.fn(() => { throw new Error("Unexpected external request"); }));
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("Google Cloud authentication factory", () => {
  it("keeps ADC as the default without reading Vercel tokens", async () => {
    vi.stubEnv("GOOGLE_APPLICATION_CREDENTIALS", "/configured/adc.json");
    expect(readVertexAuthConfig()).toEqual({ mode: "adc" });
    await createVertexAuth("target-project", readVertexAuthConfig());
    expect(mocks.authOptions).toHaveBeenCalledWith({
      projectId: "target-project", scopes: ["https://www.googleapis.com/auth/cloud-platform"],
    });
    expect(mocks.external).not.toHaveBeenCalled();
    expect(mocks.oidc).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("constructs keyless exchange with fixed Google endpoints, scoped audience and impersonation", async () => {
    configureWif();
    await createVertexAuth("target-project", readVertexAuthConfig());
    const options = mocks.external.mock.calls[0][0];
    expect(options).toEqual({
      type: "external_account", audience: provider.slice("https:".length),
      subject_token_type: "urn:ietf:params:oauth:token-type:jwt",
      token_url: "https://sts.googleapis.com/v1/token",
      service_account_impersonation_url: `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${serviceAccountEmail}:generateAccessToken`,
      scopes: ["https://www.googleapis.com/auth/cloud-platform"],
      subject_token_supplier: { getSubjectToken: expect.any(Function) },
    });
    expect(mocks.authOptions).toHaveBeenCalledWith({ projectId: "target-project", authClient: { kind: "mock-identity-pool" } });
    expect(options.audience).toBe("//iam.googleapis.com/projects/123456789/locations/global/workloadIdentityPools/dof3a-production/providers/vercel");
    expect(mocks.oidc).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("reads the current request token for each refresh and requests the provider audience", async () => {
    configureWif();
    await createVertexAuth("target-project", readVertexAuthConfig());
    const supplier = mocks.external.mock.calls[0][0].subject_token_supplier;
    mocks.oidc.mockResolvedValueOnce("first-runtime-token").mockResolvedValueOnce("rotated-runtime-token");
    expect(await supplier.getSubjectToken()).toBe("first-runtime-token");
    mocks.context.mockReturnValue({ headers: { "x-vercel-oidc-token": "rotated-request-token" } });
    expect(await supplier.getSubjectToken()).toBe("rotated-runtime-token");
    expect(mocks.oidc.mock.calls).toEqual([[{ audience: provider }], [{ audience: provider }]]);
    expect(mocks.context).toHaveBeenCalledTimes(2);
  });

  it("fails without request context even when a static environment token is present", async () => {
    configureWif();
    await createVertexAuth("target-project", readVertexAuthConfig());
    mocks.context.mockReturnValue({});
    await expect(mocks.external.mock.calls[0][0].subject_token_supplier.getSubjectToken()).rejects.toThrow("request OIDC token unavailable");
    expect(mocks.oidc).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("does not fall back to ADC when the runtime token cannot be exchanged", async () => {
    configureWif();
    await createVertexAuth("target-project", readVertexAuthConfig());
    mocks.oidc.mockRejectedValue(new Error("OIDC unavailable"));
    await expect(mocks.external.mock.calls[0][0].subject_token_supplier.getSubjectToken()).rejects.toThrow("OIDC unavailable");
    expect(mocks.authOptions).toHaveBeenCalledOnce();
    expect(mocks.authOptions.mock.calls[0][0]).toHaveProperty("authClient");
  });

  it("rejects an empty runtime token", async () => {
    configureWif();
    await createVertexAuth("target-project", readVertexAuthConfig());
    mocks.oidc.mockResolvedValue("");
    await expect(mocks.external.mock.calls[0][0].subject_token_supplier.getSubjectToken()).rejects.toThrow("unavailable");
  });

  it.each([
    "http://iam.googleapis.com/projects/123/locations/global/workloadIdentityPools/pool/providers/vercel",
    "https://iam.googleapis.com.evil.invalid/projects/123/locations/global/workloadIdentityPools/pool/providers/vercel",
    "https://user@iam.googleapis.com/projects/123/locations/global/workloadIdentityPools/pool/providers/vercel",
    "https://iam.googleapis.com:443/projects/123/locations/global/workloadIdentityPools/pool/providers/vercel",
    "https://iam.googleapis.com/projects/project-id/locations/global/workloadIdentityPools/pool/providers/vercel",
    "https://iam.googleapis.com/projects/123/locations/eu/workloadIdentityPools/pool/providers/vercel",
    provider + "?token=private",
    provider + "#fragment",
    provider + "/../other",
    provider.replace("vercel", "%76ercel"),
  ])("rejects untrusted or noncanonical provider configuration (%#)", value => {
    configureWif(); vi.stubEnv("VERTEX_WIF_PROVIDER", value);
    expect(() => readVertexAuthConfig()).toThrow("Set VERTEX_WIF_PROVIDER");
    expect(mocks.external).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each(["owner@example.com", "runtime@project.iam.gserviceaccount.com/../other", "runtime@project.iam.gserviceaccount.com?token=secret"])("rejects invalid impersonation identities (%#)", value => {
    configureWif(); vi.stubEnv("VERTEX_WIF_SERVICE_ACCOUNT", value);
    expect(() => readVertexAuthConfig()).toThrow("service-account email");
  });

  it.each(["VERTEX_WIF_PROVIDER", "VERTEX_WIF_SERVICE_ACCOUNT"])("fails closed for incomplete WIF config missing %s", name => {
    configureWif(); vi.stubEnv(name, "");
    expect(() => readVertexAuthConfig()).toThrow("Set VERTEX_WIF_PROVIDER");
  });

  it("rejects ambiguous WIF and private-key configuration without echoing the secret", () => {
    configureWif(); vi.stubEnv("VERTEX_SERVICE_ACCOUNT_JSON", "private-credential");
    expect(() => readVertexAuthConfig()).toThrow("not both");
    try { readVertexAuthConfig(); } catch (error) { expect(String(error)).not.toContain("private-credential"); }
  });

  it("fails closed if the external account factory cannot create a client", async () => {
    configureWif(); mocks.external.mockReturnValue(null);
    await expect(createVertexAuth("target-project", readVertexAuthConfig())).rejects.toThrow("Unable to configure");
    expect(mocks.authOptions).not.toHaveBeenCalled();
  });
});
