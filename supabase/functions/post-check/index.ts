import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { budgetGate } from "../_shared/ai-budget.ts";
import {
  arrivalMail, arrivalPush, autoResearch, freeChecks, gbifFlag, gbifQuery, hasMarks, parseAiReply, recordText, similarNames, SYSTEM, tidy, userPrompt,
} from "../_shared/post-check.mjs";
import { speciesCheckOnCreate } from "../_shared/species-db.ts";
import { pushToAdmins } from "../_shared/web-push.mjs";

// --- Mail sender (12-16): the site's mail comes from aroidorigins.com (Resend verified it on 12-13). The fallback to
// the old plantsstory.com address is gone, so nothing is sent from a domain that is being given up. The same block is
// in every function that sends mail (tests/mail-sender.test.js keeps them alike).
const MAIL_FROM = Deno.env.get("MAIL_FROM") || "Aroid Origins <noreply@aroidorigins.com>";
async function sendMail(resendKey: string, mail: Record<string, unknown>): Promise<Response> {
  return await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ ...mail, from: MAIL_FROM }),
  });
}
// --- end mail sender

/**
 * post-check (owner 2026-11-27)
 *
 * Checks each new entry ONCE: the kind (原種 incl. sp. / Hybrid / Clone / 実生) and the spelling of the name.
 * The trigger on cultivars INSERT queues one row in post_checks and calls this function; a cron sweep every
 * 30 minutes calls it again only when a row still waits. An edit or a page view never queues anything.
 *
 * Order: the free checks (the site's naming rules, the registered list, GBIF species/match), then the AI once, with
 * what the free checks found. The AI runs only when the secret POSTCHECK_AI is "on" and the shared monthly AI budget
 * (AI_MONTHLY_BUDGET_YEN, same as the origin research and the translations) is not reached; otherwise the row is
 * stored with the free checks only. A row is never sent to the AI a second time.
 * Nothing in the entry is changed by the checks: the flags wait in the admin (投稿の点検) for the owner. (The one
 * write is the species database record below, 12-20.)
 * Called with x-cron-token = CRON_TOKEN (trigger and sweep), or by the owner from the admin (admin JWT).
 * Secrets: ANTHROPIC_API_KEY; optional POSTCHECK_MODEL (default claude-sonnet-5-6), POSTCHECK_BATCH (default 5).
 *
 * 12-20 (owner): 「作成時の区分で原種であれば原種として調べてほしい…新着が来たら必ず最速で通知」
 * - A new species entry that no research has touched is looked up in the free databases right here (GBIF accepted
 *   name → IPNI / WCVP; species-db.ts speciesCheckOnCreate). A match adds the database record, as research-origin
 *   does; sp. / aff. / cf., a misspelling or a doubtful name adds nothing. Never the AI, never the budget. The kind
 *   is never confirmed: needs_kind stays until the owner decides it in the admin.
 * - When the row is finished (checked, or failed for good), an entry someone other than the owner added is mailed to
 *   ALERT_EMAIL (one mail per run). The finishing update is the claim: it only succeeds for the run that holds the
 *   row ("checking" with this run's attempt number), so an entry is mailed at most once. RESEND_API_KEY as the digest.
 * - The same arrivals also go as one Web Push notification to the admin's devices (admin_push_subscriptions, owner
 *   12-20 「通知を作って。管理人専用です」), after the mail and independent of it. Secrets VAPID_PUBLIC_KEY,
 *   VAPID_PRIVATE_KEY, VAPID_SUBJECT; without them nothing is pushed. A push never holds up or breaks the check.
 */

const OWNER_ID = "629508da-9fdd-4d3a-9ec6-22fd3bdb7346";

const MODEL = Deno.env.get("POSTCHECK_MODEL") || "claude-sonnet-5-6";

// 12-09: browsers may call this only from the site itself (as research-origin). pg_cron sends no Origin header and
// is unaffected; the owner's admin page runs on aroidorigins.com.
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
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-token",
    "Vary": "Origin",
  };
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

