const probeOrigin = 'https://probe.test';
const probePath = '/identity-probe';
const jwksUrl = 'https://synthetic.supabase.co/auth/v1/.well-known/jwks.json';
const probeHeaders = {
  'cache-control': 'no-store',
  'referrer-policy': 'no-referrer',
  'content-security-policy': "default-src 'none'; form-action 'self'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff'
};
const probeTool = {
  name: 'run_identity_probe',
  description: 'Run owner-only identity diagnostics with isolated synthetic values. Returns check results only.',
  inputSchema: {type: 'object', properties: {}, additionalProperties: false},
  annotations: {readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false}
};
const utf8 = new TextEncoder();
const marker = 'aes-round-trip-v1';
const fixture = 'synthetic-token:identity-probe:v1';
const hex = bytes => Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2, '0')).join('');
const bytes = value => Uint8Array.from(value.match(/../g), part => Number.parseInt(part, 16));
const random = length => hex(crypto.getRandomValues(new Uint8Array(length)));
const digest = async value => hex(await crypto.subtle.digest('SHA-256', utf8.encode(value)));
const post = (db, sql, ...args) => db.prepare(sql).bind(...args);

async function keyFor(secret, domain, algorithm, usage) {
  const material = await crypto.subtle.importKey('raw', bytes(secret), 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({
    name: 'HKDF', hash: 'SHA-256', salt: utf8.encode('LaLePro Identity Probe v1'), info: utf8.encode(domain)
  }, material, algorithm, false, usage);
}

async function probeIdentity(request, secret) {
  const value = request.headers.get('oai-authenticated-user-id');
  if (!value || value.length > 256 || /[,\s]/.test(value)) return null;
  const key = await keyFor(secret, 'site-principal', {name: 'HMAC', hash: 'SHA-256'}, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, utf8.encode(value)));
}

export async function newProbeState(db, owner, now) {
  const state = random(32);
  await post(db, 'INSERT INTO identity_probe_state VALUES (?, ?, ?, NULL)', await digest(state), owner, now + 300).run();
  return state;
}

export async function consumeProbeState(db, state, owner, now) {
  if (!state || !/^[a-f0-9]{64}$/.test(state)) return false;
  const result = await post(db, 'UPDATE identity_probe_state SET used_at = ? WHERE state_hash = ? AND owner_tag = ? AND expires_at > ? AND used_at IS NULL',
    now, await digest(state), owner, now).run();
  return result.meta.changes === 1;
}

async function cleanProbe(db, now) {
  await db.batch([
    post(db, 'DELETE FROM identity_probe_state WHERE expires_at <= ?', now),
    post(db, 'DELETE FROM identity_probe_browser WHERE expires_at <= ?', now)
  ]);
}

async function cipherProbe(db, secret) {
  const key = await keyFor(secret, 'synthetic-token', {name: 'AES-GCM', length: 256}, ['encrypt', 'decrypt']);
  let row = await post(db, 'SELECT iv, ciphertext FROM identity_probe_cipher WHERE marker = ?', marker).first();
  const persistedBeforeCall = !!row;
  const options = iv => ({name: 'AES-GCM', iv, additionalData: utf8.encode(marker), tagLength: 128});
  if (!row) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const cipher = await crypto.subtle.encrypt(options(iv), key, utf8.encode(fixture));
    await post(db, 'INSERT OR IGNORE INTO identity_probe_cipher VALUES (?, ?, ?)', marker, hex(iv), hex(cipher)).run();
    row = await post(db, 'SELECT iv, ciphertext FROM identity_probe_cipher WHERE marker = ?', marker).first();
  }
  const cipher = bytes(row.ciphertext);
  const clear = await crypto.subtle.decrypt(options(bytes(row.iv)), key, cipher);
  cipher[0] ^= 1;
  let modifiedCiphertextRejected = false;
  try { await crypto.subtle.decrypt(options(bytes(row.iv)), key, cipher); }
  catch { modifiedCiphertextRejected = true; }
  return {persistedBeforeCall, syntheticRoundTrip: new TextDecoder().decode(clear) === fixture, modifiedCiphertextRejected};
}

async function checkJwks(transport) {
  const deadline = new AbortController();
  const timer = setTimeout(() => deadline.abort(), 7000);
  try {
    let response;
    try {
      response = await transport(jwksUrl, {method: 'GET', redirect: 'manual', signal: deadline.signal});
    } catch { return {status: deadline.signal.aborted ? 'timeout' : 'network_error'}; }
    if (!response.ok) return {status: 'http_error', httpStatus: response.status};
    try {
      const {keys} = await response.json();
      const recognized = Array.isArray(keys) && keys.some(key => key.kty === 'EC' && key.alg === 'ES256');
      return {status: recognized ? 'validated' : 'unexpected_jwks', httpStatus: response.status};
    } catch { return {status: 'invalid_json', httpStatus: response.status}; }
  } finally { clearTimeout(timer); }
}

