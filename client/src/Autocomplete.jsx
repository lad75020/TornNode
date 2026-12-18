import { useEffect, useMemo, useRef, useState } from 'react';
import { getAllItemsFromIDB } from './syncItemsToIndexedDB.js';
import { refreshPriceViaWs, handleUpdatePriceMessage } from './UpdatePrice.jsx';
import useWsMessageBus from './hooks/useWsMessageBus.js';
import { filterItems } from './itemSearch.mjs';
import { AppButton, AppInput } from '@/components/AppControls.jsx';
import { Checkbox } from '@/components/liquid-glass/controls/Checkbox';

function Autocomplete({ token, onAuth, onWatch, onUnwatch, watchedItems = [], sendWs, wsMessages, filterType = '' }) {
  const [items, setItems] = useState([]);
  const [query, setQuery] = useState('');
  const [refreshingIds, setRefreshingIds] = useState(new Set());
  const lastClickRef = useRef(new Map()); // itemId -> timestamp
  const [debouncedQuery, setDebouncedQuery] = useState('');

  // Initial load: read local IndexedDB then request fresh list via WebSocket
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    (async () => {
      const localItems = await getAllItemsFromIDB();
      if (!cancelled && localItems.length) {
        setItems(localItems);
        // Envoi différé uniquement si data locale trop ancienne (>10 min)
        const lastSync = parseInt(localStorage.getItem('itemsLastSync')||'0',10);
        const stale = Date.now() - lastSync > 10*60*1000;
        if (stale) { try { if (sendWs) sendWs(JSON.stringify({ type:'getAllTornItems' })); } catch {} }
      } else {
        // Pas de données locales → requête immédiate
        try { if (sendWs) sendWs(JSON.stringify({ type:'getAllTornItems' })); } catch {}
      }
    })();
    return () => { cancelled = true; };
  }, [token, sendWs]);

  // Rafraîchir via événement storage (multi-tab) au lieu de polling
  useEffect(() => {
    if (!token) return;
    const onStorage = async (ev) => {
      if (ev.key === 'itemsLastSync') {
        const localItems = await getAllItemsFromIDB();
        if (localItems.length) setItems(localItems);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [token]);

  // Debounce input
  useEffect(() => {
    const id = setTimeout(() => setDebouncedQuery((query || '').toLowerCase()), 200);
    return () => clearTimeout(id);
  }, [query]);

  const filtered = useMemo(
    () => filterItems(items, debouncedQuery, filterType),
    [items, debouncedQuery, filterType],
  );
  const watchedItemIds = useMemo(() => new Set(watchedItems), [watchedItems]);
  const visibleItems = useMemo(
    () => (filterType ? filtered : filtered.slice(0, 300)),
    [filtered, filterType],
  );

  // Écoute des messages WS via bus
  useWsMessageBus(wsMessages, {
    onUpdatePrice: (parsed) => {
      if (parsed.ok && typeof parsed.id !== 'undefined' && typeof parsed.price === 'number') {
        setItems(prev => prev.map(it => it.id === parsed.id ? { ...it, price: parsed.price } : it));
      }
      handleUpdatePriceMessage(parsed).catch(()=>{});
    },
    onGetAllTornItems: (parsed) => {
      if (parsed.ok && Array.isArray(parsed.items)) setItems(parsed.items);
    },
  });

  if (!token) {
    location.href = '/';
  }

  return (
    <div className="w-80 max-w-full min-w-0">
      <AppInput
        type="text"
        value={query}
        onValueChange={setQuery}
        placeholder="Rechercher..."
        aria-label="Rechercher des items"
      />
      {(query || (filterType && filterType.trim())) && (
        <ul className="mt-2 mb-0 max-h-[300px] list-none overflow-y-auto p-0">
          {filtered.length === 0 && (
            <li className="p-2 italic opacity-60">Aucun résultat</li>
          )}
          {visibleItems.map(item => {
            const watched = watchedItemIds.has(item.id);
            const setWatched = (next) => {
              if (next) onWatch?.(item.id);
              else onUnwatch?.(item.id);
            };
            const name = item.name || `#${item.id}`;
            const label = name + (item.price != null ? ` $${item.price}` : '');
            return (
              <li
                key={item.id}
                className="flex cursor-pointer items-center gap-2 p-2"
                title={item.description || ''}
                onClick={() => setWatched(!watched)}
              >
                {item.img64 && (
                  <img
                    src={`data:image/png;base64,${item.img64}`}
                    alt=""
                    className="size-8 shrink-0 rounded object-contain"
                  />
                )}
                <div className="min-w-0 wrap-anywhere" onClick={e => e.stopPropagation()}>
                  <Checkbox size="sm" label={label} checked={watched} onChange={setWatched} />
                </div>
                <AppButton
                  size="sm"
                  className="ml-auto w-8 px-0!"
                  title="Rafraîchir le prix"
                  aria-label={`Rafraîchir le prix : ${name}`}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const now = Date.now();
                    const last = lastClickRef.current.get(item.id) || 0;
                    if (now - last < 2000) return; // debounce 2s
                    lastClickRef.current.set(item.id, now);
                    setRefreshingIds(prev => new Set(prev).add(item.id));
                    const p = refreshPriceViaWs(sendWs, item.id, { onSent: () => { /* hook futur */ } });
                    Promise.resolve(p).finally(() => {
                      setTimeout(() => setRefreshingIds(prev => { const n = new Set(prev); n.delete(item.id); return n; }), 400);
                    });
                  }}
                >
                  <span aria-hidden="true">{refreshingIds.has(item.id) ? '⏳' : '🔄'}</span>
                </AppButton>
              </li>
            );
          })}
          {!filterType && filtered.length > 300 && (
            <li className="p-2 text-xs opacity-70">Showing first 300 of {filtered.length}</li>
          )}
        </ul>
      )}
    </div>
  );
}

export default Autocomplete;
