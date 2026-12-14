const COLLECTION = 'ES-CAFE-A1';
const COLLECTION_FILTER = `collection_id=eq.${COLLECTION}`;
const TIMEOUT_MS = 15_000;

// Error messages raised by lalepro_private.commit_session.
const COMMIT_CODES = new Set([
  'PILOT_ACCESS_DENIED',
  'INVALID_SESSION',
  'INVALID_SESSION_ID',
  'INVALID_DATE',
  'INVALID_REVISION',
  'INVALID_EVENTS',
  'INVALID_CAP',
  'LEARNING_NOT_FOUND',
  'SESSION_ID_CONFLICT',
  'SNAPSHOT_CONFLICT',
  'STALE_REVISION',
  'FUTURE_REVIEW_DATE',
  'LOAD_EXCEEDED',
  'INVALID_EVENT',
  'DUPLICATE_FIRST_PASS',
  'OUT_OF_ORDER_REVIEW',
  'INVALID_REMEDIAL',
]);

export class StoreError extends Error {
  constructor(code) {
    super(code);
    this.name = 'StoreError';
    this.code = code;
  }
}

function singleRow(rows, missingCode) {
  if (!Array.isArray(rows) || rows.length > 1) {
    throw new StoreError('UPSTREAM_UNAVAILABLE');
  }
  if (rows.length === 0) throw new StoreError(missingCode);
  const [row] = rows;
  if (!row || typeof row !== 'object' || Array.isArray(row)) {
    throw new StoreError('UPSTREAM_UNAVAILABLE');
  }
  return row;
}

export function createStore({ origin, publishableKey, fetch }) {
  const rest = `${origin}/rest/v1`;

  async function request(path, token, { method = 'GET', body } = {}) {
    const headers = { apikey: publishableKey, Authorization: `Bearer ${token}` };
    if (body !== undefined) headers['Content-Type'] = 'application/json';

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    let response, data;
    try {
      response = await fetch(`${rest}${path}`, {
        method,
        headers,
        body: JSON.stringify(body),
        cache: 'no-store',
        redirect: 'error',
        signal: controller.signal,
      });
      data = await response.json().catch(() => null);
    } catch {
      throw new StoreError('UPSTREAM_UNAVAILABLE');
    } finally {
      clearTimeout(timer);
    }

    if (controller.signal.aborted) throw new StoreError('UPSTREAM_UNAVAILABLE');
    if (response.ok) return data;
    if (COMMIT_CODES.has(data?.message)) throw new StoreError(data.message);
    if (response.status === 401 || response.status === 403) throw new StoreError('AUTH_REQUIRED');
    if (response.status >= 500) throw new StoreError('UPSTREAM_UNAVAILABLE');
    throw new StoreError('UPSTREAM_ERROR');
  }

  async function loadSnapshot(token) {
    const rows = await request(`/lp_learning?${COLLECTION_FILTER}&select=catalog_version,settings,progress,revision`, token);
    const { catalog_version: catalogVersion, settings, progress, revision } = singleRow(rows, 'NO_PROFILE');
    if (catalogVersion == null || settings == null || progress == null || revision == null) {
      throw new StoreError('UPSTREAM_UNAVAILABLE');
    }

    const version = encodeURIComponent(String(catalogVersion));
    const catalogs = await request(`/lp_collections?${COLLECTION_FILTER}&version=eq.${version}&select=document`, token);
    const { document: cards } = singleRow(catalogs, 'CATALOG_NOT_FOUND');
    if (cards == null) throw new StoreError('UPSTREAM_UNAVAILABLE');

    return { catalogVersion, settings, progress, revision, cards };
  }

  async function commit(token, { catalogVersion, settingsRevision, session, cap }) {
    const receipt = await request('/rpc/lp_commit_session', token, {
      method: 'POST',
      body: {
        p_collection: COLLECTION,
        p_catalog_version: catalogVersion,
        p_settings_revision: settingsRevision,
        p_session: session,
        p_cap: cap ?? null,
      },
    });
    if (receipt?.status !== 'applied' && receipt?.status !== 'already_applied') {
      throw new StoreError('UPSTREAM_UNAVAILABLE');
    }
    return receipt;
  }

  return { loadSnapshot, commit };
}
