/**
 * A minimal DeepSeek chat call for offline scripts, sending the same request shape as Sylf's adapter
 * (lib/ai/providers/deepseek.ts): Sylf's model, base URL and key, JSON replies, thinking off. The adapter itself mixes type-only
 * imports that plain Node cannot run, and scripts need none of its streaming, tools or telemetry.
 */
const BASE = process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com";

/**
 * messages: [{ role, content }] where content is a string or [{ type: "text", text } | { type: "image_url", image_url: { url } }].
 * Returns { text, usage: { promptTokens, completionTokens, cacheHitTokens } }.
 */
export async function deepseekJson({ model, system, messages, maxTokens = 1200, signal }) {
  // Keys pasted from a web page can carry invisible characters (zero-width spaces), which a header cannot hold.
  const key = (process.env.DEEPSEEK_API_KEY ?? "").replace(/[^\x21-\x7e]/g, "");
  if (!key) throw new Error("DEEPSEEK_API_KEY is not set (.env.local).");
  const body = JSON.stringify({
    model,
    messages: [{ role: "system", content: system }, ...messages],
    response_format: { type: "json_object" },
    temperature: 0,
    max_tokens: maxTokens,
    thinking: { type: "disabled" },
  });
  const delays = [800, 2000, 5000, 10000];
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(`${BASE}/chat/completions`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${key}` }, body, signal });
    if (response.ok) {
      const data = await response.json();
      return {
        text: data.choices?.[0]?.message?.content ?? "",
        usage: { promptTokens: data.usage?.prompt_tokens ?? 0, completionTokens: data.usage?.completion_tokens ?? 0, cacheHitTokens: data.usage?.prompt_cache_hit_tokens ?? 0 },
      };
    }
    const retryable = response.status === 429 || response.status >= 500;
    if (!retryable || attempt >= delays.length) throw new Error(`DeepSeek ${response.status}: ${(await response.text()).slice(0, 200)}`);
    await new Promise((resolve) => setTimeout(resolve, delays[attempt]));
  }
}
