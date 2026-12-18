import { test, expect, type Page } from '@playwright/test';

const items = [
  { id: 206, name: 'Xanax', type: 'Drug', price: 800000 },
  { id: 1, name: 'Hammer', type: 'Melee', price: 1200 },
];

function mockSockets(page: Page, received: Record<string, unknown>[]) {
  return page.routeWebSocket(/\/wsb?(?:\?|$)/, socket => {
    const isBazaar = new URL(socket.url()).pathname === '/wsb';
    let networthValue = 100;
    socket.onMessage(message => {
      if (!isBazaar && message === 'networth') {
        socket.send(JSON.stringify({ type: 'networthInsert', ok: true, inserted: true, value: networthValue++ }));
        return;
      }
      let request;
      try { request = JSON.parse(String(message)); } catch { return; }
      received.push(request);
      if (!isBazaar && request.type === 'getAllTornItems') {
        socket.send(JSON.stringify({ type: 'getAllTornItems', ok: true, items }));
      }
    });
  });
}

test('login fields and submit keep their form semantics; the market link stays a link', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/authenticate', async route => {
    expect(route.request().postDataJSON()).toEqual({ username: 'test-user', passkey: 'test-pass' });
    await route.fulfill({ json: { success: false, message: 'Test credentials rejected' } });
  });
  await mockSockets(page, []);
  await page.goto('/');
  const username = page.getByLabel('Username');
  await username.fill('test-user');
  const password = page.getByLabel('Password');
  await expect(password).toHaveAttribute('type', 'password');
  await password.fill('test-pass');
  await password.press('Enter');
  await expect(page.getByRole('alert').filter({ hasText: 'Test credentials rejected' })).toBeVisible();
  const link = page.getByRole('link', { name: 'Open public market page' });
  await expect(link).toHaveCSS('height', '40px');
  expect(await link.evaluate(el => parseFloat(getComputedStyle(el).borderTopLeftRadius))).toBeGreaterThanOrEqual(20);
  await link.click();
  await expect(page.getByRole('heading', { name: 'Public Market View' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('dashboard glass dialog, select and checkbox keep keyboard and watch behavior', async ({ page }) => {
  const received: Record<string, unknown>[] = [];
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await mockSockets(page, received);
  await page.addInitScript(() => {
    localStorage.setItem('jwt', 'eyJhbG...test');
    localStorage.setItem('themePreference', '"light"');
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const logout = page.getByRole('button', { name: 'Logout' });
  await expect(logout).toBeVisible();
  expect(await logout.evaluate(el => el.getBoundingClientRect().right <= innerWidth)).toBe(true);
  await page.evaluate(rows => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('ItemsDB');
    request.onupgradeneeded = () => request.result.createObjectStore('items', { keyPath: 'id' });
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('items', 'readwrite');
      for (const item of rows) tx.objectStore('items').put(item);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    };
  }), items);
  const showItems = page.getByRole('button', { name: 'Show Items' });
  await expect(showItems).toHaveCSS('height', '40px');
  await showItems.click();
  const dialog = page.getByRole('dialog', { name: 'Item Prices' });
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate(el => el.getBoundingClientRect().right <= innerWidth)).toBe(true);
  const type = dialog.getByRole('combobox', { name: 'Item Type' });
  await expect(type).toBeVisible();
  await expect(dialog).toBeFocused();
  const filter = dialog.getByPlaceholder('Rechercher...');
  await filter.click();
  await expect(filter).toBeFocused();
  await filter.pressSequentially('xan');
  await expect(filter).toHaveValue('xan');
  const checkbox = dialog.getByRole('checkbox', { name: /xanax/i });
  await expect(checkbox).toBeVisible();
  await checkbox.focus();
  await checkbox.press('Space');
  await expect.poll(() => received.filter(message => message.type === 'watch')).toEqual([{ type: 'watch', itemId: 206 }]);
  await filter.fill('');
  await type.click();
  await page.getByRole('option', { name: 'Melee' }).click();
  await expect(dialog.getByRole('checkbox', { name: /hammer/i })).toBeVisible();
  await expect(checkbox).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(showItems).toBeFocused();
  expect(errors).toEqual([]);
});

test('glass chart choices, diagnostic disclosures, access keys and notifications remain operable', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await mockSockets(page, []);
  await page.route('**/webauthn/credentials', route => route.fulfill({ json: { credentials: [] } }));
  await page.addInitScript(() => localStorage.setItem('jwt', 'eyJhbG...test'));
  await page.goto('/chart/1');

  const granularity = page.getByRole('radiogroup', { name: 'Granularity' });
  const weekly = granularity.getByRole('radio', { name: 'Weekly' });
  await weekly.click();
  await expect(weekly).toBeChecked();
  await weekly.press('ArrowDown');
  await expect(granularity.getByRole('radio', { name: 'Monthly' })).toBeChecked();

  const to = page.getByLabel('To', { exact: true });
  await to.fill('2024-01-03');
  await expect(to).toHaveValue('2024-01-03');

  const accessKeys = page.getByRole('button', { name: 'Access Keys' });
  await accessKeys.click();
  const keyDialog = page.getByRole('dialog', { name: 'Access Keys' });
  await expect(keyDialog.getByText('No access keys registered yet.')).toBeVisible();
  await keyDialog.getByRole('button', { name: 'Close access keys' }).click();
  await expect(keyDialog).toBeHidden();

  const stats = page.getByRole('button', { name: 'Sync Stats' });
  await stats.click();
  await expect(page.getByText('Inserted value=100', { exact: true }).first()).toBeVisible();
  await stats.click();
  await expect(page.getByText('Inserted value=101', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Inserted value=100', { exact: true })).toHaveCount(0);

  await page.getByRole('link', { name: 'wsTorn Test' }).click();
  const preview = page.getByRole('list', { name: 'JSON response' }).first();
  await preview.getByRole('button', { name: 'Collapse root' }).press('Enter');
  await expect(preview.getByText(/Submit a request/)).toBeHidden();
  await preview.getByRole('button', { name: 'Expand root' }).press('Enter');
  await expect(preview.getByText(/Submit a request/)).toBeVisible();
  expect(errors).toEqual([]);
});
