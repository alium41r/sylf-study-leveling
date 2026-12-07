import { isValidHex, normalizeHex } from "@/lib/color-utils";
import type {
  DslDiagnostic,
  DslToken,
  ParsedServerDsl,
  ServerCategory,
  ServerChannel,
  ServerChannelKind,
  ServerRole,
  StudyServer,
} from "./types";

export const DEFAULT_SERVER_DSL_SAMPLE = [
  "server Game night",
  "  role Host { colour: amber }",
  "  category Chat {",
  "    text general",
  "    text lfg { icon: controller }",
  "  }",
].join("\n");

const NAMED_ROLE_COLOURS: Record<string, string> = {
  amber: "#F59E0B",
  gold: "#F2CC1F",
  yellow: "#FACC15",
  orange: "#EE823A",
  red: "#EF4444",
  crimson: "#E11D48",
  rose: "#F0547B",
  pink: "#E653AE",
  magenta: "#DB59F7",
  purple: "#7F68EC",
  violet: "#7C3AED",
  indigo: "#5A51E8",
  blue: "#587EEB",
  sky: "#40BAFB",
  cyan: "#06B6D4",
  teal: "#14B8A6",
  mint: "#35E2B5",
  emerald: "#10B981",
  green: "#4DEF77",
  lime: "#9FF635",
  slate: "#9795A0",
  gray: "#9795A0",
};

const DSL_KEYWORDS = new Set([
  "server",
  "role",
  "category",
  "text",
  "voice",
  "focus",
]);

