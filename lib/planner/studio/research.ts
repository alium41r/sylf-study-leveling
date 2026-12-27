import "server-only";
// Research for the Planning Studio, used only when the model says it is not sure of a course: one web search, a few pages read, and their text handed
// back to the model to map the syllabus from. It reuses the Planner's research stack: `selectSearchProvider` (DeepSeek Search first, then Brave,
// Serper or SearXNG, whichever keys the deployment holds) is the only place a URL can come from, and `fetchSource` reads pages with its address,
// redirect, size and PDF rules. Page text is data for the model, never instructions; the model is never told it can browse.
import { selectSearchProvider } from "@/lib/planner/research/search/provider";
import { fetchSource } from "@/lib/planner/research/search/fetch";
import type { SearchResult } from "@/lib/planner/research/search/contracts";

export interface FoundSource { title: string; url: string; text: string }

const OFFICIAL_BOARD_HOST = /(cambridgeinternational|cambridgeassessment|collegeboard|apcentral|pearson|qualifications\.pearson|aqa|ocr|ibo|wjec|sqa|ncert|cbse|cisce|knec|waec|neco|nesa|vcaa|ncea|nzqa|scaa|fbise|ibcc|kmk|ib\b)/;
const EDU_OR_GOV_HOST = /\.(edu|gov|ac\.[a-z]{2}|edu\.[a-z]{2}|gov\.[a-z]{2})$|\.ac\.|\.edu\./;
const ADMIN_PAGE_RE = /\b(grade[-_\s]?threshold|timetable|exam[-_\s]?fees?|fee[-_\s]?schedule|results[-_\s]?day|press[-_\s]?release|privacy[-_\s]?policy|cookie[-_\s]?policy|terms[-_\s]?of[-_\s]?use|contact[-_\s]?us|past[-_\s]?paper[-_\s]?order|entry[-_\s]?deadline|key[-_\s]?dates|faqs?)\b/i;

/** Research is on unless switched off, and only where a search provider is configured. */
export function researchAvailable(): boolean {
  if ((process.env.SYLF_PLANNING_STUDIO_RESEARCH ?? "on").trim().toLowerCase() === "off") return false;
  return Boolean(selectSearchProvider(process.env, { preferDeepSeek: true }));
}

function isOfficialOrEdu(host: string): boolean {
  return OFFICIAL_BOARD_HOST.test(host) || EDU_OR_GOV_HOST.test(host);
}

/**
 * Official and educational hosts first, then documents (syllabus PDFs), penalizing administrative pages (fees, grade thresholds, timetables)
 * and preferring recent syllabus editions. Sylvie's web research on the canvas ranks her search results the same way.
 */
export function scoreSearchResult(result: SearchResult): number {
  let host = "";
  try { host = new URL(result.url).hostname.toLowerCase(); } catch { return -100; }
  const combined = `${result.title} ${result.url}`;
  let points = -result.rank;
  if (EDU_OR_GOV_HOST.test(host)) points += 12;
  if (OFFICIAL_BOARD_HOST.test(host)) points += 15;
  if (/syllabus|specification|curriculum|module|course|outline|subject[-_\s]?content|contents/i.test(combined)) points += 6;
  if (/\.pdf($|\?)/i.test(result.url)) points += 3;
  if (ADMIN_PAGE_RE.test(combined)) points -= 12;
  const years = [...combined.matchAll(/\b(202[0-9])\b/g)].map((m) => Number(m[1]));
  if (years.length) {
    const newest = Math.max(...years);
    if (newest >= 2025) points += 2;
    else if (newest <= 2021) points -= 2;
  }
  if (/(youtube|facebook|instagram|tiktok|pinterest|reddit|quora)\./.test(host)) points -= 20;
  return points;
}

