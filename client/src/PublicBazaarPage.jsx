import React, { useMemo, useState, Suspense, lazy } from 'react';
import { useTheme } from './hooks/themeContext.js';
import useAppWebSocket from './hooks/useAppWebSocket.js';
import useBazaarAlerts from './hooks/useBazaarAlerts.js';
import { AppButton, AppDialog } from '@/components/AppControls.jsx';

const BazaarTable = lazy(() => import('./BazaarTable.jsx'));
const DailyPriceAveragesChart = lazy(() => import('./DailyPriceAveragesChart.jsx'));
const Autocomplete = lazy(() => import('./Autocomplete.jsx'));

export default function PublicBazaarPage() {
  const { darkMode } = useTheme();
  // Open public bazaar WS (no auth required)
  const wsb = useAppWebSocket('/wsb', 'public');
  // Open main WS for charts (will be unauthorized for protected data, acceptable for public view)
  const ws = useAppWebSocket('/ws', 'public');

  const {
    watchedItems,
    setWatchedItems,
    priceThresholds,
    setPriceThresholds,
    bazaarRows,
    blinkingItems
  } = useBazaarAlerts(wsb.messages);

  // Minimal date range state for the chart
  const [dateFrom, setDateFrom] = useState(null);
  const [dateTo, setDateTo] = useState(null);
  const [showAutocomplete, setShowAutocomplete] = useState(false);
  const onMinDate = useMemo(() => (d) => {
    if (!d) return;
    setDateFrom(prev => prev ?? d);
    // dateTo stays null -> chart uses max data date
  }, []);


  return (
    <div className={`app-root ${darkMode ? 'dark-mode' : 'light-mode'}`} style={{ minHeight: '100vh', padding: 12 }}>
      <div className="container-fluid" style={{ maxWidth: 1400 }}>
        <h5 style={{ marginTop: 8, marginBottom: 16 }}>Public Market View</h5>
        <Suspense fallback={<div style={{ padding: 20 }}>Loading market…</div>}>
          <BazaarTable
            bazaarRows={bazaarRows}
            watchedItems={watchedItems}
            priceThresholds={priceThresholds}
            blinkingItems={blinkingItems}
            onThresholdChange={(itemId, value) => {
              setPriceThresholds(prev => {
                const updated = { ...prev, [itemId]: value };
                try { localStorage.setItem('priceThresholds', JSON.stringify(updated)); } catch(_) {}
                return updated;
              });
            }}
            onUnwatch={(itemId) => {
              try { wsb.send(JSON.stringify({ type: 'unwatch', itemId })); } catch(_) {}
              setWatchedItems(prev => prev.filter(id => id !== itemId));
            }}
          />
        </Suspense>

        <div style={{ marginTop: 24 }}>
          <Suspense fallback={<div style={{ padding: 20 }}>Loading chart…</div>}>
            <DailyPriceAveragesChart
              wsMessages={ws.messages}
              sendWs={ws.send}
              wsStatus={ws.status}
              darkMode={darkMode}
              onMinDate={onMinDate}
              dateFrom={dateFrom}
              dateTo={dateTo}
            />
          </Suspense>
        </div>

        <div className="d-flex justify-content-end" style={{ marginTop: 16 }}>
          <AppButton
            aria-haspopup="dialog"
            onClick={() => setShowAutocomplete(true)}
          >
            Add/Remove Watched Items
          </AppButton>
        </div>

        <AppDialog open={showAutocomplete} onClose={() => setShowAutocomplete(false)} title="Watch Items" wide>
          <Suspense fallback={<div style={{ padding: 20 }}>Loading items…</div>}>
            <Autocomplete
              token="public"
              watchedItems={watchedItems}
              onWatch={(itemId) => {
                try { wsb.send(JSON.stringify({ type:'watch', itemId })); } catch {}
                setWatchedItems(prev => (prev.includes(itemId) ? prev : [...prev, itemId]));
              }}
              onUnwatch={(itemId) => {
                try { wsb.send(JSON.stringify({ type:'unwatch', itemId })); } catch {}
                setWatchedItems(prev => prev.filter(id => id !== itemId));
              }}
              sendWs={ws.send}
              wsMessages={ws.messages}
            />
          </Suspense>
        </AppDialog>
      </div>
    </div>
  );
}
