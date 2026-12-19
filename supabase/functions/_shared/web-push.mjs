// Web Push for the admin's devices (owner 12-20 「通知を作って。管理人専用です」).
// Plain Web Crypto, no library: the message is encrypted as RFC 8291 (aes128gcm, RFC 8188) and signed with VAPID
// (RFC 8292, ES256). Works the same in the Supabase edge runtime (Deno) and in Node (tests/web-push.test.js).
// Keys (Supabase Secrets): VAPID_PUBLIC_KEY = the uncompressed P-256 point, VAPID_PRIVATE_KEY = the 32-byte private
// scalar, both base64url (the usual web-push format); VAPID_SUBJECT = mailto:… . The private key never leaves here.

const enc = new TextEncoder();

export function b64urlToBytes(s) {
  const b64 = String(s || '').replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
export function bytesToB64url(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let bin = '';
  for (let i = 0; i < b.length; i++) bin += String.fromCharCode(b[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function concat(...parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

// a P-256 key from the base64url public point (and the private scalar, for a private key)
function jwkOf(publicB64, privateB64) {
  const pub = b64urlToBytes(publicB64);
  if (pub.length !== 65 || pub[0] !== 4) throw new Error('bad P-256 public key');
  const jwk = { kty: 'EC', crv: 'P-256', x: bytesToB64url(pub.slice(1, 33)), y: bytesToB64url(pub.slice(33, 65)), ext: true };
  if (privateB64) jwk.d = privateB64;
  return jwk;
}

async function hkdf(salt, ikm, info, bytes) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, bytes * 8));
}

// RFC 8291: the body for one subscription. opts.asPrivate / opts.asPublic / opts.salt only for the RFC's test vector.
export async function encryptPayload(p256dh, authSecret, payload, opts = {}) {
  const uaPublic = b64urlToBytes(p256dh);
  const auth = b64urlToBytes(authSecret);
  if (uaPublic.length !== 65 || auth.length < 16) throw new Error('bad subscription keys');
  let asPriv, asPublic;
  if (opts.asPrivate && opts.asPublic) {
    asPriv = await crypto.subtle.importKey('jwk', jwkOf(opts.asPublic, opts.asPrivate), { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
    asPublic = b64urlToBytes(opts.asPublic);
  } else {
    const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    asPriv = pair.privateKey;
    asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  }
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, asPriv, 256));
  const ikm = await hkdf(auth, ecdh, concat(enc.encode('WebPush: info\0'), uaPublic, asPublic), 32);
  const salt = opts.salt ? b64urlToBytes(opts.salt) : crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const plain = concat(typeof payload === 'string' ? enc.encode(payload) : payload, new Uint8Array([2]));   // last record
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, plain));
  const rs = new Uint8Array([0, 0, 0x10, 0]);   // record size 4096
  return concat(salt, rs, new Uint8Array([asPublic.length]), asPublic, cipher);
}

// RFC 8292: the Authorization header for one push service (aud = its origin), valid 12 hours
export async function vapidAuth(endpoint, vapid, now = Date.now()) {
  const aud = new URL(endpoint).origin;
  const head = bytesToB64url(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const body = bytesToB64url(enc.encode(JSON.stringify({ aud, exp: Math.floor(now / 1000) + 12 * 3600, sub: vapid.subject })));
  const key = await crypto.subtle.importKey('jwk', jwkOf(vapid.publicKey, vapid.privateKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(head + '.' + body)));
  return `vapid t=${head}.${body}.${bytesToB64url(sig)}, k=${vapid.publicKey}`;
}

// one push; resolves { status } (0 when it could not be sent). Never throws.
export async function sendWebPush(sub, payload, vapid, { timeoutMs = 8000, ttl = 86400, fetchImpl } = {}) {
  const ctl = new AbortController();
  const to = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const u = new URL(sub.endpoint);
    if (u.protocol !== 'https:') return { status: 0, error: 'not https' };
    const body = await encryptPayload(sub.p256dh, sub.auth, typeof payload === 'string' ? payload : JSON.stringify(payload));
    const r = await (fetchImpl || fetch)(sub.endpoint, {
      method: 'POST',
      headers: {
        Authorization: await vapidAuth(sub.endpoint, vapid),
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: String(ttl),
        Urgency: 'high',
      },
      body,
      signal: ctl.signal,
    });
    try { await r.body?.cancel(); } catch { /* nothing to read */ }
    return { status: r.status };
  } catch (e) {
    return { status: 0, error: String((e && e.message) || e).slice(0, 160) };
  } finally {
    clearTimeout(to);
  }
}

// every admin device (admin_push_subscriptions, read with the service role). A subscription the push service says is
// gone (404 / 410) is deleted. Returns { sent, removed, failed, skipped? }. Never throws.
export async function pushToAdmins(db, payload, vapid, opts = {}) {
  const res = { sent: 0, removed: 0, failed: 0 };
  if (!vapid || !vapid.publicKey || !vapid.privateKey || !vapid.subject) return { ...res, skipped: 'no keys' };
  try {
    let q = db.from('admin_push_subscriptions').select('id, endpoint, p256dh, auth, user_id').limit(20);
    if (opts.userId) q = q.eq('user_id', opts.userId);
    const { data, error } = await q;
    if (error) return { ...res, skipped: 'table: ' + String(error.message || '').slice(0, 80) };
    const subs = data || [];
    const results = await Promise.all(subs.map((s) => sendWebPush(s, payload, vapid, opts)));
    const gone = [];
    results.forEach((r, i) => {
      if (r.status >= 200 && r.status < 300) res.sent++;
      else if (r.status === 404 || r.status === 410) gone.push(subs[i].id);
      else res.failed++;
    });
    if (gone.length) {
      const { error: de } = await db.from('admin_push_subscriptions').delete().in('id', gone);
      if (!de) res.removed = gone.length;
    }
    return res;
  } catch (e) {
    return { ...res, skipped: String((e && e.message) || e).slice(0, 120) };
  }
}
