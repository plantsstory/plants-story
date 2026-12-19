import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { pushToAdmins } from "../_shared/web-push.mjs";

/**
 * admin-push (owner 2026-12-20 「通知を作って。管理人専用です」)
 *
 * The admin page's small helper for Web Push on the admin's own devices (js/admin-push.js):
 *   { action: "key" }  → the VAPID public key the browser subscribes with (public by nature)
 *   { action: "test" } → one test notification to the caller's own subscribed devices
 * Admins only (app_metadata.role = admin, the same check as post-check and is_admin()). The subscriptions themselves
 * are written by the admin page into admin_push_subscriptions (RLS: an admin's own rows only). The real notifications
 * are sent by post-check when someone else adds a name.
 * Secrets: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (set with the key script; never in the repository).
 */

const ADMIN_URL = "https://aroidorigins.com/admin.html";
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
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

serve(async (req: Request) => {
  const cors = corsFor(req);
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ ok: false }, 405);

  const url = Deno.env.get("SUPABASE_URL") || "";
  const auth = req.headers.get("Authorization") || "";
  const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY") || "", { global: { headers: { Authorization: auth } } });
  const { data } = await userClient.auth.getUser().catch(() => ({ data: { user: null } }));
  const user = data?.user;
  if (!user || user.app_metadata?.role !== "admin") return json({ ok: false, error: "admin only" }, 403);

  let action = "";
  try { action = String((await req.json()).action || ""); } catch { /* empty body */ }
  const vapid = {
    publicKey: Deno.env.get("VAPID_PUBLIC_KEY") || "",
    privateKey: Deno.env.get("VAPID_PRIVATE_KEY") || "",
    subject: Deno.env.get("VAPID_SUBJECT") || "",
  };

  if (action === "key") return json({ ok: true, public_key: vapid.publicKey });

  if (action === "test") {
    if (!vapid.publicKey || !vapid.privateKey || !vapid.subject) return json({ ok: false, error: "no keys" });
    const db = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "");
    const r = await pushToAdmins(db, {
      title: "テスト通知",
      body: "Aroid Origins の通知はこの端末に届きます。押すと「写真と名前だけの投稿」を開きます。",
      url: ADMIN_URL + "?open=quick",
      tag: "test",
    }, vapid, { userId: user.id });
    return json({ ok: true, ...r });
  }
  return json({ ok: false, error: "unknown action" }, 400);
});
