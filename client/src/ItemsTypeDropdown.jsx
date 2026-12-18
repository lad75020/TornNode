import { useEffect, useState } from 'react';
import { GlassSelect } from '@/components/liquid-glass/glass-select';
import { getAllItemsFromIDB } from './syncItemsToIndexedDB.js';
import useWsMessageBus from './hooks/useWsMessageBus.js';

/**
 * Dropdown listing unique item "type" values from ItemsDB.
 * Props:
 *  - wsMessages?: string[] (optional, for live update on getAllTornItems)
 *  - onTypeChange?: (type: string) => void
 */
export default function ItemsTypeDropdown({ wsMessages, onTypeChange, value }) {
  const [types, setTypes] = useState([]);
  const [selected, setSelected] = useState(value || '');

  const computeTypes = (arr) => {
    try {
      const s = new Set();
      for (const it of Array.isArray(arr) ? arr : []) {
        const t = it && typeof it.type === 'string' ? it.type.trim() : '';
        if (t) s.add(t);
      }
      const out = Array.from(s).sort((a, b) => a.localeCompare(b));
      setTypes(out);
      if (out.length > 0 && selected && !out.includes(selected)) {
        setSelected('');
        try { onTypeChange && onTypeChange(''); } catch {}
      }
    } catch {
      setTypes([]);
    }
  };

  // Initial load from IndexedDB
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const items = await getAllItemsFromIDB();
      if (!cancelled) computeTypes(items);
    })();
    return () => { cancelled = true; };
  }, []);

  // Keep local selected in sync if parent controls value
  useEffect(() => {
    if (typeof value !== 'undefined' && value !== selected) {
      setSelected(value || '');
    }
  }, [value]);

  // Listen to localStorage sync marker to refresh across tabs/updates
  useEffect(() => {
    const onStorage = async (ev) => {
      if (ev.key === 'itemsLastSync') {
        const items = await getAllItemsFromIDB();
        computeTypes(items);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Live update on inbound WS items (optional)
  useWsMessageBus(wsMessages, {
    onGetAllTornItems: (parsed) => {
      if (parsed && parsed.ok && Array.isArray(parsed.items)) computeTypes(parsed.items);
    }
  });

  const handleChange = (next) => {
    const value = next ?? '';
    setSelected(value);
    try { onTypeChange && onTypeChange(value); } catch {}
  };

  return (
    <GlassSelect label="Item Type" className="max-w-full" value={selected}
      onValueChange={handleChange}
      options={[{ value: '', label: 'All types' }, ...types.map(t => ({ value: t, label: t }))]}
    />
  );
}
