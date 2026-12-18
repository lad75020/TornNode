import { test, expect, type Page } from '@playwright/test';

function deleteDatabase(page: Page) {
  return page.evaluate(async () => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.deleteDatabase('ItemsDB');
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('ItemsDB deletion was blocked'));
    });
  });
}

async function createVersionTwoItemsDatabase(page: Page) {
  await page.evaluate(async () => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('ItemsDB', 2);
      request.onupgradeneeded = () => {
        request.result.createObjectStore('items', { keyPath: 'id' });
      };
      request.onsuccess = () => {
        request.result.close();
        resolve();
      };
      request.onerror = () => reject(request.error);
    });
  });
}

test('writes items when ItemsDB already has a newer schema version', async ({ page }) => {
  await page.goto('/');
  await deleteDatabase(page);
  await createVersionTwoItemsDatabase(page);

  const result = await page.evaluate(async () => {
    const modulePath = '/src/syncItemsToIndexedDB.js';
    const { writeItemsToIndexedDB } = await import(modulePath);
    return writeItemsToIndexedDB([{ id: 38, name: 'Xanax', type: 'Medical' }]);
  });

  expect(result).toEqual({ count: 1 });

  const item = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('ItemsDB');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const item = await new Promise<unknown>((resolve, reject) => {
      const request = db.transaction('items').objectStore('items').get(38);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return item;
  });

  expect(item).toMatchObject({ id: 38, name: 'Xanax', type: 'Medical' });
});
