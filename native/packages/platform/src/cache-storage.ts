// Fallback entry for Node/Vitest runtimes without a platform-specific Metro file.
// Metro selects `cache-storage.native.ts` (expo-sqlite WAL) on Android/iOS and `cache-storage.web.ts` (IndexedDB) on Electron/Web.
import { createMemoryCacheAdapter, type LocalCacheAdapter } from "./cache-storage-core";

export * from "./cache-storage-core";

export function createLocalCacheAdapter(): LocalCacheAdapter {
  return createMemoryCacheAdapter();
}
