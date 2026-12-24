import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import Anthropic from "npm:@anthropic-ai/sdk@0.131.0";
import { budgetGate } from "../_shared/ai-budget.ts";
import { BLOCKED, checkMeaning } from "../_shared/name-meaning.mjs";

/**
 * name-meaning (owner 2026-12-24: 「図鑑生成時にこれも精度よく作れるの？」→「進めて」)
 *
 * For one species the databases know: Claude looks for what the name means (a dictionary) and why it was chosen (the
 * words of the author, or of later literature), and the server keeps the answer as a DRAFT in name_meanings. Nothing
 * here reaches the site: the owner reads the sources in the admin and publishes it. Checks: _shared/name-meaning.mjs
 * (the quote was on a page read in this run; a reason needs a quote that states one; no guess words; sites that refuse
 * automated reading are neither searched nor read). Nothing found: no row.
 * Called once by post-check for a new species, or by the admin. A species that has a row is not looked up again.
 * Stops at the shared monthly AI budget. Secrets: ANTHROPIC_API_KEY; optional NAME_MEANING_MODEL (default claude-opus-5-6).
 */

const MODEL = Deno.env.get("NAME_MEANING_MODEL") || "claude-opus-5-6";

const ALLOWED_ORIGINS = [
  "https://aroidorigins.com",
  "https://plantsstory.github.io",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
];
function corsFor(req: Request) {
  const origin = req.headers.get("origin") || "";
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Vary": "Origin",
  };
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

export const SYSTEM = `You find what the scientific name of one aroid species means and, if a source states it, why the name was chosen.

Look for, in this order:
1. The original description (protologue), often on archive.org or in a journal's own PDF: an "Etymology" or "Eponymy"
   paragraph, or a sentence such as "The species is named in honor of …". Later formal literature may state it too.
2. A dictionary for the words of the name: Lewis & Short's Latin dictionary (1879) or Jackson's Glossary of Botanic
   Terms (1900) on archive.org, or Charters' California Plant Names on calflora.net.

Rules, all of them strict:
- Use web_search to find pages and web_fetch to read them. Only a page you fetched counts. Never answer from memory.
- Each quote is copied exactly from the fetched page (no paraphrase, no translation, no fixing), at most 25 words, the
  shortest part that says it, and is cited from that page.
- Keep the meaning of the word and the reason apart.
  "word": what the word itself means, from a dictionary.
  "reason": why, or for whom, this species was given the name. Only when the quoted sentence itself states it ("named in
  honor of", "the epithet refers to" …). Null otherwise, and null is a good answer.
  "fact": use it only when there is no stated reason: one plain fact a source gives that touches the name, written as a
  fact and never as the reason. Examples: the type specimen was collected by a person with that surname; it was
  collected near a place with that name; the author described the leaf with the same word.
- A surname in the name is not proof of an honour. A place in the name is not proof the name was taken from it. A leaf
  that fits the word is not proof of the reason. Say only what the source says.
- No guesses and no words such as probably, perhaps, おそらく, と思われる. No sizes in cm or mm. No nurseries, shops, blogs,
  growing guides, forums, Wikipedia or social media as a source.
- "ja" is plain polite Japanese (です・ます), each part one or two complete sentences that end in 「。」. Scientific names,
  people and places stay in the Latin alphabet, never katakana. Form of "word": ラテン語で「…」という意味の言葉です。
  "en" is the same content in plain English, and ends with a full stop.
- Do not write that the reason is unknown; that sentence is added for you.
- "reason_by": "author" when the person who named the species says it in the original description, else "literature".
- "source": a short citation, e.g. "Croat & Acebey 2005, Novon 15(1): 84–85" or "Lewis & Short 1879, Harpers' Latin Dictionary: regalis".

Write your answer text with each quote once, cited. Then end with a JSON block exactly like this, and nothing after it:
\`\`\`json
{"word": {"ja": "...", "en": "..."} or null,
 "reason": {"ja": "...", "en": "..."} or null,
 "fact": {"ja": "...", "en": "..."} or null,
 "reason_by": "author" or "literature" or null,
 "sources": [{"for": "word" or "reason" or "fact", "quote": "...", "source": "...", "url": "the fetched page"}]}
\`\`\``;

// deno-lint-ignore no-explicit-any
function lastJson(text: string): any {
  const m = [...text.matchAll(/```json\s*([\s\S]*?)```/g)].pop();
  const raw = m ? m[1] : (text.match(/\{[\s\S]*\}\s*$/) || [""])[0];
  try { return JSON.parse(raw); } catch (_e) { return null; }
}