async function gbif(name: string) {
  const ctl = new AbortController();
  const to = setTimeout(() => ctl.abort(), 6000);
  try {
    const r = await fetch("https://api.gbif.org/v1/species/match?kingdom=Plantae&name=" + encodeURIComponent(name), { signal: ctl.signal });
    return r.ok ? await r.json() : null;
  } catch {
    return null;   // GBIF down: the check goes on without it
  } finally {
    clearTimeout(to);
  }
}

async function callClaude(system: string, user: string) {
  const key = Deno.env.get("ANTHROPIC_API_KEY");
  if (!key) throw new Error("ANTHROPIC_API_KEY is not set");
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    // the model always thinks first, and that counts toward max_tokens (Sonnet 5.6)
    body: JSON.stringify({ model: MODEL, max_tokens: 5000, system, messages: [{ role: "user", content: user }] }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Claude ${res.status}: ${String(data?.error?.message || "").slice(0, 200)}`);
  // deno-lint-ignore no-explicit-any
  const text = (data.content || []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("");
  return { text, model: String(data.model || MODEL), inTok: data.usage?.input_tokens || 0, outTok: data.usage?.output_tokens || 0 };
}

const handle = async (req: Request): Promise<Response> => {
  if (req.method !== "POST") return json({ ok: false }, 405);
  const url = Deno.env.get("SUPABASE_URL") || "";
  const token = Deno.env.get("CRON_TOKEN") || "";
  const fromCron = token.length >= 32 && req.headers.get("x-cron-token") === token;
  if (!fromCron) {
    const auth = req.headers.get("Authorization") || "";
    const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY") || "", { global: { headers: { Authorization: auth } } });
    const { data } = await userClient.auth.getUser().catch(() => ({ data: { user: null } }));
    if (data?.user?.app_metadata?.role !== "admin") return json({ ok: false, error: "admin only" }, 403);
  }

  const db = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "");
  const batch = Math.max(1, Math.min(20, parseInt(Deno.env.get("POSTCHECK_BATCH") || "5", 10)));
  const { data: rows, error } = await db.rpc("claim_post_checks", { p_limit: batch });
  if (error) return json({ ok: false, error: error.message }, 500);
  if (!rows || !rows.length) return json({ ok: true, checked: 0 });

  const list = await db.from("cultivars").select("id, cultivar_name, genus, type, aliases, tags").limit(5000);
  const aiOn = (Deno.env.get("POSTCHECK_AI") || "") === "on";

  const done: unknown[] = [];
  // deno-lint-ignore no-explicit-any
  const arrivals: any[] = [];   // finished rows of entries other people added: mailed after the loop
  // deno-lint-ignore no-explicit-any
  const toResearch: any[] = [];   // finished rows, for the one automatic AI investigation (12-22)
  // deno-lint-ignore no-explicit-any
  const finish = async (pc: any, fields: Record<string, unknown>) => {
    // the claim: only the run that holds the row (still "checking", this run's attempt) finishes it
    const { data, error } = await db.from("post_checks").update(fields)
      .eq("id", pc.id).eq("status", "checking").eq("attempts", pc.attempts).select("id");
    return !error && Array.isArray(data) && data.length === 1;
  };
  // deno-lint-ignore no-explicit-any
  const byOthers = (r: any) => !!r && !!r.user_id && r.user_id !== OWNER_ID;
  for (const pc of rows) {
    let aiAsked = false;
    // deno-lint-ignore no-explicit-any
    let row: any = null;
    // deno-lint-ignore no-explicit-any
    let dbc: any = null;
    try {
      if (list.error) throw new Error(list.error.message);
      const { data: got, error: e1 } = await db.from("cultivars")
        .select("id, cultivar_name, genus, type, tags, aliases, origins, parent_a_text, parent_b_text, formula_status, user_id, is_private, ai_status, ai_research_data")
        .eq("id", pc.cultivar_id).maybeSingle();
      if (e1) throw new Error(e1.message);
      row = got;
      if (!row) {
        await db.from("post_checks").update({ status: "failed", error: "entry deleted", checked_at: new Date().toISOString() }).eq("id", pc.id);
        continue;
      }
      const others = list.data || [];
      const flags: unknown[] = freeChecks(row, others);
      const q = gbifQuery(row);
      const g = q ? await gbif(q) : null;
      const gf = q ? gbifFlag(q, g) : null;
      if (gf) flags.push(gf);
      // a new species name: the free databases, once (no AI; it never throws for a missing name)
      try {
        // at most 25 seconds (IPNI can be slow): the mail and the push must not wait on it. A late answer is still saved.
        dbc = await Promise.race([
          speciesCheckOnCreate(db, row),
          new Promise((r) => setTimeout(() => r(row.type === "species" ? { result: "error", reason: "timeout", checked_at: new Date().toISOString() } : null), 25000)),
        ]);
      } catch (e) {
        console.log("[post-check] species check failed:", String((e as Error)?.message || e));
      }
      // a retried row: the check ran on an earlier try and its answer is already on the entry
      if (!dbc && row.ai_research_data?.db_check) dbc = row.ai_research_data.db_check;

      let model: string | null = null;
      let note: string | null = null;
      if (aiOn) {
        const gate = await budgetGate(db);
        if (gate.ok) {
          aiAsked = true;
          try {
            const r = await callClaude(SYSTEM, userPrompt(row, {
              recordText: recordText(row), flags, similar: similarNames(row, others),
              gbif: q ? { name: q, matchType: g?.matchType, canonicalName: g?.canonicalName } : null,
            }));
            model = r.model;
            await db.from("ai_usage_log").insert({ provider: "anthropic", model: r.model, purpose: "post_check", cultivar_name: row.cultivar_name, input_tokens: r.inTok, output_tokens: r.outTok, web_search_calls: 0 });
            flags.push(...parseAiReply(r.text, row).flags);
          } catch (e) {
            // the AI is not asked again for this post: the free checks are kept, with a note
            note = "AI の点検はできませんでした（" + String((e as Error)?.message || e).slice(0, 120) + "）";
          }
        } else {
          note = gate.spent < 0 ? "AI の利用額を読めなかったため、AI の点検は飛ばしました" : "今月の AI の予算に達したため、AI の点検は飛ばしました";
        }
      }
      const shown = tidy(flags);
      const mine = await finish(pc, {
        status: "checked", flags: shown, marked: hasMarks(shown), ai_used: !!model, model, error: note,
        checked_at: new Date().toISOString(),
      });
      if (mine && byOthers(row)) arrivals.push({ row, dbc, flags: shown, failed: false });
      if (mine) toResearch.push({ row, dbc });
      done.push({ id: pc.id, ok: true, ai: !!model });
    } catch (e) {
      // before the AI was asked: try again on the next call (3 times at most). After: never again.
      const msg = String((e as Error)?.message || e).slice(0, 300);
      const again = !aiAsked && (pc.attempts || 0) < 3;
      const mine = await finish(pc, { status: again ? "queued" : "failed", error: msg, ...(again ? {} : { checked_at: new Date().toISOString() }) });
      // given up for good: the operator still hears of the entry (once, as above)
      if (mine && !again && row) toResearch.push({ row, dbc });
      if (mine && !again && byOthers(row)) arrivals.push({ row, dbc, flags: [], failed: true });
      done.push({ id: pc.id, ok: false });
    }
  }
  let mailed = 0;
  // deno-lint-ignore no-explicit-any
  let pushed: any = null;
  if (arrivals.length) {
    let named = arrivals;
    try {
      named = await withNames(db, arrivals);
    } catch (e) {
      console.log("[post-check] could not read the posters' names:", String((e as Error)?.message || e));
    }
    try {
      mailed = await mailArrivals(named);
    } catch (e) {
      console.log("[post-check] the arrival mail failed:", String((e as Error)?.message || e));
    }
    try {
      const note = arrivalPush(named);
      // at most 15 seconds in all (each push service has 8)
      if (note) {
        pushed = await Promise.race([
          pushToAdmins(db, note, vapidKeys()),
          new Promise((r) => setTimeout(() => r({ skipped: "time limit" }), 15000)),
        ]);
      }
    } catch (e) {
      console.log("[post-check] the arrival push failed:", String((e as Error)?.message || e));
    }
  }
  // started last and not waited for: each takes a minute or so, and nothing above may hang on it
  const work = Promise.all(toResearch.map((x) => researchOnce(url, x.row, x.dbc).catch((e) => console.log("[post-check] research:", String(e?.message || e)))));
  // deno-lint-ignore no-explicit-any
  const rt = (globalThis as any).EdgeRuntime;
  if (rt?.waitUntil) rt.waitUntil(work); else await work;
  return json({ ok: true, checked: done.filter((d: any) => d.ok).length, tried: done.length, ai: aiOn, mailed, pushed });
};

// The one automatic investigation of a new entry (autoResearch in _shared/post-check.mjs). research-origin claims the
// entry, keeps the limits and the budget, and marks an entry it could not do; the admin can run it by hand.
// deno-lint-ignore no-explicit-any
async function researchOnce(url: string, row: any, dbc: any): Promise<void> {
  const what = autoResearch(row, dbc);
  if (!what) return;
  const call = async (fn: string, body: unknown) => {
    const r = await fetch(url + "/functions/v1/" + fn, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "") },
      body: JSON.stringify(body),
    });
    const j = await r.json().catch(() => ({}));
    console.log("[post-check]", fn, row.id, r.status, JSON.stringify(j).slice(0, 160));
    return j;
  };
  let traits = what === "traits";
  if (what === "research") {
    const j = await call("research-origin", { cultivar_id: row.id, cultivar_name: row.cultivar_name, genus: row.genus, type: row.type, auto: true });
    // the databases were slow at the first look, and knew the species after all
    traits = row.type === "species" && j?.success === true && j.research_source === "ipni-powo";
  }
  // side by side, each with its own look at the budget; the name's meaning is kept as a draft for the owner (12-24)
  if (traits) await Promise.all([call("species-traits", { cultivar_id: row.id }), call("name-meaning", { cultivar_id: row.id })]
    .map((p) => p.catch((e) => console.log("[post-check] traits / meaning:", String(e?.message || e)))));
}

function vapidKeys() {
  return {
    publicKey: Deno.env.get("VAPID_PUBLIC_KEY") || "",
    privateKey: Deno.env.get("VAPID_PRIVATE_KEY") || "",
    subject: Deno.env.get("VAPID_SUBJECT") || "",
  };
}

// the posters' display names (profiles), added to each arrival as who
// deno-lint-ignore no-explicit-any
async function withNames(db: any, arrivals: any[]): Promise<any[]> {
  const ids = [...new Set(arrivals.map((a) => a.row.user_id))];
  const { data: people } = await db.from("profiles").select("id, display_name, username").in("id", ids);
  // deno-lint-ignore no-explicit-any
  const nameOf = (id: string) => { const p = (people || []).find((x: any) => x.id === id); return p ? (p.display_name || p.username || "") : ""; };
  return arrivals.map((a) => ({ ...a, who: nameOf(a.row.user_id) }));
}

// One mail to the operator for the entries other people added (never to anyone else). Returns how many it named.
// deno-lint-ignore no-explicit-any
async function mailArrivals(arrivals: any[]): Promise<number> {
  if (!arrivals.length) return 0;
  const resendKey = Deno.env.get("RESEND_API_KEY");
  if (!resendKey) return 0;
  const mail = arrivalMail(arrivals);
  if (!mail) return 0;
  const r = await sendMail(resendKey, {
    to: [Deno.env.get("ALERT_EMAIL") || "plantsstory2026@gmail.com"],
    subject: mail.subject,
    text: mail.text,
  });
  if (!r.ok) {
    console.log("[post-check] Resend refused the arrival mail:", r.status);
    return 0;
  }
  return arrivals.length;
}

serve(async (req: Request) => {
  const cors = corsFor(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const res = await handle(req);
  for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
  return res;
});
