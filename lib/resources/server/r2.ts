import "server-only";
// The private Cloudflare R2 bucket that holds Resources files, reached only through short-lived presigned URLs.
//
// - The bucket is private: no r2.dev URL and no custom domain. A file is readable only through a URL signed here, which lives
//   SIGNED_URL_SECONDS (lib/resources/server/access.ts). The browser fetches from R2 directly, so file bytes never pass through
//   the app's servers.
// - Objects are content-addressed: a PDF's key is derived from its SHA-256, so the same file is stored once and its ink key
//   (`pdf:<sha256>`) and storage key always agree.
// - Signing is AWS Signature Version 4 in query-string form, done with node:crypto so no SDK is needed. R2 speaks the S3 API with
//   region "auto".
import { createHash, createHmac } from "node:crypto";

export interface R2Config {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
}

const HEX32 = /^[0-9a-f]{32}$/;
const HEX64 = /^[0-9a-f]{64}$/;
const BUCKET_NAME = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/;

/** The bucket settings from R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY and R2_BUCKET, or null when any is missing or malformed. */
export function r2Config(env: Record<string, string | undefined> = process.env): R2Config | null {
  const accountId = env.R2_ACCOUNT_ID?.trim() ?? "";
  const accessKeyId = env.R2_ACCESS_KEY_ID?.trim() ?? "";
  const secretAccessKey = env.R2_SECRET_ACCESS_KEY?.trim() ?? "";
  const bucket = env.R2_BUCKET?.trim() ?? "";
  if (!HEX32.test(accountId) || !HEX32.test(accessKeyId) || !HEX64.test(secretAccessKey) || !BUCKET_NAME.test(bucket)) return null;
  return { accountId, accessKeyId, secretAccessKey, bucket };
}

/** Where a PDF with this SHA-256 is stored. Two levels of prefix keep listings of a large bank manageable. */
export function pdfObjectKey(sha256: string): string {
  if (!HEX64.test(sha256)) throw new Error("A PDF is stored by its lowercase SHA-256.");
  return `pdf/${sha256.slice(0, 2)}/${sha256}.pdf`;
}

/** RFC 3986 encoding as SigV4 requires: everything but A–Z a–z 0–9 - . _ ~ is percent-encoded. */
function encodeRfc3986(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

const sha256Hex = (data: string) => createHash("sha256").update(data, "utf8").digest("hex");
const hmac = (key: Buffer | string, data: string) => createHmac("sha256", key).update(data, "utf8").digest();

export interface PresignInput {
  method: "GET" | "PUT" | "HEAD" | "DELETE";
  host: string;
  /** The object path, starting with "/", unencoded (each segment is encoded here). */
  path: string;
  region: string;
  service: string;
  accessKeyId: string;
  secretAccessKey: string;
  expiresSeconds: number;
  now: Date;
  /** Extra query parameters that become part of the signature, e.g. response-content-disposition. */
  query?: Record<string, string>;
}

/** A SigV4 presigned URL (query-string authentication, unsigned payload, only `host` signed). */
export function presignUrl(input: PresignInput): string {
  const { method, host, path, region, service, accessKeyId, secretAccessKey, expiresSeconds, now, query = {} } = input;
  if (!Number.isInteger(expiresSeconds) || expiresSeconds < 1 || expiresSeconds > 604_800) throw new Error("Presigned URLs live 1 s to 7 days.");
  const amzDate = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const day = amzDate.slice(0, 8);
  const scope = `${day}/${region}/${service}/aws4_request`;
  const params: Record<string, string> = {
    ...query,
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": `${accessKeyId}/${scope}`,
    "X-Amz-Date": amzDate,
    "X-Amz-Expires": String(expiresSeconds),
    "X-Amz-SignedHeaders": "host",
  };
  const canonicalQuery = Object.keys(params)
    .map((name) => [encodeRfc3986(name), encodeRfc3986(params[name])] as const)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([name, value]) => `${name}=${value}`)
    .join("&");
  const canonicalPath = path.split("/").map(encodeRfc3986).join("/");
  const canonicalRequest = [method, canonicalPath, canonicalQuery, `host:${host}`, "", "host", "UNSIGNED-PAYLOAD"].join("\n");
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256Hex(canonicalRequest)].join("\n");
  const signingKey = hmac(hmac(hmac(hmac(`AWS4${secretAccessKey}`, day), region), service), "aws4_request");
  const signature = createHmac("sha256", signingKey).update(stringToSign, "utf8").digest("hex");
  return `https://${host}${canonicalPath}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}

export interface R2PresignOptions {
  expiresSeconds: number;
  now?: Date;
  query?: Record<string, string>;
}

/** A presigned URL for one object in the configured bucket. */
export function presignR2(config: R2Config, method: PresignInput["method"], key: string, options: R2PresignOptions): string {
  if (!key || key.startsWith("/") || key.includes("..")) throw new Error("Invalid object key.");
  return presignUrl({
    method,
    host: `${config.accountId}.r2.cloudflarestorage.com`,
    path: `/${config.bucket}/${key}`,
    region: "auto",
    service: "s3",
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    expiresSeconds: options.expiresSeconds,
    now: options.now ?? new Date(),
    query: options.query,
  });
}

/**
 * A URL a reader can open a PDF from. R2 is told to answer with the PDF type, `inline` (never a download prompt with a file
 * name) and `private, no-store`, so neither the browser's shared caches nor a proxy keep a copy.
 */
export function presignPdfRead(config: R2Config, sha256: string, expiresSeconds: number, now: Date = new Date()): string {
  return presignR2(config, "GET", pdfObjectKey(sha256), {
    expiresSeconds,
    now,
    query: {
      "response-cache-control": "private, no-store",
      "response-content-disposition": "inline",
      "response-content-type": "application/pdf",
    },
  });
}
