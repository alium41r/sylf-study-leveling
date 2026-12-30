import { getSession } from "@/lib/auth-server";
import { studioEnabled } from "@/lib/planner/studio/config";
import { validateSyllabusUpload } from "@/lib/planner/import/validate";
import { extractPdfText } from "@/lib/planner/import/pdf-runtime";
import { extractOutlineFromImage } from "@/lib/planner/import/vision";
import { MAX_UPLOAD_BYTES } from "@/lib/upload-security";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Strip NUL bytes and unpaired UTF-16 surrogates so extracted text is safe for Postgres JSONB. */
function sanitizeText(raw: string): string {
  let out = "";
  for (let i = 0; i < raw.length; i++) {
    const c = raw.charCodeAt(i);
    if (c === 0) continue;
    if (c >= 0xd800 && c <= 0xdbff) {
      const next = i + 1 < raw.length ? raw.charCodeAt(i + 1) : 0;
      if (next >= 0xdc00 && next <= 0xdfff) {
        out += raw[i] + raw[i + 1];
        i++;
      } else {
        out += "\uFFFD";
      }
    } else if (c >= 0xdc00 && c <= 0xdfff) {
      out += "\uFFFD";
    } else {
      out += raw[i];
    }
  }
  return out.replace(/\r\n?/g, "\n").trim();
}

function isPlainText(file: File): boolean {
  const type = (file.type || "").toLowerCase();
  const name = (file.name || "").toLowerCase();
  return (
    type === "text/plain" ||
    type === "text/markdown" ||
    name.endsWith(".txt") ||
    name.endsWith(".md")
  );
}

/**
 * Stateless syllabus upload extractor for Planning Studio: accepts a PDF, plain text/markdown file,
 * or photo/scan of a syllabus (max 5 MB) and returns sanitized outline text for the composer.
 */
export async function POST(req: Request) {
  const headers = { "Cache-Control": "private, no-store" };
  const session = await getSession(req);
  if (!session) {
    return Response.json({ error: "Sign in to import a syllabus.", code: "UNAUTHORIZED" }, { status: 401, headers });
  }
  if (!studioEnabled()) {
    return Response.json({ error: "Planning Studio is not enabled.", code: "STUDIO_DISABLED" }, { status: 503, headers });
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return Response.json({ error: "Choose a syllabus file to upload.", code: "INVALID_REQUEST" }, { status: 400, headers });
  }

  const entry = form.get("file");
  if (!(entry instanceof File)) {
    return Response.json({ error: "Choose a PDF, text file, or syllabus image.", code: "INVALID_REQUEST" }, { status: 400, headers });
  }
  if (entry.size > MAX_UPLOAD_BYTES) {
    return Response.json({ error: "File is too large (max 5 MB).", code: "IMPORT_TOO_LARGE" }, { status: 413, headers });
  }

  const buffer = Buffer.from(await entry.arrayBuffer());
  if (buffer.length > MAX_UPLOAD_BYTES) {
    return Response.json({ error: "File is too large (max 5 MB).", code: "IMPORT_TOO_LARGE" }, { status: 413, headers });
  }

  if (isPlainText(entry)) {
    const text = sanitizeText(buffer.toString("utf8")).slice(0, 4_000);
    if (!text) {
      return Response.json({ error: "That text file is empty.", code: "IMPORT_NO_TEXT" }, { status: 422, headers });
    }
    return Response.json({ text, partial: buffer.length > 4_000, partialReason: null }, { headers });
  }

  const valid = validateSyllabusUpload({ name: entry.name, type: entry.type, size: entry.size }, buffer);
  if (!valid.ok) {
    return Response.json({ error: valid.message, code: valid.code }, { status: 400, headers });
  }

  const extracted =
    valid.kind === "PDF"
      ? await extractPdfText(buffer)
      : await extractOutlineFromImage({ buffer, mime: valid.mime, signal: req.signal });

  const text = sanitizeText(extracted.text).slice(0, 4_000);
  if (!text) {
    return Response.json(
      {
        error:
          valid.kind === "PDF"
            ? "No readable text found in that PDF. Try pasting the topics or uploading a screenshot instead."
            : "Could not read an outline from that image. Try a clearer photo or paste the topics.",
        code: "IMPORT_NO_TEXT",
      },
      { status: 422, headers }
    );
  }

  return Response.json(
    { text, partial: extracted.partial || extracted.text.length > 4_000, partialReason: extracted.partialReason },
    { headers }
  );
}
