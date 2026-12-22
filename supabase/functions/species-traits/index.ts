import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import Anthropic from "npm:@anthropic-ai/sdk@0.131.0";
import { budgetGate } from "../_shared/ai-budget.ts";
import { checkAnswer, PATTERNS } from "../_shared/species-traits.mjs";

/**
 * species-traits (owner 2026-12-22: 「どのように生えているかと葉柄の断面の2つの項目がほしい。記載があれば書く、
 * 憶測では書かないような仕組みにして欲しい」)
 *
 * For one species, asked by the admin (「記載文から調べる」 on the entry page, an admin JWT): Claude finds the formal
 * description (the protologue or a later formal redescription), reads it with web fetch, and answers the growth habit
 * and the petiole cross-section with the words of the description. A value is saved only when
 *   - the quote is words the server itself read from a page in this run (a citation's cited_text, or the text of a
 *     fetched page), not words the model wrote;
 *   - the page is one fetched in this run;
 *   - the petiole quote has the word petiole in it ("petioles … terete", 12-23: "terete" alone could be the peduncle);
 *   - the quote contains the word for every value (Terrestrial → terrestrial, sulcate → sulcate …, _shared/species-traits.mjs);
 *   - it has a citation.
 * The table's own check (species_trait_ok) says the same again. A field already filled (by the admin or before) is
 * never overwritten here; a field not found stays empty. One species per call: the owner checks a few first.
 * Stops at the shared monthly AI budget. Secrets: ANTHROPIC_API_KEY; optional SPECIES_TRAITS_MODEL
 * (default claude-opus-5-6: owner 12-22, one run a species, accuracy first).
 */

const MODEL = Deno.env.get("SPECIES_TRAITS_MODEL") || "claude-opus-5-6";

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

const WORDS = Object.entries(PATTERNS).map(([f, m]) => `${f}: ${Object.keys(m as Record<string, string>).join(", ")}`).join("\n");

