import { useEffect, useState } from 'react';
import {
  createToaster,
  GlassToast,
  GlassToastDescription,
  GlassToastTitle,
  GlassToaster
} from '@/components/liquid-glass/glass-toast';
import { subscribeToasts } from './toastBus.js';

const DEFAULT_TTL = 6000;
const KINDS = new Set(['success', 'error', 'info', 'warning', 'loading']);

export default function ToastHost() {
  const [toaster] = useState(createToaster);

  useEffect(() => subscribeToasts(({ detail }) => {
    const incoming = detail || {};
    const queued = toaster.toasts();
    const id = incoming.id == null ? undefined : String(incoming.id);
    const existing = (incoming.replace && incoming.key
      ? queued.findLast(toast => toast.data?.key === incoming.key)
      : undefined) ?? queued.find(toast => toast.id === id);
    const data = { ...existing?.data, ...incoming };
    const options = {
      title: data.title,
      description: data.body,
      type: KINDS.has(data.kind) ? data.kind : 'default',
      duration: data.persistent ? Infinity : incoming.ttl ?? existing?.data?.ttl ?? DEFAULT_TTL,
      data
    };

    if (existing) {
      toaster.update(existing.id, options);
    } else {
      toaster({ id: id ?? (incoming.replace && incoming.key ? String(incoming.key) : undefined), ...options });
    }
  }), [toaster]);

  return (
    <GlassToaster
      toaster={toaster}
      side="top"
      align="end"
      offset={10}
      expanded
      gather={false}
      maxVisible={Infinity}
      className="w-[min(20rem,calc(100vw-20px))]!"
      aria-label="Notifications"
    >
      {({ data }) => (
        <GlassToast>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5 py-0.5 wrap-anywhere">
            <GlassToastTitle />
            <GlassToastDescription />
            {data?.raw && (
              <pre className="m-0 mt-1 max-h-[120px] overflow-auto rounded bg-current/10 p-1 text-xs select-text" tabIndex={0} aria-label="Notification details">
                {JSON.stringify(data.raw, null, 2)}
              </pre>
            )}
          </div>
        </GlassToast>
      )}
    </GlassToaster>
  );
}
