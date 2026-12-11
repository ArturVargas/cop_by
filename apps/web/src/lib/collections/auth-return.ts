const routes = ["/collections/merchant", "/collections/pay", "/collections/operator"] as const;
type StorageAccess = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const key = "copby-collection-return";
export function rememberCollectionReturn(storage: StorageAccess, path: string, now = Date.now()) {
  try {
    storage.removeItem(key);
    if (routes.some(route => route === path)) storage.setItem(key, JSON.stringify({path, at: now}));
  } catch { /* Login remains available when session storage is blocked. */ }
}
export function takeCollectionReturn(storage: StorageAccess, now = Date.now()): string | null {
  try {
    const raw = storage.getItem(key); storage.removeItem(key);
    if (!raw || raw.length > 200) return null;
    const value = JSON.parse(raw);
    return routes.some(route => route === value.path) && Number.isSafeInteger(value.at) && value.at <= now && now - value.at < 600000 ? value.path : null;
  } catch { return null; }
}
