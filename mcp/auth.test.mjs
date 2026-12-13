// Приёмочные тесты t7 (mcp/T3): проверка OAuth-токена Supabase. Сеть не нужна, все данные синтетические.
import test from "node:test";
import assert from "node:assert/strict";

const ISS = "https://issuer.test/auth/v1";
const JWKS_URL = "https://issuer.test/auth/v1/.well-known/jwks.json";
const T = 1797159600; // 2026-12-13 12:00:00 Europe/Madrid
const SUB = "22222222-2222-4222-8222-222222222222";
const SID = "33333333-3333-4333-8333-333333333333";
const CLIENT = "11111111-1111-4111-8111-111111111111";
const OK = { sub: SUB, clientId: CLIENT };

const ecPair = () => crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const publicJwk = async (pair, kid, alg) => ({ ...(await crypto.subtle.exportKey("jwk", pair.publicKey)), kid, alg, use: "sig" });

const A = await ecPair(); // ключ из JWKS
const B = await ecPair(); // новый ключ после смены
const X = await ecPair(); // ключ, которого в JWKS нет
const R = await crypto.subtle.generateKey(
  { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
  true,
  ["sign", "verify"],
);
const jwkA = await publicJwk(A, "kA", "ES256");
const jwkB = await publicJwk(B, "kB", "ES256");
const jwkR = await publicJwk(R, "kR", "RS256");

const b64 = x => Buffer.from(x).toString("base64url");
const segment = x => b64(Buffer.isBuffer(x) ? x : JSON.stringify(x));
const claims = (change = {}) => ({
  iss: ISS,
  aud: "authenticated",
  role: "authenticated",
  is_anonymous: false,
  sub: SUB,
  session_id: SID,
  client_id: CLIENT,
  iat: T - 60,
  exp: T + 3600,
  ...change,
});
const HEAD = { alg: "ES256", typ: "JWT", kid: "kA" };

async function jwt({ header = HEAD, payload = claims(), key = A.privateKey } = {}) {
  const input = segment(header) + "." + segment(payload);
  const name = key.algorithm.name;
  const algorithm = name === "ECDSA" ? { name, hash: "SHA-256" } : name;
  return input + "." + b64(await crypto.subtle.sign(algorithm, key, Buffer.from(input)));
}
const bearer = async options => "Bearer " + (await jwt(options));

// Подделка JWKS: считает вызовы и запоминает URL; набор ключей можно сменить.
function fakeFetch(keys = [jwkA]) {
  const fetch = async url => {
    fetch.calls.push(String(url));
    return Response.json({ keys: fetch.keys });
  };
  fetch.calls = [];
  fetch.keys = keys;
  return fetch;
}

async function make({ fetch = fakeFetch(), now = () => T, ...rest } = {}) {
  const { createVerifier } = await import("./auth.mjs");
  return createVerifier({ issuer: ISS, fetch, now, ...rest });
}

function call(verifier, header) {
  const result = verifier.verify(header);
  assert.ok(result instanceof Promise, "verify возвращает Promise");
  return result;
}

// Каждый случай — на новом verifier с исправным JWKS.
async function allNull(headers) {
  for (const [label, header] of Object.entries(headers)) {
    assert.equal(await call(await make(), header), null, label);
  }
}

const claimsNull = async changes => {
  const headers = {};
  for (const [label, change] of Object.entries(changes)) headers[label] = await bearer({ payload: claims(change) });
  await allNull(headers);
};

const cases = {
  "AC-1 верный токен ES256": async () => {
    const fetch = fakeFetch();
    assert.deepEqual(await call(await make({ fetch }), await bearer()), OK);
    assert.deepEqual(fetch.calls, [JWKS_URL]);
  },

  "AC-2 верный токен RS256": async () => {
    const header = await bearer({ header: { alg: "RS256", typ: "JWT", kid: "kR" }, key: R.privateKey });
    assert.deepEqual(await call(await make({ fetch: fakeFetch([jwkR]) }), header), OK);
  },

  "AC-3 заголовка нет": async () => {
    await allNull({ undefined: undefined, null: null, empty: "" });
  },

  "AC-4 схема не Bearer или не три сегмента": async () => {
    const token = await jwt();
    await allNull({
      basic: "Basic " + token,
      "без токена": "Bearer",
      "два сегмента": "Bearer " + token.split(".").slice(0, 2).join("."),
      "нижний регистр": "bearer " + token,
    });
  },

  "AC-5 чужая подпись": async () => {
    const [head, , signature] = (await jwt()).split(".");
    await allNull({
      "другой ключ": await bearer({ key: X.privateKey }),
      "подменён payload": "Bearer " + [head, segment(claims({ sub: "44444444-4444-4444-8444-444444444444" })), signature].join("."),
    });
  },

  "AC-6 alg none": async () => {
    const input = segment({ alg: "none", kid: "kA" }) + "." + segment(claims());
    await allNull({ "непустая подпись": "Bearer " + input + ".AA", "пустая подпись": "Bearer " + input + "." });
  },

  "AC-7 HS256 с публичным ключом как секретом": async () => {
    const secret = await crypto.subtle.importKey("raw", Buffer.from(jwkA.x), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    await allNull({ HS256: await bearer({ header: { alg: "HS256", kid: "kA" }, key: secret }) });
  },

  "AC-8 подмена алгоритма: RS256 с EC-ключом": async () => {
    await allNull({ "RS256/kA": await bearer({ header: { alg: "RS256", typ: "JWT", kid: "kA" } }) });
  },

  "AC-9 чужой iss": async () => {
    await claimsNull({
      "другой издатель": { iss: "https://other.test/auth/v1" },
      "лишний слеш": { iss: ISS + "/" },
      "без iss": { iss: undefined },
    });
  },

  "AC-10 aud не равен строке authenticated": async () => {
    await claimsNull({
      other: { aud: "other" },
      "массив из одного": { aud: ["authenticated"] },
      "массив из двух": { aud: ["authenticated", "other"] },
      "без aud": { aud: undefined },
    });
  },

  "AC-11 нет непустого строкового client_id": async () => {
    await claimsNull({ нет: { client_id: undefined }, пустой: { client_id: "" }, число: { client_id: 123 } });
  },

  "AC-12 role не authenticated": async () => {
    await claimsNull({ anon: { role: "anon" }, service_role: { role: "service_role" }, нет: { role: undefined } });
  },

  "AC-13 is_anonymous не false": async () => {
    await claimsNull({ true: { is_anonymous: true }, нет: { is_anonymous: undefined } });
  },

  "AC-14 exp и iat": async () => {
    await claimsNull({
      "exp = T": { exp: T },
      "exp = T - 1": { exp: T - 1 },
      "без exp": { exp: undefined },
      "iat = T + 31": { iat: T + 31 },
      "без iat": { iat: undefined },
    });
    for (const change of [{ exp: T + 1 }, { iat: T + 30 }]) {
      const header = await bearer({ payload: claims(change) });
      assert.deepEqual(await call(await make(), header), OK, JSON.stringify(change));
    }
  },

  "AC-15 sub, session_id, nbf": async () => {
    await claimsNull({
      "sub не UUID": { sub: "owner" },
      "без sub": { sub: undefined },
      "без session_id": { session_id: undefined },
      "nbf = T + 1": { nbf: T + 1 },
    });
  },

  "AC-16 неизвестный kid при тёплом кеше: одно перечитывание": async () => {
    const fetch = fakeFetch();
    const verifier = await make({ fetch });
    assert.deepEqual(await call(verifier, await bearer()), OK);
    assert.equal(fetch.calls.length, 1);
    assert.equal(await call(verifier, await bearer({ header: { ...HEAD, kid: "kX" }, key: X.privateKey })), null);
    assert.equal(fetch.calls.length, 2);
  },

  "AC-17 неизвестный kid при пустом кеше: одно чтение": async () => {
    const fetch = fakeFetch();
    const header = await bearer({ header: { ...HEAD, kid: "kX" }, key: X.privateKey });
    assert.equal(await call(await make({ fetch }), header), null);
    assert.equal(fetch.calls.length, 1);
  },

  "AC-18 смена ключей": async () => {
    const fetch = fakeFetch([jwkA]);
    const verifier = await make({ fetch });
    assert.deepEqual(await call(verifier, await bearer()), OK);
    fetch.keys = [jwkA, jwkB];
    const tokenB = await bearer({ header: { ...HEAD, kid: "kB" }, key: B.privateKey });
    assert.deepEqual(await call(verifier, tokenB), OK);
    assert.equal(fetch.calls.length, 2);
    assert.deepEqual(await call(verifier, tokenB), OK);
    assert.equal(fetch.calls.length, 2);
  },

  "AC-19 TTL по умолчанию 600 с": async () => {
    let time = T;
    const fetch = fakeFetch();
    const verifier = await make({ fetch, now: () => time });
    const header = await bearer();
    for (const [offset, reads] of [[0, 1], [599, 1], [600, 2]]) {
      time = T + offset;
      assert.deepEqual(await call(verifier, header), OK, "T + " + offset);
      assert.equal(fetch.calls.length, reads, "T + " + offset);
    }
  },

  "AC-20 заданный jwksTtlSec": async () => {
    let time = T;
    const fetch = fakeFetch();
    const verifier = await make({ fetch, now: () => time, jwksTtlSec: 60 });
    const header = await bearer();
    for (const [offset, reads] of [[0, 1], [59, 1], [60, 2]]) {
      time = T + offset;
      assert.deepEqual(await call(verifier, header), OK, "T + " + offset);
      assert.equal(fetch.calls.length, reads, "T + " + offset);
    }
  },

  "AC-21 JWKS недоступен: null и неудача не кешируется": async () => {
    const failures = {
      "fetch отклонён": async () => {
        throw new TypeError("network down");
      },
      "статус 500": async () => Response.json({ keys: [jwkA] }, { status: 500 }),
      "тело не JSON": async () => new Response("not json", { status: 200 }),
      "keys не массив": async () => Response.json({ keys: "x" }),
    };
    const header = await bearer();
    for (const [label, fail] of Object.entries(failures)) {
      let reads = 0;
      const fetch = async () => (++reads === 1 ? fail() : Response.json({ keys: [jwkA] }));
      const verifier = await make({ fetch });
      assert.equal(await call(verifier, header), null, label);
      assert.deepEqual(await call(verifier, header), OK, label);
      assert.equal(reads, 2, label);
    }
  },

  "AC-22 мусор на входе": async () => {
    // Верные claims с байтом 0xFF внутри строки: нестрогий декодер принял бы такой payload.
    const notUtf8 = Buffer.concat([
      Buffer.from(JSON.stringify(claims()).slice(0, -1) + ',"x":"'),
      Buffer.from([0xff]),
      Buffer.from('"}'),
    ]);
    await allNull({
      "20000 символов": ("Bearer " + "a.b.c".repeat(4000)).slice(0, 20000),
      "не base64url": "Bearer @@.@@.@@",
      "payload — массив": await bearer({ payload: [claims()] }),
      "payload не UTF-8": await bearer({ payload: notUtf8 }),
      число: 42,
      объект: {},
    });
  },
};

for (const [name, run] of Object.entries(cases)) test(name, run);

test("AC-23 verify ничего не пишет в console и не отклоняет промисы", async t => {
  let writes = 0;
  for (const method of ["log", "info", "warn", "error", "debug"]) t.mock.method(console, method, () => void writes++);
  for (const run of Object.values(cases)) await run();
  assert.equal(writes, 0);
});
