export function formatMoney(amountMinor: number, currency = 'INR'): string {
  try {
    const locale = currency === 'INR' ? 'en-IN' : undefined;
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
    }).format(amountMinor / 100);
  } catch {
    return `${currency} ${(amountMinor / 100).toFixed(2)}`;
  }
}

export function parseMajorToMinor(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num * 100);
}

export function moveItem<T>(list: T[], fromIndex: number, toIndex: number): T[] {
  if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0) return list;
  const copy = [...list];
  const [moved] = copy.splice(fromIndex, 1);
  if (moved === undefined) return list;
  copy.splice(toIndex, 0, moved);
  return copy;
}
