/** Convert a decimal amount (e.g. 12.5) to integer cents. All balance math runs on cents. */
export function toCents(amount: number): number {
  return Math.round(amount * 100);
}

/** Parse user input like "12.50" or "12,50" into a positive amount, or null if invalid. */
export function parseAmount(input: string): number | null {
  const normalized = input.trim().replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const value = Number.parseFloat(normalized);
  return Number.isFinite(value) && value > 0 ? value : null;
}

export function formatCents(cents: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
    }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency}`;
  }
}

/**
 * Split a total into `count` shares that always add up exactly to the total:
 * everyone gets the floor amount and the leftover cents go one-by-one to the
 * first shares.
 */
export function splitEqualCents(totalCents: number, count: number): number[] {
  if (count <= 0) return [];
  const base = Math.floor(totalCents / count);
  const remainder = totalCents - base * count;
  return Array.from({ length: count }, (_, i) => base + (i < remainder ? 1 : 0));
}
