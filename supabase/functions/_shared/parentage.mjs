// Splits an AI answer "Parent A × Parent B" into its two parents (12-22).
// The cross sign is × or a free-standing letter x with a space on each side. A letter x inside a name is not a sign:
// the old split /\s*[×x]\s*/i cut "Anthurium luxurians × Anthurium magnificum" into "Anthurium lu" and "urians".
// Returns null when the text does not name exactly two parents (one name, three or more parts, "unknown", empty).
// deno-lint-ignore-file
export function splitParentage(text) {
  const t = String(text == null ? "" : text).trim();
  if (!t) return null;
  const parts = t.split(/\s*\u00d7\s*|\s+[xX]\s+/).map((p) => p.trim().replace(/^[(\[]+|[)\]]+$/g, "").trim());
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const nullish = /^(unknown|不明|\?|null|n\/a|none|-)$/i;
  if (nullish.test(parts[0]) && nullish.test(parts[1])) return null;
  return { parentA: nullish.test(parts[0]) ? "" : parts[0], parentB: nullish.test(parts[1]) ? "" : parts[1] };
}
