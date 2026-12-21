/**
 * Stellar assets use 7 decimals. Prices are held as integer strings in atomic
 * units ("micro") to stay exact — never floats.
 */

export const ASSET_DECIMALS = 7;
const SCALE = 10n ** BigInt(ASSET_DECIMALS);

/** "0.02" → "200000" (atomic units, 7 decimals). Throws on negative / >7 decimals. */
export function decimalToMicro(amount: string | number): string {
  const s = typeof amount === 'number' ? formatNumber(amount) : amount.trim();
  if (!/^\d+(\.\d+)?$/.test(s)) throw new Error(`invalid decimal amount: ${amount}`);
  const [whole, frac = ''] = s.split('.');
  if (frac.length > ASSET_DECIMALS) throw new Error(`too many decimals: ${amount}`);
  const micro = BigInt(whole!) * SCALE + BigInt(frac.padEnd(ASSET_DECIMALS, '0') || '0');
  return micro.toString();
}

/** "200000" → "0.02" (trims trailing zeros, keeps at least "0"). */
export function microToDecimal(micro: string | bigint): string {
  const n = typeof micro === 'bigint' ? micro : BigInt(micro);
  if (n < 0n) return `-${microToDecimal(-n)}`;
  const whole = n / SCALE;
  const frac = (n % SCALE).toString().padStart(ASSET_DECIMALS, '0').replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : whole.toString();
}

/** "20000" → "$0.002" (up to 5 decimals, min 2). */
export function formatUsd(micro: string | bigint, maxFractionDigits = 5): string {
  const d = microToDecimal(micro);
  const [w, f = ''] = d.split('.');
  const trimmed = f.slice(0, maxFractionDigits).padEnd(2, '0').replace(/(?<=\d{2})0+$/, '');
  return `$${w}.${trimmed}`;
}

/** "20000" (1 unit = 1 "cent-ish") helper for UI: 1 micro = 1e-7 USD. */
export function microToUsdNumber(micro: string | bigint): number {
  const n = typeof micro === 'bigint' ? micro : BigInt(micro);
  return Number(n) / 1e7;
}

/** Sum of micro amounts as bigint, serialized as string. */
export function sumMicro(values: Array<string | bigint>): string {
  return values.reduce<bigint>((acc, v) => acc + (typeof v === 'bigint' ? v : BigInt(v)), 0n).toString();
}

function formatNumber(n: number): string {
  if (!Number.isFinite(n) || n < 0) throw new Error(`invalid amount: ${n}`);
  // avoid scientific notation for small values
  return n.toFixed(ASSET_DECIMALS).replace(/\.?0+$/, '') || '0';
}
