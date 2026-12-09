import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createProbeWorker} from './dist/server/index.js';

const origin = 'https://probe.test';
const secret = 'a4'.repeat(32);
const ownerA = 'synthetic-person-a';
const ownerB = 'synthetic-person-b';

function setup() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync('drizzle/0000_identity_probe.sql', 'utf8'));
  const storage = {
    prepare(sql) {
      return {bind(...args) {
        const statement = sqlite.prepare(sql);
        return {
          run: async () => ({meta: statement.run(...args)}),
          first: async () => statement.get(...args)
        };
      }};
    },
    batch: async statements => Promise.all(statements.map(s => s.run()))
  };
  const env = {DB: storage, IDENTITY_PROBE_KEY: secret};
  let now = 123456;
  let outbound = 0;
  const createWorker = () => createProbeWorker({fetch: () => new Response(null, {status: 404})}, {
    origin, clock: () => now,
    transport: async (target, options) => {
      assert.equal(target, 'https://synthetic.supabase.co/auth/v1/.well-known/jwks.json');
      assert.equal(options.method, 'GET');
      assert.equal(options.redirect, 'manual');
      assert.equal(options.headers, undefined);
      outbound += 1;
      return Response.json({keys: [{kty: 'EC', alg: 'ES256'}]});
    }
  });
  const call = (path, owner, {method = 'GET', sourceOrigin, target = origin, body, runtime = env} = {}) => {
    const headers = {};
    if (owner !== null) headers['oai-authenticated-user-id'] = owner;
    if (sourceOrigin) headers.origin = sourceOrigin;
    return createWorker().fetch(new Request(target + path, {headers, method, body}), runtime);
  };
  const mcp = async (owner, args, settings = {}) => {
    const response = await call('/mcp', owner, {method: 'POST', ...settings,
      body: JSON.stringify({jsonrpc:'2.0', id:1, method:'tools/call',
        params:{name:'run_identity_probe', arguments:args}})});
    return (await response.json()).result;
  };
  const start = owner => call('/identity-probe/start', owner, {method:'POST', sourceOrigin:origin});
  return {call, mcp, start, advance: seconds => now += seconds, outbound: () => outbound, sqlite};
}

test('probe requires site identity, exact origin, and runtime bindings', async () => {
  const s = setup();
  assert.equal((await s.call('/identity-probe', null)).status, 401);
  assert.equal((await s.mcp('two, identities')).structuredContent.status, 'site_identity_required');
  assert.equal((await s.call('/identity-probe', ownerA, {target:'https://other.test'})).status, 404);
  assert.equal((await s.call('/identity-probe', ownerA, {runtime:{}})).status, 503);
  assert.equal((await s.mcp(ownerA, {identity:ownerB})).structuredContent.status, 'invalid_arguments');
  assert.equal((await s.call('/identity-probe/start', ownerA, {method:'POST',sourceOrigin:'https://other.test'})).status, 403);
  assert.equal(s.outbound(), 0);
});

test('callback refuses modified, expired, foreign and repeated state', async () => {
  const s = setup();
  const form = await s.call('/identity-probe', ownerA);
  assert.equal(form.headers.get('referrer-policy'), 'same-origin');
  assert.equal((await s.call('/identity-probe/start', ownerA, {method:'POST', sourceOrigin:'null'})).status, 403);
  const started = await s.start(ownerA);
  assert.equal(started.headers.get('referrer-policy'), 'no-referrer');
  const callback = started.headers.get('location');
  assert.equal(started.status, 303);
  const modified = callback.replace(/.$/, last => last === 'a' ? 'b' : 'a');
  assert.equal((await s.call(modified, ownerA)).status, 400);
  assert.equal((await s.call(callback, ownerB)).status, 400);
  const accepted = await s.call(callback, ownerA);
  assert.equal(accepted.status, 303);
  assert.equal((await s.call(accepted.headers.get('location'), ownerA)).status, 200);
  assert.equal((await s.call(callback, ownerA)).status, 400);
  const expired = (await s.start(ownerA)).headers.get('location');
  s.advance(301);
  assert.equal((await s.call(expired, ownerA)).status, 400);
});

test('browser and MCP compare principal without disclosing identity or crypto material', async () => {
  const s = setup();
  const pending = await s.mcp(ownerA);
  assert.equal(pending.structuredContent.browserIdentity, 'pending');
  await s.call((await s.start(ownerA)).headers.get('location'), ownerA);
  const same = await s.mcp(ownerA);
  assert.equal(same.structuredContent.browserIdentity, 'matched');
  assert.equal((await s.mcp(ownerB)).structuredContent.browserIdentity, 'different');
  const output = JSON.stringify(same);
  for (const privateValue of [ownerA, ownerB, secret, 'ciphertext', 'synthetic-token:']) {
    assert.ok(!output.includes(privateValue));
  }
});

test('D1 adapter reopens stored encrypted fixture and reports callback and JWKS checks', async () => {
  const s = setup();
  const first = (await s.mcp(ownerA)).structuredContent;
  assert.deepEqual(first.d1, {persistedBeforeCall:false, syntheticRoundTrip:true, modifiedCiphertextRejected:true});
  assert.deepEqual(first.publicJwksHttps, {status:'validated', httpStatus:200});
  assert.deepEqual(Object.values(first.callback), [true, true, true, true, true]);
  assert.equal(s.sqlite.prepare('SELECT count(*) AS rows FROM identity_probe_cipher').get().rows, 1);
  assert.equal((await s.mcp(ownerA)).structuredContent.d1.persistedBeforeCall, true);
});