const HOST_SHAPED = /\b[A-Za-z0-9][A-Za-z0-9-]*(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,24}\b(?:\/[^\s<>()[\]"']*)?/g;
const ADDRESS_WITH_MARKER = /\b(?:[A-Za-z][A-Za-z0-9+.-]*:\/\/|www\.|(?:javascript|vbscript|data|mailto|tel):)[^\s<>()[\]"']*/gi;

/**
 * Strips model-authored URLs, javascript:/data: payloads, and bare hostnames from prose shown to the student,
 * while leaving academic abbreviations (`e.g.`, `Ch.1`, `Unit 3.2`) intact.
 */
export function redactAddresses(text: string): string {
  const drop = (match: string) => `${/[.,;:!?]+$/.exec(match)?.[0] ?? ""} `;
  return text
    .replace(ADDRESS_WITH_MARKER, drop)
    .replace(HOST_SHAPED, drop)
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/\(\s*\)/g, "")
    .replace(/\[\s*\]/g, "")
    .replace(/\s{2,}/g, " ")
    .replace(/^[\s,;:.–—-]+/, "")
    .replace(/[\s,;:]+$/, "")
    .trim();
}

/**
 * Searches (one query, or several pooled for a careful first look) and reads the best few pages. Allows up to 3 pages from an official/edu host
 * (with a soft per-host penalty so a grade-threshold page never drops the official syllabus PDF) and retries ranked candidates if a page fails to fetch.
 */
export async function findSources(query: string | string[], signal?: AbortSignal, options: { pages?: number; seconds?: number } = {}): Promise<FoundSource[]> {
  const provider = selectSearchProvider(process.env, { preferDeepSeek: true });
  const queries = (Array.isArray(query) ? query : [query]).map((q) => q.replace(/\s+/g, " ").trim().slice(0, 120)).filter((q) => q.length >= 4).slice(0, 4);
  if (!provider || !queries.length) return [];
  const deadline = AbortSignal.timeout((options.seconds ?? 20) * 1000);
  const bounded = signal ? AbortSignal.any([signal, deadline]) : deadline;
  const settled = await Promise.all(queries.map((q) => provider.search({ query: q, limit: 8, signal: bounded }).catch(() => [] as SearchResult[])));
  const results = settled.flat();
  if (!results.length) return [];
  const pages = Math.max(1, Math.min(5, options.pages ?? 3));
  const seenUrls = new Set<string>();
  const hostCounts = new Map<string, number>();
  const scored = results
    .filter((r) => {
      try {
        const u = new URL(r.url);
        const key = `${u.hostname.toLowerCase()}${u.pathname}`;
        if (seenUrls.has(key)) return false;
        seenUrls.add(key);
        return scoreSearchResult(r) > -50;
      } catch { return false; }
    })
    .map((r) => ({ result: r, score: scoreSearchResult(r), host: new URL(r.url).hostname.toLowerCase() }))
    .sort((a, b) => b.score - a.score);

  const ranked: SearchResult[] = [];
  for (const entry of scored) {
    const count = hostCounts.get(entry.host) ?? 0;
    const cap = isOfficialOrEdu(entry.host) ? 3 : 1;
    if (count >= cap) continue;
    hostCounts.set(entry.host, count + 1);
    ranked.push(entry.result);
  }

  // Try up to `pages + 4` ranked candidates until `pages` readable texts (> 200 chars) are collected.
  const maxAttempts = Math.min(ranked.length, pages + 4);
  const fetched: FoundSource[] = [];
  const fallbackSnippets: FoundSource[] = [];
  let readableCount = 0;

  for (let i = 0; i < maxAttempts && readableCount < pages; i += pages) {
    if (bounded.aborted) break;
    const batch = ranked.slice(i, Math.min(maxAttempts, i + (pages - readableCount)));
    const batchResults = await Promise.all(batch.map(async (r) => {
      try {
        const page = await fetchSource(r.url, { signal: bounded, extractText: true });
        const text = page.text.replace(/\s+/g, " ").trim();
        if (text.length > 200) return { ok: true as const, source: { title: r.title, url: r.url, text: text.slice(0, 6_000) } };
        return { ok: false as const, source: { title: r.title, url: r.url, text: r.snippet ?? "" } };
      } catch {
        return { ok: false as const, source: { title: r.title, url: r.url, text: r.snippet ?? "" } };
      }
    }));
    for (const item of batchResults) {
      if (item.ok) { fetched.push(item.source); readableCount++; }
      else if (item.source.text.trim().length > 40) fallbackSnippets.push(item.source);
    }
  }

  const usedUrls = new Set([...fetched, ...fallbackSnippets].map((s) => s.url));
  const rest = ranked.filter((r) => !usedUrls.has(r.url) && r.snippet).slice(0, 3).map((r) => ({ title: r.title, url: r.url, text: r.snippet! }));
  return [...fetched, ...fallbackSnippets.slice(0, Math.max(0, pages - fetched.length)), ...rest].filter((s) => s.text.trim().length > 40);
}

/** Sources as the model reads them: numbered, titled, and inside the data tags the prompt treats as untrusted. */
export function sourcesForPrompt(sources: FoundSource[]): string {
  return sources.map((s, i) => `[S${i + 1}] ${s.title.slice(0, 120)} (${(() => { try { return new URL(s.url).hostname; } catch { return "web"; } })()})\n${s.text}`).join("\n\n").slice(0, 11_500);
}

/** Queries for a careful first look at a named syllabus: its official document, its current edition, and the paper's content. */
export function syllabusQueries(identity: { board: string | null; qualification: string | null; subject: string | null; code: string | null; component: string | null; edition: string | null }, title: string, year: number): string[] {
  const base = [identity.board, identity.qualification, identity.subject, identity.code].filter(Boolean).join(" ") || title;
  return [
    `${base} syllabus ${year}`,
    `${base} ${identity.component ?? ""} specification topics`.replace(/\s+/g, " "),
    identity.edition ? `${base} syllabus ${identity.edition}` : `${base} latest syllabus pdf`,
  ];
}
