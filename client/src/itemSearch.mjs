/**
 * Return the complete set of items matching the active selector.
 * A selected type intentionally takes precedence over a text query.
 */
export function filterItems(items, query, filterType) {
  const source = Array.isArray(items) ? items : [];
  const selectedType = typeof filterType === 'string' ? filterType.trim() : '';

  if (selectedType) {
    return source.filter((item) => (
      typeof item?.type === 'string' && item.type.trim() === selectedType
    ));
  }

  const normalizedQuery = typeof query === 'string' ? query.trim().toLowerCase() : '';
  if (!normalizedQuery) return source;

  return source.filter((item) => (
    typeof item?.name === 'string' && item.name.toLowerCase().startsWith(normalizedQuery)
  ));
}