const handle = async (req: Request): Promise<Response> => {
  if (req.method !== "POST") return json({ ok: false }, 405);
  const url = Deno.env.get("SUPABASE_URL") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const auth = req.headers.get("Authorization") || "";
  const byServer = !!serviceKey && auth.replace(/^Bearer /, "") === serviceKey;   // post-check, for a new species
  if (!byServer) {
    const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY") || "", { global: { headers: { Authorization: auth } } });
    const { data: who } = await userClient.auth.getUser().catch(() => ({ data: { user: null } }));
    if (who?.user?.app_metadata?.role !== "admin") return json({ ok: false, error: "admin only" }, 403);
  }

  const body = await req.json().catch(() => ({}));
  const id = Number(body?.cultivar_id);
  if (!Number.isInteger(id) || id <= 0) return json({ ok: false, error: "cultivar_id" }, 400);

  const db = createClient(url, serviceKey);
  const { data: c } = await db.from("cultivars").select("id, cultivar_name, type, origins").eq("id", id).maybeSingle();
  if (!c) return json({ ok: false, error: "not found" }, 404);
  if (c.type !== "species") return json({ ok: false, error: "species only" }, 400);
  const { data: have, error: haveErr } = await db.from("name_meanings").select("status").eq("cultivar_id", id).maybeSingle();
  if (haveErr) return json({ ok: false, error: "name_meanings is not ready" }, 500);   // no money spent on an answer that cannot be kept
  if (have) return json({ ok: true, saved: false, note: "there is one already" });

  const gate = await budgetGate(db);
  if (!gate.ok) return json({ ok: false, error: "budget", spent: gate.spent, budget: gate.budget });

  // where the description is, to find it faster (never used as an answer)
  // deno-lint-ignore no-explicit-any
  const s = ((c.origins || []).find((o: any) => o && !o._type) || {}).structured || {};
  const hint = [s.author_name && `Author: ${s.author_name}`, s.publication_year && `Year: ${s.publication_year}`, s.publication && `Published in: ${s.publication}`]
    .filter(Boolean).join("\n");

  const key = Deno.env.get("ANTHROPIC_API_KEY");
  if (!key) return json({ ok: false, error: "ANTHROPIC_API_KEY is not set" }, 500);
  const client = new Anthropic({ apiKey: key });
  // deno-lint-ignore no-explicit-any
  const tools: any[] = [
    { type: "web_search_20260318", name: "web_search", max_uses: 4, blocked_domains: BLOCKED },
    { type: "web_fetch_20260318", name: "web_fetch", max_uses: 4, blocked_domains: BLOCKED, citations: { enabled: true }, max_content_tokens: 40000 },
  ];
  // deno-lint-ignore no-explicit-any
  const messages: any[] = [{ role: "user", content: `Species: ${c.cultivar_name}\n${hint}\nWhat does its name mean, and does a source state why it was chosen?` }];
  let text = "", inTok = 0, outTok = 0, searches = 0, servedBy = MODEL;
  const reads: { url: string; text: string }[] = [];
  const fetched: string[] = [];
  try {
    for (let round = 0; round < 4; round++) {
      // deno-lint-ignore no-explicit-any
      const res: any = await client.beta.messages.create({
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        model: MODEL,
        max_tokens: 16000,
        system: SYSTEM,
        output_config: { effort: "medium" },
        tools,
        messages,
        // deno-lint-ignore no-explicit-any
      } as any);
      servedBy = res.model || servedBy;
      inTok += res.usage?.input_tokens || 0;
      outTok += res.usage?.output_tokens || 0;
      searches += res.usage?.server_tool_use?.web_search_requests || 0;
      if (res.stop_reason === "refusal") throw new Error("Claude declined the request");
      for (const b of res.content || []) {
        if (b.type === "web_fetch_tool_result" && b.content?.type === "web_fetch_result" && b.content.url) {
          fetched.push(String(b.content.url));
          const src = b.content.content?.source;
          if (src?.type === "text" && typeof src.data === "string") reads.push({ url: String(b.content.url), text: src.data });
        }
        if (b.type !== "text") continue;
        text += b.text || "";
        for (const ct of b.citations || []) {
          if (ct && typeof ct.cited_text === "string" && ct.type !== "web_search_result_location") reads.push({ url: "", text: ct.cited_text });
        }
      }
      if (res.stop_reason !== "pause_turn") break;
      messages.push({ role: "assistant", content: res.content });
    }
  } finally {
    await db.from("ai_usage_log").insert({
      provider: "anthropic", model: servedBy, purpose: "name_meaning", cultivar_name: c.cultivar_name,
      input_tokens: inTok, output_tokens: outTok, web_search_calls: searches,
    });
  }

  const answer = lastJson(text);
  const m = checkMeaning(answer, reads, fetched);
  if (!m) return json({ ok: true, saved: false, note: answer && (answer.word || answer.reason || answer.fact) ? "not confirmed" : "not found" });
  const { error } = await db.from("name_meanings").insert({
    cultivar_id: id, name: c.cultivar_name, ja: m.ja, en: m.en, src: m.src, level: m.level, status: "draft", filled_by: "ai", model: servedBy,
  });
  if (error) return json({ ok: false, error: error.message.slice(0, 200) }, 500);
  return json({ ok: true, saved: true, level: m.level });
};

serve(async (req: Request) => {
  const cors = corsFor(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  let res: Response;
  try { res = await handle(req); } catch (e) { res = json({ ok: false, error: String((e as Error)?.message || e).slice(0, 200) }, 500); }
  for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
  return res;
});
