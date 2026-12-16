/**
 * Shared CRM state loader for autonomous monitoring agents.
 * Reads live SQLite-backed data from `/api/crm/bootstrap` when authenticated,
 * with a short TTL cache and localStorage fallback for offline/unit-test runs.
 */

let cachedSnapshot: Record<string, any> | null = null;
let cachedAt = 0;
const CACHE_TTL_MS = 5000;

export async function loadAgentCrmSnapshot(forceRefresh = false): Promise<Record<string, any>> {
  const now = Date.now();
  if (!forceRefresh && cachedSnapshot && now - cachedAt < CACHE_TTL_MS) {
    return cachedSnapshot;
  }

  try {
    const token = typeof localStorage !== 'undefined' ? localStorage.getItem('crm_access_token') : null;
    if (token && typeof fetch === 'function') {
      const res = await fetch('/api/crm/bootstrap', {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) {
        const json = await res.json();
        const data = json?.data || json;
        if (data && typeof data === 'object') {
          cachedSnapshot = data;
          cachedAt = now;
          return data;
        }
      }
    }
  } catch {
    // Fall back to localStorage below
  }

  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem('tuncmatik_crm_enterprise_v11');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    }
  } catch {
    // Ignore malformed localStorage
  }

  return {};
}

export function invalidateAgentCrmSnapshot(): void {
  cachedSnapshot = null;
  cachedAt = 0;
}
