type GoogleAuth = InstanceType<typeof import("googleapis").google.auth.GoogleAuth>;
type ServiceAccount = { type: "service_account"; client_email: string; private_key: string };

export type VertexAuthConfig =
  | { mode: "adc" }
  | { mode: "service-account"; credentials: ServiceAccount }
  | { mode: "vercel-oidc"; provider: string; serviceAccountEmail: string };

const CLOUD_SCOPE = "https://www.googleapis.com/auth/cloud-platform";
const PROVIDER = /^https:\/\/iam\.googleapis\.com\/projects\/[1-9][0-9]*\/locations\/global\/workloadIdentityPools\/[a-z0-9][a-z0-9-]*\/providers\/[a-z0-9][a-z0-9-]*$/;
const SERVICE_ACCOUNT = /^[a-zA-Z0-9][a-zA-Z0-9._-]*@[a-zA-Z0-9][a-zA-Z0-9-]*\.iam\.gserviceaccount\.com$/;

/** Snapshot configuration, never tokens. Invalid explicit WIF must not fall back to ADC. */
export function readVertexAuthConfig(): VertexAuthConfig {
  const provider = process.env.VERTEX_WIF_PROVIDER;
  const serviceAccountEmail = process.env.VERTEX_WIF_SERVICE_ACCOUNT;
  const raw = process.env.VERTEX_SERVICE_ACCOUNT_JSON;
  if (provider || serviceAccountEmail) {
    if (!provider || !PROVIDER.test(provider) || !serviceAccountEmail || !SERVICE_ACCOUNT.test(serviceAccountEmail)) {
      throw new Error("VertexProvider: Set VERTEX_WIF_PROVIDER to the Google IAM provider HTTPS URL and VERTEX_WIF_SERVICE_ACCOUNT to its service-account email.");
    }
    if (raw) throw new Error("VertexProvider: Configure either Vercel WIF or VERTEX_SERVICE_ACCOUNT_JSON, not both.");
    return { mode: "vercel-oidc", provider, serviceAccountEmail };
  }
  if (!raw) return { mode: "adc" };
  try {
    const parsed = JSON.parse(raw);
    if (parsed?.type !== "service_account" || typeof parsed.client_email !== "string" ||
      !parsed.client_email.endsWith(".gserviceaccount.com") || typeof parsed.private_key !== "string" ||
      !parsed.private_key.includes("-----BEGIN PRIVATE KEY-----")) throw new Error();
    // Do not accept credential-supplied token hosts or arbitrary external-account configs.
    return { mode: "service-account", credentials: {
      type: "service_account", client_email: parsed.client_email, private_key: parsed.private_key,
    } };
  } catch {
    throw new Error("VertexProvider: VERTEX_SERVICE_ACCOUNT_JSON must contain a valid service account credential.");
  }
}

export async function createVertexAuth(projectId: string, config: VertexAuthConfig): Promise<GoogleAuth> {
  const { google } = await import("googleapis");
  if (config.mode !== "vercel-oidc") {
    return new google.auth.GoogleAuth({
      projectId, scopes: [CLOUD_SCOPE],
      ...(config.mode === "service-account" ? { credentials: config.credentials } : {}),
    });
  }

  const { getContext, getVercelOidcToken } = await import("@vercel/oidc");
  const authClient = google.auth.ExternalAccountClient.fromJSON({
    type: "external_account",
    // STS requires a scheme-less resource name; the subject JWT's aud uses the HTTPS URL.
    audience: config.provider.slice("https:".length),
    subject_token_type: "urn:ietf:params:oauth:token-type:jwt",
    token_url: "https://sts.googleapis.com/v1/token",
    service_account_impersonation_url: `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${config.serviceAccountEmail}:generateAccessToken`,
    scopes: [CLOUD_SCOPE],
    subject_token_supplier: {
      getSubjectToken: async () => {
        // Require a live Function request. Never fall back to a build/env token or local CLI login.
        if (!getContext().headers?.["x-vercel-oidc-token"]) {
          throw new Error("Vercel request OIDC token unavailable.");
        }
        // Called on Google credential refresh; the helper reads the current request context.
        const token = await getVercelOidcToken({ audience: config.provider });
        if (!token) throw new Error("Vercel request OIDC token unavailable.");
        return token;
      },
    },
  });
  if (!authClient) throw new Error("Unable to configure Google workload identity federation.");
  return new google.auth.GoogleAuth({ projectId, authClient });
}
