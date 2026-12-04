// Cache en memoria de la sesión. Une solicitudes concurrentes y descarta respuestas invalidadas.
const FRESH_MS = 30_000;
const MAX_ENTRIES = 100;
const entries = new Map<string, { promise: Promise<unknown>; expiresAt: number }>();

export function readCatalog<T>(group: string, key: string, read: () => Promise<T>, freshMs = FRESH_MS): Promise<T> {
  const cacheKey = `${group}:${key}`;
  const cached = entries.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.promise as Promise<T>;

  const entry = {
    expiresAt: Infinity,
    promise: Promise.resolve().then(read).then((value) => {
      entry.expiresAt = Date.now() + freshMs;
      return value;
    }, (error: unknown) => {
      if (entries.get(cacheKey) === entry) entries.delete(cacheKey);
      throw error;
    })
  };
  entries.delete(cacheKey);
  entries.set(cacheKey, entry);
  if (entries.size > MAX_ENTRIES) {
    const first = entries.keys().next().value;
    if (first !== undefined) entries.delete(first);
  }
  return entry.promise;
}

export function invalidateCatalogs(...groups: string[]) {
  for (const key of entries.keys()) {
    if (groups.some((group) => key.startsWith(`${group}:`))) entries.delete(key);
  }
}

export function clearCatalogCache() {
  entries.clear();
}

export async function afterCatalogWrite<T>(result: Promise<T>, ...groups: string[]): Promise<T> {
  const value = await result;
  invalidateCatalogs(...groups);
  return value;
}
