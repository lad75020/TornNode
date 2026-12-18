import { useEffect, useRef, useState, useCallback } from 'react';
import { appendBoundedMessage } from './wsMessageBuffer.mjs';

export default function useAppWebSocket(
  path,
  token,
  { heartbeatMs = 25000, reconnectMs = 1000, maxMessages = 800 } = {}
) {
  const wsRef = useRef(null);
  const [messages, setMessages] = useState([]);
  const [status, setStatus] = useState('closed');

  useEffect(() => {
    if (!token) {
      if (wsRef.current) {
        try { wsRef.current.close(); } catch {}
        wsRef.current = null;
      }
      return;
    }
    let shouldReconnect = true;
    let pingTimer;
    let reconnectTimer;
    let socket;

    function resolveWsBase() {
      try {
        if (typeof window !== 'undefined' && window.location?.host) {
          const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
          return `${proto}://${window.location.host}`;
        }
      } catch {}
      return 'wss://'+ (import.meta.env?.VITE_FALLBACK_HOST || 'localhost');
    }

    function open() {
      const base = resolveWsBase();
      const url = `${base}${path}?token=${encodeURIComponent(token)}`;
      let nextSocket;
      try {
        nextSocket = new WebSocket(url);
        socket = nextSocket;
        wsRef.current = nextSocket;
      } catch {
        schedule();
        return;
      }
      nextSocket.onopen = () => {
        if (nextSocket !== wsRef.current) return;
        setStatus('open');
        if (heartbeatMs) {
          pingTimer = setInterval(() => {
            try { if (nextSocket.readyState === 1) nextSocket.send('ping'); } catch {}
          }, heartbeatMs);
        }
      };
      nextSocket.onmessage = (ev) => {
        if (nextSocket !== wsRef.current) return;
        if (ev.data === 'pong') return;
        // Capture userID session message et stocker
        try {
          if (typeof ev.data === 'string' && ev.data.startsWith('{')) {
            const parsed = JSON.parse(ev.data);
            if (parsed && parsed.type === 'session' && parsed.userID) {
              try { if (!localStorage.getItem('userID')) localStorage.setItem('userID', String(parsed.userID)); } catch {}
            }
          }
        } catch {}
        setMessages(prev => appendBoundedMessage(prev, ev.data, maxMessages));
      };
      nextSocket.onclose = () => {
        if (nextSocket !== wsRef.current) return;
        cleanup();
        if (shouldReconnect) schedule();
      };
      nextSocket.onerror = () => {
        if (nextSocket !== wsRef.current) return;
        try { nextSocket.close(); } catch {}
      };
    }
    function schedule() {
      clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(() => {
        reconnectTimer = undefined;
        if (shouldReconnect) open();
      }, reconnectMs);
    }
    function cleanup() { setStatus('closed'); if (pingTimer) clearInterval(pingTimer); }
    open();
    return () => {
      shouldReconnect = false;
      clearTimeout(reconnectTimer);
      if (wsRef.current === socket) {
        cleanup();
        try { socket?.close(); } catch {}
        wsRef.current = null;
      }
    };
  }, [path, token, heartbeatMs, reconnectMs, maxMessages]);

  const send = useCallback((msg) => { try { if (wsRef.current?.readyState === 1) wsRef.current.send(msg); } catch {} }, []);
  return { wsRef, messages, status, send, setMessages };
}