export const SYSTEM = `You look up two facts about one Anthurium (or other aroid) species in its formal taxonomic description:
the protologue (the original description) or a later formal redescription in a taxonomic work (a revision, a flora,
a journal article). Croat's descriptions usually begin with the growth habit ("Epiphytic", "Terrestrial",
"Hemiepiphytic", "Terrestrial or lithophytic" …) and describe the petiole's shape in cross-section in the petiole
clause ("terete", "subterete", "D-shaped", "sulcate adaxially", "ribbed" …). Latin descriptions say it in Latin
("Planta terrestris", "petiolus teres", "supra canaliculatus").

Rules, all of them strict:
- Use web_search to find the description and web_fetch to read it. Only a page you fetched counts.
- Quote the description's own words, copied exactly as they are on the fetched page (no paraphrase, no translation,
  no fixing). Quote the shortest part that says it: for the habit the first words of the description
  ("Terrestrial;"), for the petiole the word petiole itself and the words of the same clause about its shape
  ("petioles subterete, sharply sulcate adaxially"). A petiole quote without the word petiole (petioles, petiolis,
  petiolus) is thrown away: "terete" alone could be the peduncle.
- Leave lengths and widths (cm, mm) out. When they stand between the word petiole and its shape, put one "…" in
  their place: "petioles 20-40 cm long, 5 mm diam., terete" is quoted as "petioles … terete". Only one "…", only in
  the petiole quote, only inside the petiole clause, never across another part of the plant (peduncle, geniculum,
  blade). Everything else is one unbroken part.
- Each quote must be cited from the fetched page; with a "…", cite the whole petiole clause.
- The words must belong to this species' own description, not to a related species, a key couplet, a discussion,
  a nursery or a growing guide. Never infer: not from the section or the relatives, not from photos, not from how it
  is grown. If the description does not say it, answer null for that field. Null is a good answer.
- Values, only from this list, each one that the quoted words say:
${WORDS}
- "source": the citation of the work, e.g. "Croat & Vannini 2010, Aroideana 33: 162". "source_kind": "protologue" or
  "redescription".

Write your answer text with each quote once, cited. Then end with a JSON block exactly like this, and nothing after it:
\`\`\`json
{"habit": {"vals": ["terrestrial"], "quote": "...", "source": "...", "url": "the fetched page", "source_kind": "protologue"} or null,
 "petiole": {"vals": ["terete"], "quote": "petioles … terete", "source": "...", "url": "...", "source_kind": "protologue"} or null}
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
  const auth = req.headers.get("Authorization") || "";
  const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY") || "", { global: { headers: { Authorization: auth } } });
  const { data: who } = await userClient.auth.getUser().catch(() => ({ data: { user: null } }));
  // or post-check, for a new species (12-22): the service key
  const byServer = auth.replace(/^Bearer /, "") === Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!byServer && who?.user?.app_metadata?.role !== "admin") return json({ ok: false, error: "admin only" }, 403);

  const body = await req.json().catch(() => ({}));
  const id = Number(body?.cultivar_id);
  if (!Number.isInteger(id) || id <= 0) return json({ ok: false, error: "cultivar_id" }, 400);

  const db = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "");
  const { data: c } = await db.from("cultivars").select("id, cultivar_name, type, origins").eq("id", id).maybeSingle();
  if (!c) return json({ ok: false, error: "not found" }, 404);
  if (c.type !== "species") return json({ ok: false, error: "species only" }, 400);
  const { data: have } = await db.from("species_traits").select("field").eq("cultivar_id", id);
  const want = ["habit", "petiole"].filter((f) => !(have || []).some((r: { field: string }) => r.field === f));
  if (!want.length) return json({ ok: true, saved: [], note: "both filled already" });

  const gate = await budgetGate(db);
  if (!gate.ok) return json({ ok: false, error: "budget", spent: gate.spent, budget: gate.budget });

  // what the archive already knows of the description, to find it faster (never used as an answer)
  // deno-lint-ignore no-explicit-any
  const s = ((c.origins || []).find((o: any) => o && !o._type) || {}).structured || {};
  const hint = [s.author_name && `Author: ${s.author_name}`, s.publication_year && `Year: ${s.publication_year}`]
    .filter(Boolean).join("\n");

  const key = Deno.env.get("ANTHROPIC_API_KEY");
  if (!key) return json({ ok: false, error: "ANTHROPIC_API_KEY is not set" }, 500);
  const client = new Anthropic({ apiKey: key });
  // deno-lint-ignore no-explicit-any
  const tools: any[] = [
    { type: "web_search_20260318", name: "web_search", max_uses: 4 },
    { type: "web_fetch_20260318", name: "web_fetch", max_uses: 4, citations: { enabled: true }, max_content_tokens: 60000 },
  ];
  // deno-lint-ignore no-explicit-any
  const messages: any[] = [{
    role: "user",
    content: `Species: ${c.cultivar_name}\n${hint}\nFind its growth habit and petiole cross-section in its formal description: ${want.join(", ")}.`,
  }];
  let text = "", inTok = 0, outTok = 0, searches = 0, servedBy = MODEL;
  const texts: string[] = [];      // words the server read: cited_text of citations, and fetched text pages
  const fetched: string[] = [];    // pages fetched in this run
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
          if (src?.type === "text" && typeof src.data === "string") texts.push(src.data);
        }
        if (b.type !== "text") continue;
        text += b.text || "";
        for (const ct of b.citations || []) {
          if (ct && typeof ct.cited_text === "string" && ct.type !== "web_search_result_location") texts.push(ct.cited_text);
        }
      }
      if (res.stop_reason !== "pause_turn") break;
      messages.push({ role: "assistant", content: res.content });
    }
  } finally {
    await db.from("ai_usage_log").insert({
      provider: "anthropic", model: servedBy, purpose: "species_traits", cultivar_name: c.cultivar_name,
      input_tokens: inTok, output_tokens: outTok, web_search_calls: searches,
    });
  }

  const answer = lastJson(text) || {};
  const saved: string[] = [];
  const dropped: string[] = [];
  for (const f of want) {
    const a = checkAnswer(f, answer[f], texts, fetched);
    if (!a) { if (answer[f]) dropped.push(f); continue; }
    const { error } = await db.from("species_traits").insert({
      cultivar_id: id, field: f, vals: a.vals, quote: a.quote, source: a.source, url: a.url,
      source_kind: a.source_kind, filled_by: "ai", model: servedBy,
    });
    if (error) dropped.push(f); else saved.push(f);
  }
  // dropped: the model answered, but its words were not found on a page it read, or did not say the value
  return json({ ok: true, saved, dropped, not_found: want.filter((f) => !answer[f]) });
};

serve(async (req: Request) => {
  const cors = corsFor(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  let res: Response;
  try { res = await handle(req); } catch (e) { res = json({ ok: false, error: String((e as Error)?.message || e).slice(0, 200) }, 500); }
  for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
  return res;
});
