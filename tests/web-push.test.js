// Web Push for the admin's devices (12-20): the encryption (RFC 8291), the VAPID signature (RFC 8292) and the
// clean-up of gone subscriptions, in Node's Web Crypto (the same API as the edge runtime).
// Run: node --test tests/web-push.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const mod = import('../supabase/functions/_shared/web-push.mjs');
const subtle = globalThis.crypto.subtle;

// RFC 8291 section 5 (the example message)
const V = {
  plaintext: 'When I grow up, I want to be a watermelon',
  asPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  asPublic: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  uaPrivate: 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94',
  uaPublic: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
};

// the receiving side (what the browser does), to read a message back
async function decrypt(m, body, uaPrivate, uaPublic, auth) {
  const salt = body.slice(0, 16), idlen = body[20], asPublic = body.slice(21, 21 + idlen), cipher = body.slice(21 + idlen);
  const pub = m.b64urlToBytes(uaPublic);
  const jwk = { kty: 'EC', crv: 'P-256', x: m.bytesToB64url(pub.slice(1, 33)), y: m.bytesToB64url(pub.slice(33)), d: uaPrivate };
  const ua = await subtle.importKey('jwk', jwk, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
  const as = await subtle.importKey('raw', asPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await subtle.deriveBits({ name: 'ECDH', public: as }, ua, 256));
  const hk = async (s, ikm, info, n) => new Uint8Array(await subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: s, info },
    await subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), n * 8));
  const te = new TextEncoder();
  const ikm = await hk(m.b64urlToBytes(auth), ecdh, new Uint8Array([...te.encode('WebPush: info\0'), ...pub, ...asPublic]), 32);
  const cek = await hk(salt, ikm, te.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hk(salt, ikm, te.encode('Content-Encoding: nonce\0'), 12);
  const plain = new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: nonce }, await subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']), cipher));
  assert.equal(plain[plain.length - 1], 2, 'last-record delimiter');
  return new TextDecoder().decode(plain.slice(0, -1));
}

test('RFC 8291 example: the same keys and salt give a message the receiver reads back', async () => {
  const m = await mod;
  const body = await m.encryptPayload(V.uaPublic, V.auth, V.plaintext, { asPrivate: V.asPrivate, asPublic: V.asPublic, salt: V.salt });
  // header: salt, record size 4096, key id = the sender's public key
  assert.equal(m.bytesToB64url(body.slice(0, 16)), V.salt);
  assert.deepEqual([...body.slice(16, 21)], [0, 0, 16, 0, 65]);
  assert.equal(m.bytesToB64url(body.slice(21, 86)), V.asPublic);
  assert.equal(body.length, 86 + V.plaintext.length + 1 + 16);
  // byte for byte the RFC's encrypted message
  assert.equal(m.bytesToB64url(body), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
  assert.equal(await decrypt(m, body, V.uaPrivate, V.uaPublic, V.auth), V.plaintext);
});

test('a fresh message (random key and salt) reads back, Japanese included', async () => {
  const m = await mod;
  const text = JSON.stringify({ title: '新しい投稿', body: 'Anthurium sp.（原種・GBIF になし／確認待ち）・テスト さん', url: 'https://aroidorigins.com/admin.html?open=quick&entry=1' });
  const a = await m.encryptPayload(V.uaPublic, V.auth, text);
  const b = await m.encryptPayload(V.uaPublic, V.auth, text);
  assert.notDeepEqual(a.slice(0, 16), b.slice(0, 16), 'a new salt each time');
  assert.equal(await decrypt(m, a, V.uaPrivate, V.uaPublic, V.auth), text);
});

async function vapidPair(m) {
  const p = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const raw = new Uint8Array(await subtle.exportKey('raw', p.publicKey));
  const jwk = await subtle.exportKey('jwk', p.privateKey);
  return { publicKey: m.bytesToB64url(raw), privateKey: jwk.d, subject: 'mailto:owner@example.com', verifyKey: p.publicKey };
}

test('VAPID: a signed ES256 token for the push service, with the public key', async () => {
  const m = await mod;
  const v = await vapidPair(m);
  const h = await m.vapidAuth('https://web.push.apple.com/QGk0abc', v, Date.UTC(2026, 11, 20));
  const mt = h.match(/^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/);
  assert.ok(mt, h);
  assert.equal(mt[4], v.publicKey);
  const claims = JSON.parse(Buffer.from(mt[2], 'base64url').toString());
  assert.equal(claims.aud, 'https://web.push.apple.com');
  assert.equal(claims.sub, 'mailto:owner@example.com');
  assert.equal(claims.exp, Date.UTC(2026, 11, 20) / 1000 + 12 * 3600);
  const ok = await subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, v.verifyKey, Buffer.from(mt[3], 'base64url'), new TextEncoder().encode(mt[1] + '.' + mt[2]));
  assert.ok(ok, 'signature verifies');
});

function fakeDb(rows) {
  const deleted = [];
  return {
    deleted,
    from() {
      const q = {
        _uid: null,
        select() { return q; }, limit() { return q; }, eq(k, v) { q._uid = v; return q; },
        delete() { return { in: async (_k, ids) => { deleted.push(...ids); return { error: null }; } }; },
        then(res) { return Promise.resolve({ data: rows.filter((r) => !q._uid || r.user_id === q._uid), error: null }).then(res); },
      };
      return q;
    },
  };
}

test('pushToAdmins: sends to every device, deletes the ones that are gone, and never throws', async () => {
  const m = await mod;
  const v = await vapidPair(m);
  const rows = [
    { id: 1, user_id: 'u1', endpoint: 'https://web.push.apple.com/a', p256dh: V.uaPublic, auth: V.auth },
    { id: 2, user_id: 'u1', endpoint: 'https://fcm.googleapis.com/fcm/send/b', p256dh: V.uaPublic, auth: V.auth },
    { id: 3, user_id: 'u2', endpoint: 'https://updates.push.services.mozilla.com/c', p256dh: V.uaPublic, auth: V.auth },
  ];
  const seen = [];
  const fetchImpl = async (url, init) => {
    seen.push([url, init.headers['Content-Encoding'], init.headers.TTL]);
    if (url.endsWith('/b')) return { status: 410, body: null };
    if (url.endsWith('/c')) throw new Error('network');
    return { status: 201, body: null };
  };
  const db = fakeDb(rows);
  const r = await m.pushToAdmins(db, { title: 't', body: 'b' }, v, { fetchImpl });
  assert.deepEqual(r, { sent: 1, removed: 1, failed: 1 });
  assert.deepEqual(db.deleted, [2]);
  assert.ok(seen.every((s) => s[1] === 'aes128gcm' && s[2] === '86400'));
  // one person's devices only (the test button)
  const db2 = fakeDb(rows);
  const r2 = await m.pushToAdmins(db2, 'x', v, { fetchImpl, userId: 'u2' });
  assert.deepEqual(r2, { sent: 0, removed: 0, failed: 1 });
  // no keys yet: nothing is sent
  assert.equal((await m.pushToAdmins(db, 'x', { publicKey: '', privateKey: '', subject: '' })).skipped, 'no keys');
});
