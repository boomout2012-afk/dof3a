import * as fs from "node:fs";
import * as path from "node:path";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta";
const GEMINI_UPLOAD_BASE =
  "https://generativelanguage.googleapis.com/upload/v1beta";

/** Files ≤ 20 MB are sent inline as base64; larger files go through File API. */
const MAX_INLINE_SIZE = 20 * 1024 * 1024;

/** Maximum retry attempts for rate-limit (429) responses. */
const MAX_RETRIES = 5;

/** Backoff delays for retries (seconds). */
const RETRY_BACKOFF = [5, 10, 20, 40, 60];

/** Maximum retry attempts for network-level failures (fetch throws). */
const NETWORK_RETRIES = 5;

/** Backoff delays for network retries (seconds). */
const NETWORK_RETRY_BACKOFF = [3, 8, 15, 30, 60];

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Shape of the Gemini generateContent REST response (relevant fields only). */
interface GeminiGenerateContentResponse {
  candidates?: {
    content?: {
      parts?: { text?: string }[];
    };
  }[];
}

export interface ExtractionOptions {
  /** Total number of pages in the PDF (required). */
  totalPages: number;
  /** Pages per batch. Default: 60. */
  batchSize?: number;
  /** Delay between batches in ms. Default: 2000 (tuned for Gemini rate limits). */
  delayMs?: number;
  /** Called after each batch completes. */
  onBatchComplete?: (
    batch: number,
    totalBatches: number,
    text: string,
  ) => void;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function getApiKey(): string {
  const key = process.env.GEMINI_API_KEY;
  if (!key) {
    throw new Error(
      "GeminiPdfExtractor: GEMINI_API_KEY is not set. " +
        "Get one from https://aistudio.google.com/apikey",
    );
  }
  return key;
}

function getModel(): string {
  return process.env.GEMINI_MODEL || "gemini-2.5-flash";
}

function buildPrompt(startPage: number, endPage: number): string {
  return `أنت أداة نسخ نصوص. انسخ كل النص من الصفحات ${startPage} إلى ${endPage} من هذا الكتاب المدرسي.

القواعد:
- انسخ كل كلمة كما هي بالضبط. لا تلخص ولا تحذف شيئاً.
- ضع علامة [صفحة N] في بداية كل صفحة جديدة، حيث N هو رقم الصفحة الفعلي.
- اكتب المعادلات الرياضية بصيغة LaTeX: استخدم $...$ للمعادلات المضمنة في النص و $$...$$ للمعادلات المنفصلة.
- حافظ على عناوين الفصول والأبواب والوحدات كما هي.
- إذا كان هناك جدول، حاول تمثيله بصيغة Markdown.
- تجاهل أرقام الصفحات المطبوعة والهوامش العلوية والسفلية.`;
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ---------------------------------------------------------------------------
// GeminiPdfExtractor
// ---------------------------------------------------------------------------

/**
 * Extracts text from scanned PDF textbooks using Gemini's native PDF vision.
 *
 * Script-only — used by ingestion pipelines, not runtime API routes.
 * Uses the REST API directly (no SDK) following the same pattern as GeminiProvider.
 *
 * Two input paths selected automatically by file size:
 *   - Inline base64 for files ≤ 20 MB
 *   - Gemini File API upload for files > 20 MB
 */
export class GeminiPdfExtractor {
  private readonly model: string;
  /** Cached File API URIs keyed by absolute path — avoids re-uploading large PDFs per batch. */
  private readonly fileUriCache = new Map<string, string>();

  constructor() {
    this.model = getModel();
  }

  // -----------------------------------------------------------------------
  // Public API
  // -----------------------------------------------------------------------

  /**
   * Extract text from a specific page range of a PDF.
   *
   * Sends the entire PDF to Gemini but prompts for a specific page range.
   * Automatically chooses inline base64 or File API based on file size.
   */
  async extractPages(
    pdfPath: string,
    startPage: number,
    endPage: number,
  ): Promise<string> {
    if (startPage < 1) {
      throw new Error(
        `GeminiPdfExtractor: startPage must be ≥ 1, got ${startPage}`,
      );
    }
    if (startPage > endPage) {
      throw new Error(
        `GeminiPdfExtractor: startPage (${startPage}) must be ≤ endPage (${endPage})`,
      );
    }

    const resolvedPath = path.resolve(pdfPath);
    const stat = fs.statSync(resolvedPath);
    const prompt = buildPrompt(startPage, endPage);

    let pdfPart: Record<string, unknown>;

    if (stat.size <= MAX_INLINE_SIZE) {
      // Inline base64 path
      const buffer = fs.readFileSync(resolvedPath);
      pdfPart = {
        inlineData: {
          mimeType: "application/pdf",
          data: buffer.toString("base64"),
        },
      };
    } else {
      // File API path — upload once, reuse URI across batches
      let fileUri = this.fileUriCache.get(resolvedPath);
      if (!fileUri) {
        fileUri = await this.uploadToFileApi(resolvedPath);
        this.fileUriCache.set(resolvedPath, fileUri);
      }
      pdfPart = {
        fileData: {
          mimeType: "application/pdf",
          fileUri,
        },
      };
    }

    const body = {
      contents: [
        {
          parts: [{ text: prompt }, pdfPart],
        },
      ],
      generationConfig: {
        maxOutputTokens: 65536,
      },
    };

    const data = (await this.geminiRequestWithRetry(
      `models/${this.model}:generateContent`,
      body,
    )) as GeminiGenerateContentResponse;
    return data.candidates?.[0]?.content?.parts?.[0]?.text || "";
  }

  /**
   * Extract the entire PDF in batches, concatenating results.
   *
   * Respects rate limits by waiting `delayMs` between batches.
   */
  async extractFullPdf(
    pdfPath: string,
    options: ExtractionOptions,
  ): Promise<string> {
    const { totalPages, batchSize = 60, delayMs = 2000, onBatchComplete } = options;

    if (totalPages < 1) {
      throw new Error(
        `GeminiPdfExtractor: totalPages must be ≥ 1, got ${totalPages}`,
      );
    }

    const batches: Array<[number, number]> = [];
    for (let start = 1; start <= totalPages; start += batchSize) {
      const end = Math.min(start + batchSize - 1, totalPages);
      batches.push([start, end]);
    }

    const results: string[] = [];
    for (let i = 0; i < batches.length; i++) {
      const [start, end] = batches[i];
      const text = await this.extractPages(pdfPath, start, end);
      results.push(text);

      if (onBatchComplete) {
        onBatchComplete(i + 1, batches.length, text);
      }

      // Wait between batches (skip after the last one)
      if (i < batches.length - 1) {
        await sleep(delayMs);
      }
    }

    return results.join("\n\n");
  }

  /**
   * Upload a PDF via the Gemini File API (resumable upload protocol).
   * Returns the file URI for use in generateContent requests.
   */
  async uploadToFileApi(pdfPath: string): Promise<string> {
    const apiKey = getApiKey();
    const resolvedPath = path.resolve(pdfPath);
    const stat = fs.statSync(resolvedPath);
    const displayName = path.basename(resolvedPath);

    // Step 1: Initiate resumable upload (with network retry)
    const initUrl = `${GEMINI_UPLOAD_BASE}/files?key=${apiKey}`;
    const initRes = await this.fetchWithNetworkRetry(initUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Upload-Protocol": "resumable",
        "X-Goog-Upload-Command": "start",
        "X-Goog-Upload-Header-Content-Length": String(stat.size),
        "X-Goog-Upload-Header-Content-Type": "application/pdf",
      },
      body: JSON.stringify({
        file: { displayName },
      }),
    }, "File API initiate");

    if (!initRes.ok) {
      const body = await safeReadBody(initRes);
      throw new Error(
        `GeminiPdfExtractor: File API initiate failed: ${initRes.status} ${initRes.statusText}` +
          (body ? ` — ${body.slice(0, 200)}` : ""),
      );
    }

    const uploadUrl = initRes.headers.get("X-Goog-Upload-URL");
    if (!uploadUrl) {
      throw new Error(
        "GeminiPdfExtractor: File API did not return X-Goog-Upload-URL header",
      );
    }

    // Step 2: Upload bytes (with network retry)
    const fileBuffer = fs.readFileSync(resolvedPath);
    const uploadRes = await this.fetchWithNetworkRetry(uploadUrl, {
      method: "POST",
      headers: {
        "Content-Length": String(stat.size),
        "X-Goog-Upload-Offset": "0",
        "X-Goog-Upload-Command": "upload, finalize",
      },
      body: fileBuffer,
    }, "File upload");

    if (!uploadRes.ok) {
      const body = await safeReadBody(uploadRes);
      throw new Error(
        `GeminiPdfExtractor: File upload failed: ${uploadRes.status} ${uploadRes.statusText}` +
          (body ? ` — ${body.slice(0, 200)}` : ""),
      );
    }

    const uploadData = (await uploadRes.json()) as {
      file?: { uri?: string; name?: string };
    };
    const fileUri = uploadData.file?.uri;
    if (!fileUri) {
      throw new Error(
        "GeminiPdfExtractor: File API response missing file.uri — " +
          JSON.stringify(uploadData).slice(0, 200),
      );
    }

    return fileUri;
  }

