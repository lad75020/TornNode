import { openDB } from 'idb';

export const ITEMS_DB_NAME = 'ItemsDB';
export const ITEMS_STORE_NAME = 'items';

/**
 * Opens ItemsDB without requesting an older schema version. If the items store
 * is missing, creates it in the next available version.
 */
export async function openItemsDatabase() {
  const db = await openDB(ITEMS_DB_NAME);

  if (db.objectStoreNames.contains(ITEMS_STORE_NAME)) {
    return db;
  }

  const nextVersion = db.version + 1;
  db.close();

  return openDB(ITEMS_DB_NAME, nextVersion, {
    upgrade(upgradeDb) {
      if (!upgradeDb.objectStoreNames.contains(ITEMS_STORE_NAME)) {
        upgradeDb.createObjectStore(ITEMS_STORE_NAME, { keyPath: 'id' });
      }
    }
  });
}
