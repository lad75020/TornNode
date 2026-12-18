import assert from 'node:assert/strict';
import test from 'node:test';
import { filterItems } from '../client/src/itemSearch.mjs';

test('filters item results by selected type before query and keeps the full query match count', () => {
  const items = [
    { id: 1, name: 'Xanax', type: 'Medical' },
    { id: 2, name: 'Xanax Plushie', type: 'Plushie' },
    { id: 3, name: 'First Aid Kit', type: 'Medical' },
  ];

  assert.deepEqual(
    filterItems(items, 'xan', 'Medical').map((item) => item.id),
    [1, 3],
  );
  assert.deepEqual(
    filterItems(items, 'xa', '').map((item) => item.id),
    [1, 2],
  );
  assert.equal(
    filterItems(
      Array.from({ length: 301 }, (_, id) => ({ id, name: `Item ${id}`, type: 'Test' })),
      'item',
      '',
    ).length,
    301,
  );
});
