/* עושים שכל · Good Sense – daily reminder service (Cloudflare Worker)
   What it stores per phone, and nothing else:
     - the push endpoint URL (an opaque address issued by Apple / Google / Mozilla)
     - the reminder time (HH:MM) and the IANA time zone
     - two dates: when a reminder was last sent, and "already trained today"
   It never receives a name, results, health data or the notification text:
   the push is EMPTY, and the phone writes the text itself from what is stored on the phone. */

const DEF_ORIGIN = 'https://elazarcules.github.io';
const DEF_SUBJECT = 'https://elazarcules.github.io/Games/mabat-pro/';
const allowOrigin = env => env.ALLOW_ORIGIN || DEF_ORIGIN;
const DEV_HOST = /^(127\.0\.0\.1|localhost)(:\d+)?$/;
const PUSH_HOST = /^(web\.push\.apple\.com|fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)$/;

const enc = s => new TextEncoder().encode(s);
const b64u = b => btoa(String.fromCharCode(...new Uint8Array(typeof b === 'string' ? enc(b) : b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');

function cors(env, req) {
  const o = req.headers.get('Origin') || '';
  const allow = o === allowOrigin(env) || (env.DEV === '1' && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o));
  return { 'Access-Control-Allow-Origin': allow ? o : allowOrigin(env), 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400', Vary: 'Origin' };
}
const json = (d, s, h) => new Response(JSON.stringify(d), { status: s || 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...h } });

function validEndpoint(e, env) {
  try {
    const u = new URL(e);
    if (env.DEV === '1' && u.protocol === 'http:' && DEV_HOST.test(u.host)) return true;
    return u.protocol === 'https:' && PUSH_HOST.test(u.hostname) && e.length < 1024;
  } catch { return false; }
}
const validTime = t => /^([01]\d|2[0-3]):[0-5]\d$/.test(t || '');
function validTz(tz) { try { new Intl.DateTimeFormat('en', { timeZone: tz }); return typeof tz === 'string' && tz.length < 64; } catch { return false; } }

/* local date + minutes-since-midnight in the phone's time zone */
function localNow(tz, now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(now).map(x => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, mins: (+p.hour) * 60 + (+p.minute) };
}
/* same rule as on the phone: after the chosen time, never after 22:00 unless the chosen time is late */
function dueWindow(t) {
  const [h, m] = t.split(':').map(Number), start = h * 60 + m;
  return [start, Math.max(Math.min(22 * 60, Math.max(21 * 60 + 30, start + 180)), start + 60)];
}

/* VAPID keys: from the secret + variable (setup.sh path), or – for a setup done in the browser – created once
   on the first visit to the service's address and kept in the KV store under "__vapid". */
async function getKeys(env, create) {
  if (env.VAPID_PRIVATE_JWK && env.VAPID_PUBLIC && !/^REPLACE/.test(env.VAPID_PUBLIC)) return { pub: env.VAPID_PUBLIC, jwk: JSON.parse(env.VAPID_PRIVATE_JWK) };
  const k = await env.SUBS.get('__vapid', 'json');
  if (k || !create) return k;
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const j = await crypto.subtle.exportKey('jwk', kp.privateKey);
  const v = { pub: b64u(await crypto.subtle.exportKey('raw', kp.publicKey)), jwk: { kty: j.kty, crv: j.crv, x: j.x, y: j.y, d: j.d } };
  await env.SUBS.put('__vapid', JSON.stringify(v));
  return v;
}
async function vapidHeader(endpoint, keys, env) {
  const aud = new URL(endpoint).origin;
  const head = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const body = b64u(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: env.VAPID_SUBJECT || DEF_SUBJECT }));
  const key = await crypto.subtle.importKey('jwk', keys.jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc(head + '.' + body)); // raw r||s, as JWT wants
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${keys.pub}`;
}
async function sendEmptyPush(endpoint, keys, env) {
  return fetch(endpoint, { method: 'POST', headers: { Authorization: await vapidHeader(endpoint, keys, env), TTL: '3600', Urgency: 'normal' }, body: new Uint8Array(0) });
}

async function tick(env, now = new Date()) {
  let cursor, sent = 0, gone = 0, failed = 0;
  const keys = await getKeys(env, false);   // never created here – only on a visit to the address
  if (!keys) return { sent, gone, failed, nokeys: true };
  do {
    const page = await env.SUBS.list({ cursor, limit: 1000 });
    for (const k of page.keys) {
      if (k.name.startsWith('__')) continue;
      const m = k.metadata || {};
      if (!validTime(m.t) || !validTz(m.tz)) continue;
      const { day, mins } = localNow(m.tz, now);
      if (m.sent === day || m.skip === day) continue;
      const [a, b] = dueWindow(m.t);
      if (mins < a || mins > b) continue;
      const v = await env.SUBS.get(k.name, 'json');
      if (!v || !v.e) continue;
      try {
        const r = await sendEmptyPush(v.e, keys, env);
        if (r.status === 404 || r.status === 410) { await env.SUBS.delete(k.name); gone++; continue; }
        if (r.ok) { await env.SUBS.put(k.name, JSON.stringify(v), { metadata: { ...m, sent: day } }); sent++; } else failed++;
      } catch { failed++; }
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return { sent, gone, failed };
}

export default {
  async fetch(req, env) {
    const h = cors(env, req);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    const { pathname } = new URL(req.url);
    if (req.method === 'GET' && pathname === '/') {
      /* the setup page: checks the storage binding, creates the keys on first visit, shows the line to send */
      const t = (x, st) => new Response(x, { status: st || 200, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
      if (!env.SUBS) return t('✗ חסר חיבור לאחסון: ב-Settings → Bindings צריך להוסיף KV namespace בשם SUBS ולפרוס מחדש.', 500);
      const keys = await getKeys(env, true);
      return t(`✓ שירות התזכורות של עושים שכל פועל.\n\nלהעתיק ולשלוח את השורה הזאת (אין בה סוד):\n\n${JSON.stringify({ url: new URL(req.url).origin, key: keys.pub })}\n`);
    }
    if (req.method !== 'POST') return json({ error: 'method' }, 405, h);
    if ((+req.headers.get('Content-Length') || 0) > 4096) return json({ error: 'size' }, 413, h);
    let d; try { d = await req.json(); } catch { return json({ error: 'json' }, 400, h); }

    if (pathname === '/sub') {
      const e = d && d.endpoint;
      if (!validEndpoint(e, env) || !validTime(d.t) || !validTz(d.tz)) return json({ error: 'invalid' }, 400, h);
      const id = hex(await crypto.subtle.digest('SHA-256', enc(e))).slice(0, 32);
      const old = await env.SUBS.getWithMetadata(id);
      const meta = { t: d.t, tz: d.tz, sent: (old.metadata && old.metadata.sent) || '', skip: (old.metadata && old.metadata.skip) || '' };
      await env.SUBS.put(id, JSON.stringify({ e }), { metadata: meta });
      return json({ id }, 200, h);
    }
    if (pathname === '/skip' || pathname === '/unsub') {
      const id = d && d.id;
      if (!/^[0-9a-f]{32}$/.test(id || '')) return json({ error: 'invalid' }, 400, h);
      if (pathname === '/unsub') { await env.SUBS.delete(id); return json({ ok: true }, 200, h); }
      const { value, metadata } = await env.SUBS.getWithMetadata(id);
      if (!value) return json({ error: 'unknown' }, 404, h);
      const m = metadata || {};
      await env.SUBS.put(id, value, { metadata: { ...m, skip: localNow(m.tz || 'UTC').day } });
      return json({ ok: true }, 200, h);
    }
    return json({ error: 'not found' }, 404, h);
  },
  async scheduled(ev, env, ctx) { ctx.waitUntil(tick(env)); },
};
