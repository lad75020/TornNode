import { test, expect } from '@playwright/test';

test('filters item results by selected type before query and keeps the full query match count', async ({ page }) => {
  await page.goto('/');

  const result = await page.evaluate(async () => {
    const { filterItems } = await import('/src/itemSearch.mjs');
    const items = [
      { id: 1, name: 'Xanax', type: 'Medical' },
      { id: 2, name: 'Xanax Plushie', type: 'Plushie' },
      { id: 3, name: 'First Aid Kit', type: 'Medical' },
    ];

    return {
      byType: filterItems(items, 'xan', 'Medical').map((item) => item.id),
      byQuery: filterItems(items, 'xa', '').map((item) => item.id),
      count: filterItems(
        Array.from({ length: 301 }, (_, id) => ({ id, name: `Item ${id}`, type: 'Test' })),
        'item',
        '',
      ).length,
    };
  });

  expect(result).toEqual({
    byType: [1, 3],
    byQuery: [1, 2],
    count: 301,
  });
});