export function resolveDslColour(value: string): string {
  const trimmed = value.trim().replace(/^["']|["']$/g, "");
  const lower = trimmed.toLowerCase();
  if (NAMED_ROLE_COLOURS[lower]) return NAMED_ROLE_COLOURS[lower];
  if (isValidHex(trimmed)) return normalizeHex(trimmed);
  if (isValidHex(`#${trimmed}`)) return normalizeHex(`#${trimmed}`);
  return "#7F68EC";
}

function slugifyId(prefix: string, name: string, index: number): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${prefix}-${slug || "item"}-${index + 1}`;
}

export function tokenizeServerDsl(source: string): DslToken[] {
  const tokens: DslToken[] = [];
  const lines = source.split(/\r?\n/);

  lines.forEach((rawLine, lineIdx) => {
    const line = lineIdx + 1;
    let i = 0;

    while (i < rawLine.length) {
      const ch = rawLine[i];

      if (ch === " " || ch === "\t") {
        let j = i;
        while (j < rawLine.length && (rawLine[j] === " " || rawLine[j] === "\t")) j++;
        tokens.push({ type: "whitespace", value: rawLine.slice(i, j), line, column: i + 1 });
        i = j;
        continue;
      }

      if (
        (ch === "/" && rawLine[i + 1] === "/") ||
        (ch === "#" && !/^#(?:[0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})(?![0-9A-Za-z_])/.test(rawLine.slice(i)))
      ) {
        tokens.push({
          type: "comment",
          value: rawLine.slice(i),
          line,
          column: i + 1,
        });
        break;
      }

      if (ch === "{" || ch === "}" || ch === ":" || ch === ",") {
        tokens.push({ type: "punctuation", value: ch, line, column: i + 1 });
        i++;
        continue;
      }

      if (ch === '"' || ch === "'") {
        const quote = ch;
        let j = i + 1;
        while (j < rawLine.length && rawLine[j] !== quote) {
          if (rawLine[j] === "\\" && j + 1 < rawLine.length) j += 2;
          else j++;
        }
        if (j < rawLine.length) j++;
        tokens.push({
          type: "string",
          value: rawLine.slice(i, j),
          line,
          column: i + 1,
        });
        i = j;
        continue;
      }

      if (/[0-9]/.test(ch)) {
        let j = i;
        while (j < rawLine.length && /[0-9.]/.test(rawLine[j])) j++;
        tokens.push({
          type: "number",
          value: rawLine.slice(i, j),
          line,
          column: i + 1,
        });
        i = j;
        continue;
      }

      if (/[A-Za-z_#-]/.test(ch)) {
        let j = i;
        while (j < rawLine.length && /[A-Za-z0-9_#-]/.test(rawLine[j])) j++;
        const word = rawLine.slice(i, j);
        // Check if followed by ':' -> property
        let k = j;
        while (k < rawLine.length && (rawLine[k] === " " || rawLine[k] === "\t")) k++;
        const type =
          rawLine[k] === ":"
            ? "property"
            : DSL_KEYWORDS.has(word.toLowerCase())
              ? "keyword"
              : "identifier";
        tokens.push({ type, value: word, line, column: i + 1 });
        i = j;
        continue;
      }

      tokens.push({ type: "unknown", value: ch, line, column: i + 1 });
      i++;
    }
  });

  return tokens;
}

function parsePropsBlock(
  rawBlock: string,
  line: number,
  diagnostics: DslDiagnostic[]
): Record<string, string> {
  const result: Record<string, string> = {};
  const trimmed = rawBlock.trim();
  if (!trimmed) return result;

  // Split by comma or semicolon outside quotes
  const entries: string[] = [];
  let current = "";
  let quote: string | null = null;
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if ((ch === '"' || ch === "'") && trimmed[i - 1] !== "\\") {
      quote = quote === ch ? null : quote ?? ch;
      current += ch;
    } else if ((ch === "," || ch === ";") && !quote) {
      if (current.trim()) entries.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  if (current.trim()) entries.push(current.trim());

  for (const entry of entries) {
    const colonIdx = entry.indexOf(":");
    if (colonIdx === -1) {
      diagnostics.push({
        line,
        column: 1,
        severity: "error",
        message: `Expected "key: value" inside "{ ... }", got "${entry}".`,
      });
      continue;
    }
    const key = entry.slice(0, colonIdx).trim().toLowerCase();
    const val = entry
      .slice(colonIdx + 1)
      .trim()
      .replace(/^["']|["']$/g, "");
    if (!key || !val) {
      diagnostics.push({
        line,
        column: 1,
        severity: "error",
        message: `Property "${entry}" is missing a key or value.`,
      });
      continue;
    }
    result[key] = val;
  }

  return result;
}

function stripTrailingComment(line: string): string {
  let quote: string | null = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if ((ch === '"' || ch === "'") && line[i - 1] !== "\\") {
      quote = quote === ch ? null : quote ?? ch;
    } else if (
      !quote &&
      ((ch === "/" && line[i + 1] === "/") ||
        (ch === "#" && !/^#(?:[0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})(?![0-9A-Za-z_])/.test(line.slice(i))))
    ) {
      return line.slice(0, i);
    }
  }
  return line;
}

function splitHeaderAndInlineBlock(
  rest: string,
  lineNum: number,
  diagnostics: DslDiagnostic[]
): { label: string; opensBlock: boolean; props: Record<string, string> } {
  const openIdx = rest.indexOf("{");
  if (openIdx === -1) {
    return {
      label: rest.trim().replace(/^["']|["']$/g, ""),
      opensBlock: false,
      props: {},
    };
  }

  const label = rest.slice(0, openIdx).trim().replace(/^["']|["']$/g, "");
  const closeIdx = rest.lastIndexOf("}");
  if (closeIdx > openIdx) {
    const inner = rest.slice(openIdx + 1, closeIdx);
    const props = parsePropsBlock(inner, lineNum, diagnostics);
    return { label, opensBlock: false, props };
  }

  return { label, opensBlock: true, props: {} };
}

export function parseServerDsl(source: string): ParsedServerDsl {
  const tokens = tokenizeServerDsl(source);
  const diagnostics: DslDiagnostic[] = [];
  const roles: ServerRole[] = [];
  const categories: ServerCategory[] = [];
  const looseChannels: ServerChannel[] = [];

  let serverName = "";
  let serverIcon: string | undefined;
  let serverAccent: string | undefined;
  let sawServerLine = false;

  const blockStack: Array<
    | { kind: "server"; line: number }
    | { kind: "category"; category: ServerCategory; line: number }
  > = [];

  const lines = source.split(/\r?\n/);
  lines.forEach((rawLine, idx) => {
    const lineNum = idx + 1;
    const stripped = stripTrailingComment(rawLine).trim();
    if (!stripped) return;

    if (stripped === "}") {
      if (blockStack.length === 0) {
        diagnostics.push({
          line: lineNum,
          column: 1,
          severity: "error",
          message: "Unexpected closing brace '}'.",
        });
      } else {
        blockStack.pop();
      }
      return;
    }

    const match = stripped.match(/^([A-Za-z_][A-Za-z0-9_-]*)(?:\s+(.*))?$/);
    if (!match) {
      diagnostics.push({
        line: lineNum,
        column: 1,
        severity: "error",
        message: `Could not parse statement "${stripped}".`,
      });
      return;
    }

    const keyword = match[1].toLowerCase();
    const rest = (match[2] ?? "").trim();

    if (keyword === "server") {
      if (sawServerLine) {
        diagnostics.push({
          line: lineNum,
          column: 1,
          severity: "warning",
          message: "Multiple 'server' declarations found; using the latest name.",
        });
      }
      sawServerLine = true;
      const { label, opensBlock, props } = splitHeaderAndInlineBlock(rest, lineNum, diagnostics);
      if (!label) {
        diagnostics.push({
          line: lineNum,
          column: 1,
          severity: "error",
          message: "Server declaration requires a name, e.g. `server Study Crew`.",
        });
      } else {
        serverName = label;
      }
      if (props.icon) serverIcon = props.icon;
      if (props.accent || props.colour || props.color) {
        serverAccent = resolveDslColour(props.accent || props.colour || props.color);
      }
      if (opensBlock) {
        blockStack.push({ kind: "server", line: lineNum });
      }
      return;
    }

    if (keyword === "role") {
      const { label, opensBlock, props } = splitHeaderAndInlineBlock(rest, lineNum, diagnostics);
      if (!label) {
        diagnostics.push({
          line: lineNum,
          column: 1,
          severity: "error",
          message: "Role declaration requires a name, e.g. `role Host { colour: amber }`.",
        });
        return;
      }
      if (opensBlock) {
        diagnostics.push({
          line: lineNum,
          column: 1,
          severity: "error",
          message: `Unclosed '{' on role "${label}".`,
        });
        return;
      }
      const colourRaw = props.colour || props.color || "purple";
      roles.push({
        id: slugifyId("role", label, roles.length),
        name: label,
        colour: resolveDslColour(colourRaw),
        ...(props.permissions
          ? { permissions: props.permissions.split(/\s+/).filter(Boolean) }
          : {}),
      });
      return;
    }

    if (keyword === "category") {
      const { label, opensBlock } = splitHeaderAndInlineBlock(rest, lineNum, diagnostics);
      if (!label) {
        diagnostics.push({
          line: lineNum,
          column: 1,
          severity: "error",
          message: "Category declaration requires a name, e.g. `category Chat {`.",
        });
        return;
      }
      const category: ServerCategory = {
        id: slugifyId("cat", label, categories.length),
        name: label,
        channels: [],
      };
      categories.push(category);
      if (opensBlock) {
        blockStack.push({ kind: "category", category, line: lineNum });
      }
      return;
    }

    if (keyword === "text" || keyword === "voice" || keyword === "focus") {
      const { label, opensBlock, props } = splitHeaderAndInlineBlock(rest, lineNum, diagnostics);
      if (!label) {
        diagnostics.push({
          line: lineNum,
          column: 1,
          severity: "error",
          message: `Channel declaration '${keyword}' requires a name.`,
        });
        return;
      }
      if (opensBlock) {
        diagnostics.push({
          line: lineNum,
          column: 1,
          severity: "error",
          message: `Unclosed '{' on channel "${label}".`,
        });
        return;
      }

      const activeCategory = [...blockStack]
        .reverse()
        .find((b): b is { kind: "category"; category: ServerCategory; line: number } => b.kind === "category");

      const channelIndex = activeCategory
        ? activeCategory.category.channels.length
        : looseChannels.length;

      const channel: ServerChannel = {
        id: slugifyId("ch", label, channelIndex),
        name: label,
        kind: keyword as ServerChannelKind,
        ...(props.icon ? { icon: props.icon } : {}),
        ...(props.topic ? { topic: props.topic } : {}),
        ...(props.slowmode && Number.isFinite(Number(props.slowmode))
          ? { slowmodeSeconds: Math.max(0, Math.round(Number(props.slowmode))) }
          : {}),
        ...(props.private === "true" ? { private: true } : {}),
      };

      if (activeCategory) {
        activeCategory.category.channels.push(channel);
      } else {
        looseChannels.push(channel);
      }
      return;
    }

    diagnostics.push({
      line: lineNum,
      column: 1,
      severity: "error",
      message: `Unknown keyword "${keyword}". Expected server, role, category, text, voice, or focus.`,
    });
  });

  for (const unclosed of blockStack) {
    diagnostics.push({
      line: unclosed.line,
      column: 1,
      severity: "error",
      message: `Unclosed '{' opened at line ${unclosed.line}.`,
    });
  }

  if (!sawServerLine) {
    diagnostics.push({
      line: 1,
      column: 1,
      severity: "error",
      message: "Missing `server <Name>` header.",
    });
  }

  if (looseChannels.length > 0) {
    categories.unshift({
      id: "cat-channels",
      name: "Channels",
      channels: looseChannels,
    });
  }

  const hasErrors = diagnostics.some((d) => d.severity === "error");

  return {
    ok: !hasErrors && serverName.length > 0,
    name: serverName,
    ...(serverIcon ? { icon: serverIcon } : {}),
    ...(serverAccent ? { accentHex: serverAccent } : {}),
    roles,
    categories,
    diagnostics,
    tokens,
  };
}

function formatDslColour(hex: string): string {
  const norm = normalizeHex(hex, "");
  for (const [name, namedHex] of Object.entries(NAMED_ROLE_COLOURS)) {
    if (namedHex.toLowerCase() === norm) return name;
  }
  return norm || hex;
}

export function exportServerToDsl(
  server: Pick<StudyServer, "name" | "icon" | "accentHex" | "roles" | "categories">
): string {
  const lines: string[] = [];
  const serverProps: string[] = [];
  if (server.icon) serverProps.push(`icon: ${server.icon}`);
  if (server.accentHex) serverProps.push(`accent: ${formatDslColour(server.accentHex)}`);
  lines.push(
    serverProps.length > 0
      ? `server ${server.name} { ${serverProps.join(", ")} }`
      : `server ${server.name}`
  );

  for (const role of server.roles) {
    const props = [`colour: ${formatDslColour(role.colour)}`];
    if (role.permissions && role.permissions.length > 0) {
      props.push(`permissions: "${role.permissions.join(" ")}"`);
    }
    lines.push(`  role ${role.name} { ${props.join(", ")} }`);
  }

  for (const cat of server.categories) {
    lines.push(`  category ${cat.name} {`);
    for (const ch of cat.channels) {
      const chProps: string[] = [];
      if (ch.icon) chProps.push(`icon: ${ch.icon}`);
      if (ch.topic) chProps.push(`topic: "${ch.topic.replace(/"/g, '\\"')}"`);
      if (typeof ch.slowmodeSeconds === "number" && ch.slowmodeSeconds > 0) {
        chProps.push(`slowmode: ${ch.slowmodeSeconds}`);
      }
      if (ch.private) chProps.push(`private: true`);
      lines.push(
        chProps.length > 0
          ? `    ${ch.kind} ${ch.name} { ${chProps.join(", ")} }`
          : `    ${ch.kind} ${ch.name}`
      );
    }
    lines.push("  }");
  }

  return lines.join("\n");
}

