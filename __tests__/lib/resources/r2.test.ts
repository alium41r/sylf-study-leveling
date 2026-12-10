import { describe, expect, it } from "vitest";
import { pdfObjectKey, presignPdfRead, presignR2, presignUrl, r2Config } from "@/lib/resources/server/r2";

const SHA = "ab".repeat(32);
const CONFIG = { accountId: "1".repeat(32), accessKeyId: "2".repeat(32), secretAccessKey: "3".repeat(64), bucket: "sylf-library" };

describe("presignUrl", () => {
  it("matches AWS's published SigV4 presigned-URL example", () => {
    // https://docs.aws.amazon.com/AmazonS3/latest/API/sigv4-query-string-auth.html — "An example".
    const url = presignUrl({
      method: "GET",
      host: "examplebucket.s3.amazonaws.com",
      path: "/test.txt",
      region: "us-east-1",
      service: "s3",
      accessKeyId: "AKIAIOSFODNN7EXAMPLE",
      secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
      expiresSeconds: 86400,
      now: new Date("2013-05-24T00:00:00Z"),
    });
    expect(url).toBe(
      "https://examplebucket.s3.amazonaws.com/test.txt?X-Amz-Algorithm=AWS4-HMAC-SHA256" +
        "&X-Amz-Credential=AKIAIOSFODNN7EXAMPLE%2F20130524%2Fus-east-1%2Fs3%2Faws4_request&X-Amz-Date=20130524T000000Z" +
        "&X-Amz-Expires=86400&X-Amz-SignedHeaders=host&X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404",
    );
  });

  it("refuses lifetimes S3 does not accept", () => {
    const base = { method: "GET" as const, host: "h", path: "/k", region: "auto", service: "s3", accessKeyId: "a", secretAccessKey: "b", now: new Date() };
    expect(() => presignUrl({ ...base, expiresSeconds: 0 })).toThrow();
    expect(() => presignUrl({ ...base, expiresSeconds: 604_801 })).toThrow();
    expect(() => presignUrl({ ...base, expiresSeconds: 1.5 })).toThrow();
  });
});

describe("r2Config", () => {
  const env = { R2_ACCOUNT_ID: CONFIG.accountId, R2_ACCESS_KEY_ID: CONFIG.accessKeyId, R2_SECRET_ACCESS_KEY: CONFIG.secretAccessKey, R2_BUCKET: "sylf-library" };
  it("reads the four variables", () => expect(r2Config(env)).toEqual(CONFIG));
  it("is null when any is missing or malformed", () => {
    expect(r2Config({ ...env, R2_BUCKET: undefined })).toBeNull();
    expect(r2Config({ ...env, R2_SECRET_ACCESS_KEY: "short" })).toBeNull();
    expect(r2Config({ ...env, R2_ACCOUNT_ID: "Z".repeat(32) })).toBeNull();
    expect(r2Config({ ...env, R2_BUCKET: "Bad_Bucket" })).toBeNull();
  });
});

describe("object keys", () => {
  it("stores a PDF by its SHA-256", () => expect(pdfObjectKey(SHA)).toBe(`pdf/ab/${SHA}.pdf`));
  it("refuses anything that is not a lowercase SHA-256", () => {
    expect(() => pdfObjectKey(SHA.toUpperCase())).toThrow();
    expect(() => pdfObjectKey("../etc/passwd")).toThrow();
  });
  it("refuses keys that escape the bucket", () => {
    expect(() => presignR2(CONFIG, "GET", "/x", { expiresSeconds: 60 })).toThrow();
    expect(() => presignR2(CONFIG, "GET", "a/../b", { expiresSeconds: 60 })).toThrow();
  });
});

describe("presignPdfRead", () => {
  const now = new Date("2026-12-10T12:00:00Z");
  const url = new URL(presignPdfRead(CONFIG, SHA, 120, now));
  it("points at the private bucket's S3 endpoint, path-style", () => {
    expect(url.host).toBe(`${CONFIG.accountId}.r2.cloudflarestorage.com`);
    expect(url.pathname).toBe(`/sylf-library/pdf/ab/${SHA}.pdf`);
  });
  it("lives as long as asked and is scoped to R2's region", () => {
    expect(url.searchParams.get("X-Amz-Expires")).toBe("120");
    expect(url.searchParams.get("X-Amz-Date")).toBe("20261210T120000Z");
    expect(url.searchParams.get("X-Amz-Credential")).toBe(`${CONFIG.accessKeyId}/20261210/auto/s3/aws4_request`);
  });
  it("asks R2 to serve it inline, as a PDF, never cached", () => {
    expect(url.searchParams.get("response-content-disposition")).toBe("inline");
    expect(url.searchParams.get("response-content-type")).toBe("application/pdf");
    expect(url.searchParams.get("response-cache-control")).toBe("private, no-store");
  });
  it("never carries the secret", () => expect(url.toString()).not.toContain(CONFIG.secretAccessKey));
});
