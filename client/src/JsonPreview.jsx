import { useMemo, useState } from 'react';
import { AppButton, AppInput } from '@/components/AppControls.jsx';

const MAX_ARRAY_ITEMS = 1500;
const PAGE_SIZE = 50;

function JsonNode({ label, value, path, expanded, toggle }) {
  const [offset, setOffset] = useState(0);
  const branch = value !== null && typeof value === 'object';
  const open = expanded.has(path);
  const isList = Array.isArray(value);
  const count = branch ? (isList ? value.length : Object.keys(value).length) : 0;
  const start = isList ? Math.min(offset, Math.max(0, Math.floor((count - 1) / PAGE_SIZE) * PAGE_SIZE)) : 0;
  return (
    <li className="font-mono text-sm">
      <div className="flex min-h-8 items-center gap-2">
        {count > 0 && (
          <AppButton size="sm" className="w-8 px-0!" pull={false}
            aria-label={`${open ? 'Collapse' : 'Expand'} ${label}`} aria-expanded={open} onClick={() => toggle(path)}>
            <span aria-hidden="true">{open ? '▾' : '▸'}</span>
          </AppButton>
        )}
        <span className="font-semibold">{label}:</span>
        <span className="min-w-0 wrap-anywhere opacity-80">{branch
          ? `${isList ? 'Array' : 'Object'} (${count})`
          : JSON.stringify(value)}</span>
      </div>
      {count > 0 && open && (
        <ul className="list-none border-l border-current/20 pl-3">
          {(isList
            ? value.slice(start, start + PAGE_SIZE).map((child, index) => [String(start + index), child])
            : Object.entries(value)
          ).map(([key, child]) => (
            <JsonNode key={key} label={key} value={child} path={`${path}[${JSON.stringify(key)}]`}
              expanded={expanded} toggle={toggle} />
          ))}
          {isList && count > PAGE_SIZE && (
            <li className="my-2 flex flex-wrap items-center gap-2">
              <AppButton size="sm" disabled={start === 0} onClick={() => setOffset(start - PAGE_SIZE)}>Previous items</AppButton>
              <span>{start + 1}–{Math.min(start + PAGE_SIZE, count)} of {count}</span>
              <AppButton size="sm" disabled={start + PAGE_SIZE >= count} onClick={() => setOffset(start + PAGE_SIZE)}>Next items</AppButton>
            </li>
          )}
        </ul>
      )}
    </li>
  );
}

export default function JsonPreview({ value, className, style, enableFilter = true, filterPlaceholder = 'Filter (substring, case-insensitive)...' }) {
  const [filter, setFilter] = useState('');
  const [expanded, setExpanded] = useState(() => new Set(['root']));
  const toggle = path => setExpanded(current => {
    const next = new Set(current);
    if (next.has(path)) next.delete(path);
    else next.add(path);
    return next;
  });

  const filteredValue = useMemo(() => {
    if (!filter || !value) return value;
    const f = filter.toLowerCase();
    try {
      // Prefer filtering the nested collection value.root.items if present
      if (value && value.root && Array.isArray(value.root.items)) {
        const items = value.root.items.filter(it => {
          try { return JSON.stringify(it).toLowerCase().includes(f); } catch { return false; }
        });
        return { ...value, root: { ...value.root, items }, filteredCount: items.length, originalCount: value.root.items.length, __filtered: true };
      }
      // Alternate payload shape support: value.object.root.items
      if (value && value.object && value.object.root && Array.isArray(value.object.root.items)) {
        const items = value.object.root.items.filter(it => {
          try { return JSON.stringify(it).toLowerCase().includes(f); } catch { return false; }
        });
        return { ...value, object: { ...value.object, root: { ...value.object.root, items } }, filteredCount: items.length, originalCount: value.object.root.items.length, __filtered: true };
      }
      // Fallback: filter a top-level items array if present
      if (value && Array.isArray(value.items)) {
        const items = value.items.filter(it => {
          try { return JSON.stringify(it).toLowerCase().includes(f); } catch { return false; }
        });
        return { ...value, items, filteredCount: items.length, originalCount: value.items.length, __filtered: true };
      }
      const pass = JSON.stringify(value).toLowerCase().includes(f);
      return pass ? value : { __filteredOut: true };
    } catch {
      return value;
    }
  }, [filter, value]);

  const preview = useMemo(() => {
    try {
      const safe = JSON.parse(JSON.stringify(filteredValue ?? null, (_, node) => (
        Array.isArray(node) && node.length > MAX_ARRAY_ITEMS
          ? node.slice(0, MAX_ARRAY_ITEMS).concat([{ __truncated: true, originalLength: node.length }])
          : node
      )));
      if (Array.isArray(safe?.items)) return { data: safe.items };
      if (Array.isArray(safe?.object?.root?.items)) return { data: safe.object.root.items };
      return { data: safe };
    } catch (error) {
      return { error: error.message };
    }
  }, [filteredValue]);

  const filterUi = enableFilter ? (
    <div style={{ marginBottom: 6 }}>
      <AppInput
        size="sm"
        aria-label={filterPlaceholder}
        clearable
        type="text"
        placeholder={filterPlaceholder}
        value={filter}
        onValueChange={setFilter}
      />
      {filteredValue && filteredValue.__filtered && (
        <div style={{ fontSize: 10, opacity: 0.7, marginTop: 2 }}>
          Showing {filteredValue.filteredCount} / {filteredValue.originalCount} items
        </div>
      )}
      {filteredValue && filteredValue.__filteredOut && (
        <div style={{ fontSize: 10, opacity: 0.7, marginTop: 2 }}>
          No match for filter
        </div>
      )}
    </div>
  ) : null;

  return (
    <div className={className} style={style}>
      {filterUi}
      {preview.error ? (
        <p role="alert">Unable to render JSON: {preview.error}</p>
      ) : (
        <ul className="m-0 list-none p-0" aria-label="JSON response">
          <JsonNode label="root" path="root" value={preview.data} expanded={expanded} toggle={toggle} />
        </ul>
      )}
    </div>
  );
}
