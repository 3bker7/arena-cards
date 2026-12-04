// single source of truth for asset URLs, so the same build can run from a server
// (normal paths) or from one self-contained html file (data uris injected before boot)
const BASE = (import.meta.env && import.meta.env.BASE_URL) || './';
export function assetURL(p) {
  const m = typeof window !== 'undefined' && window.__ASSET_MAP;
  return (m && m[p]) || BASE + p;
}