  // -----------------------------------------------------------------------
  // Private helpers
  // -----------------------------------------------------------------------

  /**
   * Fetch with automatic retry on network-level failures (fetch throws).
   * Handles unstable connections by retrying with backoff before giving up.
   */
  private async fetchWithNetworkRetry(
    url: string,
    init: RequestInit,
    label: string,
  ): Promise<Response> {
    for (let attempt = 0; attempt <= NETWORK_RETRIES; attempt++) {
      try {
        return await fetch(url, init);
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        if (attempt < NETWORK_RETRIES) {
          const waitSec = NETWORK_RETRY_BACKOFF[attempt];
          console.warn(
            `GeminiPdfExtractor: Network error (${label}) — ${message}. ` +
              `Retrying in ${waitSec}s (attempt ${attempt + 2}/${NETWORK_RETRIES + 1})`,
          );
          await sleep(waitSec * 1000);
        } else {
          throw new Error(
            `GeminiPdfExtractor: Network error (${label}) after ${NETWORK_RETRIES + 1} attempts — ${message}`,
          );
        }
      }
    }
    // TypeScript needs this — unreachable after the throw above
    throw new Error("GeminiPdfExtractor: Unreachable");
  }

  /**
   * Make a Gemini generateContent request with retry logic for 429/503
   * and network-level failures.
   */
  private async geminiRequestWithRetry(
    apiPath: string,
    body: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const apiKey = getApiKey();
    const url = `${GEMINI_BASE}/${apiPath}${apiPath.includes("?") ? "&" : "?"}key=${apiKey}`;

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      const res = await this.fetchWithNetworkRetry(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }, apiPath);