async function runProbe(env, owner, now, transport) {
  const db = env.DB;
  await cleanProbe(db, now);
  const syntheticOwner = random(32);
  const state = await newProbeState(db, syntheticOwner, now);
  const wrongIdentityRejected = !await consumeProbeState(db, state, random(32), now);
  const changedState = (state[0] === 'a' ? 'b' : 'a') + state.slice(1);
  const changedStateRejected = !await consumeProbeState(db, changedState, syntheticOwner, now);
  const results = await Promise.all([
    consumeProbeState(db, state, syntheticOwner, now),
    consumeProbeState(db, state, syntheticOwner, now)
  ]);
  const replayRejected = results.filter(Boolean).length === 1 &&
    !await consumeProbeState(db, state, syntheticOwner, now);
  const expired = await newProbeState(db, syntheticOwner, now - 301);
  const expiredStateRejected = !await consumeProbeState(db, expired, syntheticOwner, now);
  const browser = await post(db, 'SELECT 1 AS matched FROM identity_probe_browser WHERE owner_tag = ? AND expires_at > ?', owner, now).first();
  const browserRecorded = await post(db, 'SELECT 1 AS present FROM identity_probe_browser WHERE expires_at > ? LIMIT 1', now).first();
  return {
    workerIdentityPresent: true,
    browserIdentity: browser ? 'matched' : browserRecorded ? 'different' : 'pending',
    serverSecretPresent: true,
    d1: await cipherProbe(db, env.IDENTITY_PROBE_KEY),
    publicJwksHttps: await checkJwks(transport),
    callback: {validAccepted: results.some(Boolean), replayRejected, changedStateRejected, wrongIdentityRejected, expiredStateRejected}
  };
}

function browserPage(status, message, action = '') {
  return new Response(`<!doctype html><html lang="ru"><meta charset="utf-8"><title>LaLePro Identity Probe</title><h1>LaLePro Identity Probe</h1><p>${message}</p>${action}</html>`,
    {status, headers: {
      ...probeHeaders,
      // Preserve the browser's Origin on the same-origin form POST.
      'referrer-policy': action ? 'same-origin' : probeHeaders['referrer-policy'],
      'content-type': 'text/html; charset=utf-8'
    }});
}

function probeReply(id, result) {
  return Response.json({jsonrpc:'2.0', id, result}, {headers: probeHeaders});
}

export function createProbeWorker(base, {origin = probeOrigin, transport = (...args) => globalThis.fetch(...args), clock = () => Math.floor(Date.now() / 1000)} = {}) {
  return {async fetch(request, env = {}) {
    const url = new URL(request.url);
    const mcp = url.pathname === '/mcp' && request.method === 'POST';
    const browser = [probePath, probePath + '/start', probePath + '/callback', probePath + '/done'].includes(url.pathname);
    if (!mcp && !browser) return base.fetch(request, env);
    let message;
    if (mcp) {
      try { message = await request.clone().json(); } catch { return base.fetch(request, env); }
      if (!message || message.jsonrpc !== '2.0' || !Object.hasOwn(message, 'id')) return base.fetch(request, env);
      if (message.method === 'tools/list') {
        const response = await base.fetch(request, env);
        const envelope = await response.json();
        if (!Array.isArray(envelope.result?.tools)) return Response.json(envelope, {headers: probeHeaders});
        return probeReply(message.id, {...envelope.result, tools: [...envelope.result.tools, probeTool]});
      }
      if (message.method !== 'tools/call' || message.params?.name !== probeTool.name) return base.fetch(request, env);
    }

    const replyProbe = (data, error = false) => probeReply(message.id,
      {isError: error, content: [{type: 'text', text: JSON.stringify(data)}], structuredContent: data});
    const failProbe = (status, code) => mcp ? replyProbe({status: code}, true) : browserPage(status, code);
    if (url.origin !== origin) return failProbe(404, 'unexpected_origin');
    if (!env.DB || !/^[a-f0-9]{64}$/.test(env.IDENTITY_PROBE_KEY ?? '')) return failProbe(503, 'probe_not_configured');
    try {
      const owner = await probeIdentity(request, env.IDENTITY_PROBE_KEY);
      if (!owner) return failProbe(401, 'site_identity_required');
      const now = clock();
      if (mcp) {
        const args = message.params.arguments;
        if (args !== undefined && (!args || typeof args !== 'object' || Array.isArray(args) || Object.keys(args).length)) {
          return failProbe(400, 'invalid_arguments');
        }
        return replyProbe(await runProbe(env, owner, now, transport));
      }
      if (url.pathname === probePath && request.method === 'GET') {
        return browserPage(200, 'Вход подтверждён. Запустите проверку, чтобы сопоставить браузер и MCP.',
          '<form method="post" action="/identity-probe/start"><button>Запустить проверку</button></form>');
      }
      if (url.pathname === probePath + '/done' && request.method === 'GET') {
        const recorded = await post(env.DB, 'SELECT 1 AS matched FROM identity_probe_browser WHERE owner_tag = ? AND expires_at > ?', owner, now).first();
        return recorded ? browserPage(200, 'Callback принят. Теперь вызовите run_identity_probe в ChatGPT.') : failProbe(404, 'callback_not_recorded');
      }
      if (url.pathname === probePath + '/start' && request.method === 'POST') {
        if (request.headers.get('origin') !== origin) return failProbe(403, 'unexpected_request_origin');
        await cleanProbe(env.DB, now);
        const state = await newProbeState(env.DB, owner, now);
        return new Response(null, {status: 303, headers: {...probeHeaders, location: probePath + '/callback?state=' + state}});
      }
      if (url.pathname === probePath + '/callback' && request.method === 'GET') {
        const state = url.searchParams.get('state');
        if (!await consumeProbeState(env.DB, state, owner, now)) return failProbe(400, 'callback_rejected');
        await post(env.DB, 'INSERT INTO identity_probe_browser VALUES (?, ?) ON CONFLICT(owner_tag) DO UPDATE SET expires_at = excluded.expires_at',
          owner, now + 900).run();
        return new Response(null, {status: 303, headers: {...probeHeaders, location: probePath + '/done'}});
      }
      return failProbe(405, 'method_not_allowed');
    } catch { return failProbe(503, 'probe_failed'); }
  }};
}
