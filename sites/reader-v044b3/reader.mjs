// Portable read-only adapter for a verified OAuth resource. No server credentials.
// This is not a deployed Sites OAuth integration. Disabled until configured.
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail = code => { throw new Error(code); };
const decode = s => {
  if (!/^[A-Za-z0-9_-]+$/.test(s) || s.length % 4 === 1) fail('AUTH_REQUIRED');
  return Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')), c => c.charCodeAt(0));
};
const json = s => JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(decode(s)));
export function createReader(config, transport = fetch, clock = () => Math.floor(Date.now()/1000)) {
  // Supply these exclusively from trusted deployment configuration, never tool arguments.
  const {supabaseOrigin, publishableKey, resource, clientId, enabled} = config;
  if (enabled !== true || !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(supabaseOrigin || '') ||
      !/^sb_publishable_[A-Za-z0-9_-]+$/.test(publishableKey || '') || !uuid.test(clientId || '')) fail('READER_DISABLED');
  let uri;
  try { uri = new URL(resource); } catch { fail('READER_DISABLED'); }
  if (uri.protocol !== 'https:' || uri.username || uri.password || uri.search || uri.hash || uri.pathname !== '/mcp' || uri.href !== resource) fail('READER_DISABLED');
  const issuer = supabaseOrigin + '/auth/v1';
  const metadataUrl = uri.origin + '/.well-known/oauth-protected-resource/mcp';
  const metadata = {resource, authorization_servers:[issuer], scopes_supported:['openid']};
  const challenge = `Bearer resource_metadata="${metadataUrl}", error="invalid_token", error_description="Link the approved DEV Reader account"`;
  const options = {method:'GET', redirect:'error', cache:'no-store'};
  async function verify(header) {
    try {
      if (typeof header !== 'string' || header.length > 16384 || !/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(header)) fail('AUTH_REQUIRED');
      const token = header.slice(7), [h,p,s] = token.split('.');
      const head = json(h), claims = json(p);
      if (!head || typeof head !== 'object' || !['ES256','RS256'].includes(head.alg) || typeof head.kid !== 'string' || !head.kid || head.kid.length > 256 || head.crit !== undefined) fail('AUTH_REQUIRED');
      const now = clock();
      if (claims.iss !== issuer || !(claims.aud === resource || (Array.isArray(claims.aud) && claims.aud.length === 1 && claims.aud[0] === resource)) ||
          claims.role !== 'authenticated' || claims.client_id !== clientId || !uuid.test(claims.sub || '') || claims.is_anonymous === true ||
          !Number.isSafeInteger(claims.exp) || claims.exp <= now || !Number.isSafeInteger(claims.iat) || claims.iat > now + 30 ||
          (claims.nbf !== undefined && (!Number.isSafeInteger(claims.nbf) || claims.nbf > now))) fail('AUTH_REQUIRED');
      const response = await transport(issuer + '/.well-known/jwks.json', {...options, signal:AbortSignal.timeout(10000)});
      if (!response.ok) fail('AUTH_REQUIRED');
      const jwks = await response.json();
      const keys = jwks.keys?.filter(k => k.kid === head.kid) || [];
      if (keys.length !== 1) fail('AUTH_REQUIRED');
      const key = keys[0], ec = head.alg === 'ES256';
      if ((key.alg && key.alg !== head.alg) || (key.use && key.use !== 'sig') || (ec ? key.kty !== 'EC' || key.crv !== 'P-256' : key.kty !== 'RSA')) fail('AUTH_REQUIRED');
      const alg = ec ? {name:'ECDSA',namedCurve:'P-256',hash:'SHA-256'} : {name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'};
      const pub = await crypto.subtle.importKey('jwk',key,alg,false,['verify']);
      if (!await crypto.subtle.verify(alg,pub,decode(s),new TextEncoder().encode(h+'.'+p))) fail('AUTH_REQUIRED');
      return token;
    } catch { fail('AUTH_REQUIRED'); }
  }
  async function read(header, args = {}) {
    if (!args || typeof args !== 'object' || Array.isArray(args) || Object.keys(args).length) fail('INVALID_ARGUMENTS');
    const token = await verify(header);
    // Fixed origin, path, collection and columns. No RPC, writes, owner selector or token logging.
    let rows;
    try {
      const r = await transport(supabaseOrigin+'/rest/v1/lp_reader_summary?collection_id=eq.DEV-041&select=collection_id,revision,sessions,ratings', {...options, headers:{apikey:publishableKey, Authorization:'Bearer '+token,Accept:'application/json'}, signal:AbortSignal.timeout(10000)});
      if (r.status === 401 || r.status === 403) fail('ACCESS_DENIED');
      if (!r.ok) fail('UPSTREAM_UNAVAILABLE');
      rows = await r.json();
    } catch (e) { fail(e?.message === 'ACCESS_DENIED' ? 'ACCESS_DENIED' : 'UPSTREAM_UNAVAILABLE'); }
    if (!Array.isArray(rows) || rows.length !== 1) fail('ACCESS_DENIED');
    const row = rows[0];
    if (!row || row.collection_id !== 'DEV-041' || !['revision','sessions','ratings'].every(k => Number.isSafeInteger(row[k]) && row[k]>=0) || row.revision !== row.sessions) fail('INVALID_RESPONSE');
    return {collection_id:'DEV-041',revision:row.revision,sessions:row.sessions,ratings:row.ratings,source:'supabase-dev',live:true};
  }
  return Object.freeze({metadata:Object.freeze(metadata),metadataUrl,challenge,read});
}