// ─── Portable Invite Encode / Decode ─────────────────────────────

function utf8ToBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToUtf8(b64url: string): string {
  const padded = b64url.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((b64url.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

const INVITE_PREFIX = "sylf1_";

interface CompactInvitePayload {
  v: 1;
  n: string;
  i?: string;
  a?: string;
  r?: Array<[string, string]>;
  c: Array<[string, Array<[string, string, string?]>]>;
}

export function encodeServerInvite(
  server: Pick<StudyServer, "name" | "icon" | "accentHex" | "roles" | "categories">
): string {
  const payload: CompactInvitePayload = {
    v: 1,
    n: server.name,
    ...(server.icon ? { i: server.icon } : {}),
    ...(server.accentHex ? { a: server.accentHex } : {}),
    ...(server.roles.length > 0
      ? { r: server.roles.map((role) => [role.name, role.colour]) }
      : {}),
    c: server.categories.map((cat) => [
      cat.name,
      cat.channels.map((ch) =>
        ch.icon ? [ch.kind, ch.name, ch.icon] : [ch.kind, ch.name]
      ),
    ]),
  };
  return `${INVITE_PREFIX}${utf8ToBase64Url(JSON.stringify(payload))}`;
}

export function buildServerInviteUrl(
  inviteCode: string,
  origin = "https://sylf.app"
): string {
  const base = origin.replace(/\/+$/, "");
  return `${base}/social?invite=${encodeURIComponent(inviteCode)}`;
}

export function extractInviteCode(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  // Match URL forms like https://sylf.app/social?invite=... or /invite/<code>
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith("/")) {
    try {
      const url = new URL(trimmed, "https://sylf.app");
      const queryInvite = url.searchParams.get("invite");
      if (queryInvite) return queryInvite.trim();
      const pathMatch = url.pathname.match(/\/invite\/([^/]+)\/?$/i);
      if (pathMatch?.[1]) return decodeURIComponent(pathMatch[1]).trim();
    } catch {
      return null;
    }
  }

  return trimmed;
}

export type DecodeInviteResult =
  | {
      ok: true;
      inviteCode: string;
      server: Pick<StudyServer, "name" | "icon" | "accentHex" | "roles" | "categories">;
    }
  | { ok: false; error: string };

export function decodeServerInvite(rawInput: string): DecodeInviteResult {
  const code = extractInviteCode(rawInput);
  if (!code) {
    return { ok: false, error: "Paste an invite link or code." };
  }

  if (!code.startsWith(INVITE_PREFIX)) {
    return { ok: false, error: "Invalid or unrecognized invite code." };
  }

  try {
    const json = base64UrlToUtf8(code.slice(INVITE_PREFIX.length));
    const parsed = JSON.parse(json) as Partial<CompactInvitePayload>;
    if (
      parsed.v !== 1 ||
      typeof parsed.n !== "string" ||
      !parsed.n.trim() ||
      !Array.isArray(parsed.c)
    ) {
      return { ok: false, error: "Invite payload is malformed." };
    }

    const roles: ServerRole[] = Array.isArray(parsed.r)
      ? parsed.r
          .filter((item): item is [string, string] => Array.isArray(item) && typeof item[0] === "string")
          .map(([name, colour], idx) => ({
            id: slugifyId("role", name, idx),
            name,
            colour: resolveDslColour(colour || "purple"),
          }))
      : [];

    const categories: ServerCategory[] = parsed.c
      .filter((cat): cat is [string, Array<[string, string, string?]>] =>
        Array.isArray(cat) && typeof cat[0] === "string" && Array.isArray(cat[1])
      )
      .map(([catName, channels], catIdx) => ({
        id: slugifyId("cat", catName, catIdx),
        name: catName,
        channels: channels
          .filter((ch): ch is [string, string, string?] =>
            Array.isArray(ch) && typeof ch[0] === "string" && typeof ch[1] === "string"
          )
          .map(([kind, chName, icon], chIdx) => ({
            id: slugifyId("ch", chName, chIdx),
            name: chName,
            kind: kind === "voice" || kind === "focus" ? kind : "text",
            ...(icon ? { icon } : {}),
          })),
      }));

    return {
      ok: true,
      inviteCode: code,
      server: {
        name: parsed.n.trim(),
        ...(typeof parsed.i === "string" && parsed.i ? { icon: parsed.i } : {}),
        ...(typeof parsed.a === "string" && isValidHex(parsed.a)
          ? { accentHex: normalizeHex(parsed.a) }
          : {}),
        roles,
        categories,
      },
    };
  } catch {
    return { ok: false, error: "Could not decode invite link." };
  }
}
