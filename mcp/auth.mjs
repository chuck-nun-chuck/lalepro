// Supabase OAuth token verification for MCP.
const bearer = /^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const decoder = new TextDecoder("utf-8", { fatal: true });
const encoder = new TextEncoder();

function decode(segment) {
  return Uint8Array.from(atob(segment.replace(/-/g, "+").replace(/_/g, "/")), char => char.charCodeAt(0));
}

function parseObject(segment) {
  const value = JSON.parse(decoder.decode(decode(segment)));
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("INVALID_TOKEN");
  return value;
}

function validHeader({ alg, kid, crit, jku, jwk, x5u }) {
  return (alg === "ES256" || alg === "RS256") &&
    typeof kid === "string" && kid.length > 0 && kid.length <= 256 &&
    crit === undefined && jku === undefined && jwk === undefined && x5u === undefined;
}

function validClaims(claims, issuer, time) {
  return claims.iss === issuer && claims.aud === "authenticated" &&
    claims.role === "authenticated" && claims.is_anonymous === false &&
    typeof claims.sub === "string" && uuid.test(claims.sub) &&
    typeof claims.session_id === "string" && uuid.test(claims.session_id) &&
    typeof claims.client_id === "string" && claims.client_id.length > 0 &&
    Number.isSafeInteger(claims.exp) && claims.exp > time &&
    Number.isSafeInteger(claims.iat) && claims.iat <= time + 30 &&
    (claims.nbf === undefined || (Number.isSafeInteger(claims.nbf) && claims.nbf <= time));
}

function keyAlgorithm(jwk, alg) {
  if ((jwk.alg !== undefined && jwk.alg !== alg) || (jwk.use !== undefined && jwk.use !== "sig")) return null;
  if (alg === "ES256" && jwk.kty === "EC" && jwk.crv === "P-256") {
    return { name: "ECDSA", namedCurve: "P-256", hash: "SHA-256" };
  }
  if (alg === "RS256" && jwk.kty === "RSA") return { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
  return null;
}

export function createVerifier({
  issuer,
  fetch = globalThis.fetch,
  now = () => Math.floor(Date.now() / 1000),
  jwksTtlSec = 600,
}) {
  let cache;

  async function readKeys() {
    const response = await fetch(issuer + "/.well-known/jwks.json", {
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error("INVALID_JWKS");
    const { keys } = await response.json();
    if (!Array.isArray(keys)) throw new Error("INVALID_JWKS");
    cache = { keys, readAt: now() };
    return keys;
  }

  async function verify(authorizationHeader) {
    try {
      if (typeof authorizationHeader !== "string" || authorizationHeader.length > 16384 || !bearer.test(authorizationHeader)) return null;
      const [encodedHeader, encodedClaims, encodedSignature] = authorizationHeader.slice(7).split(".");
      const header = parseObject(encodedHeader);
      if (!validHeader(header)) return null;
      const claims = parseObject(encodedClaims);
      const time = now();
      if (!validClaims(claims, issuer, time)) return null;
      const signature = decode(encodedSignature);

      const matchesKid = key => key?.kid === header.kid;
      const fresh = cache && time - cache.readAt < jwksTtlSec;
      const keys = fresh ? cache.keys : await readKeys();
      let matches = keys.filter(matchesKid);
      // Refresh only when the requested kid is absent from an existing fresh cache.
      if (fresh && matches.length === 0) matches = (await readKeys()).filter(matchesKid);
      if (matches.length !== 1) return null;

      const jwk = matches[0];
      const algorithm = keyAlgorithm(jwk, header.alg);
      if (!algorithm) return null;
      const key = await crypto.subtle.importKey("jwk", jwk, algorithm, false, ["verify"]);
      const input = encoder.encode(encodedHeader + "." + encodedClaims);
      if (!await crypto.subtle.verify(algorithm, key, signature, input)) return null;
      return { sub: claims.sub, clientId: claims.client_id };
    } catch {
      return null;
    }
  }

  return { verify };
}