      if (res.ok) {
        return (await res.json()) as Record<string, unknown>;
      }

      // Rate limit — exponential backoff retry
      if (res.status === 429 && attempt < MAX_RETRIES) {
        const waitSec = RETRY_BACKOFF[attempt];
        console.warn(
          `GeminiPdfExtractor: 429 rate limited — retrying in ${waitSec}s (attempt ${attempt + 1}/${MAX_RETRIES})`,
        );
        await sleep(waitSec * 1000);
        continue;
      }

      // Service unavailable — retry
      if (res.status === 503 && attempt < MAX_RETRIES) {
        const waitSec = RETRY_BACKOFF[attempt];
        console.warn(
          `GeminiPdfExtractor: 503 service unavailable — retrying in ${waitSec}s`,
        );
        await sleep(waitSec * 1000);
        continue;
      }

      // Non-retryable error
      const errorBody = await safeReadBody(res);
      throw new Error(
        `GeminiPdfExtractor: Request failed: ${res.status} ${res.statusText}` +
          (errorBody ? ` — ${errorBody.slice(0, 200)}` : ""),
      );
    }

    // Should not reach here, but TypeScript wants a return
    throw new Error("GeminiPdfExtractor: Exhausted all retries");
  }
}

// ---------------------------------------------------------------------------
// Utility
// ---------------------------------------------------------------------------

async function safeReadBody(res: Response): Promise<string> {
  try {
    return await res.text();
  } catch {
    return "";
  }
}
