// Monthly AI budget (owner, 2026-10-08: 「月の上限を定める＋1クリックを安くする」).
// The period's spend is estimated from ai_usage_log at the published prices. Once the period (from the 12th,
// the day the Claude credit renews) reaches AI_MONTHLY_BUDGET_YEN, every AI run stops, the admin's
// included, until the next period. The Claude Console spend limit, set by the owner, is the second wall.

// USD per 1M tokens (OpenAI and Anthropic price pages, checked 2026-10-08; Claude 5.6 checked 2026-12-22)
const PRICES: Record<string, { in: number; out: number }> = {
  "gpt-5-nano": { in: 0.05, out: 0.40 },
  "gpt-5-mini": { in: 0.25, out: 2.00 },
  "gpt-6-luna": { in: 0.10, out: 0.50 },
  "claude-opus-5-6": { in: 4.00, out: 20.00 },
  "claude-sonnet-5-6": { in: 2.00, out: 10.00 },
  "claude-opus-5-5": { in: 4.00, out: 20.00 },
  "claude-sonnet-5-5": { in: 2.00, out: 10.00 },
  "claude-haiku-5-5": { in: 0.10, out: 0.50 },
};
const SEARCH_USD = 0.01;            // web search: $10 per 1,000 calls (OpenAI and Anthropic alike)
const FALLBACK = PRICES["gpt-5-mini"];

function priceOf(model: string) {
  const m = String(model || "");
  // the log carries dated names such as gpt-5-mini-2025-08-07
  const key = Object.keys(PRICES).sort((a, b) => b.length - a.length).find((k) => m.startsWith(k));
  return key ? PRICES[key] : FALLBACK;
}

export function usdOf(row: { model?: string; input_tokens?: number; output_tokens?: number; web_search_calls?: number }) {
  const p = priceOf(row.model || "");
  return (row.input_tokens || 0) / 1e6 * p.in + (row.output_tokens || 0) / 1e6 * p.out + (row.web_search_calls || 0) * SEARCH_USD;
}

export function yenPerUsd() {
  return parseFloat(Deno.env.get("AI_YEN_PER_USD") || "155");
}

// start of the current budget period, as an ISO string. The period follows the Claude credit, which is
// granted with the owner's Max plan on the 12th (AI_BUDGET_RESET_DAY, UTC); 1 means the calendar month.
function monthStartJst() {
  const day = Math.min(28, Math.max(1, parseInt(Deno.env.get("AI_BUDGET_RESET_DAY") || "12", 10)));
  const now = new Date();
  let y = now.getUTCFullYear(), m = now.getUTCMonth();
  if (now.getUTCDate() < day) { m -= 1; if (m < 0) { m = 11; y -= 1; } }
  return new Date(Date.UTC(y, m, day)).toISOString();
}

// deno-lint-ignore no-explicit-any
export async function monthSpendYen(db: any): Promise<number> {
  const { data, error } = await db.from("ai_usage_log")
    .select("model,input_tokens,output_tokens,web_search_calls")
    .gte("created_at", monthStartJst())
    .limit(20000);
  if (error) throw new Error(error.message);
  // deno-lint-ignore no-explicit-any
  const usd = (data || []).reduce((s: number, r: any) => s + usdOf(r), 0);
  return Math.round(usd * yenPerUsd());
}

// ok=false also when the spend cannot be read: money is not spent on a guess
// deno-lint-ignore no-explicit-any
export function budgetYen() {
  return parseInt(Deno.env.get("AI_MONTHLY_BUDGET_YEN") || "1200", 10);
}

// The daily admin mail warns once the period's spend passes this (owner 2026-11-27: cap 13,000 yen, warn above
// 10,000). Change it with the Secret AI_WARN_YEN; no code change needed.
export function warnYen() {
  return parseInt(Deno.env.get("AI_WARN_YEN") || "10000", 10);
}

// first day of the current period, for messages (e.g. "11月12日")
export function periodLabel() {
  const d = new Date(monthStartJst());
  return `${d.getUTCMonth() + 1}月${d.getUTCDate()}日`;
}

// deno-lint-ignore no-explicit-any
export async function budgetGate(db: any): Promise<{ ok: boolean; spent: number; budget: number }> {
  const budget = budgetYen();
  try {
    const spent = await monthSpendYen(db);
    return { ok: spent < budget, spent, budget };
  } catch (_e) {
    return { ok: false, spent: -1, budget };
  }
}

export function budgetRefusal(spent: number, budget: number) {
  return spent < 0
    ? "AI の利用額を確かめられなかったため、AI 調査を止めました。時間をおいてお試しください。"
    : `今月の AI 調査の予算（${budget.toLocaleString("ja-JP")} 円）に達しました。来月まで AI 調査は止まります（品種の登録や記録の追加はできます）。`;
}
