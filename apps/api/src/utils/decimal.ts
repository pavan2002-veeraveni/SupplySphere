/**
 * Fixed-scale decimal helpers using BigInt scaled by 10^4 (for 4-decimal quantities)
 * and 10^2 (for 2-decimal currency) to eliminate binary floating-point drift.
 */

const SCALE_4 = 10_000n;
const SCALE_2 = 100n;

function toScaledBigInt(value: string | number, decimals: 2 | 4): bigint {
  const str = typeof value === 'number' ? value.toFixed(decimals) : String(value).trim();
  const negative = str.startsWith('-');
  const unsigned = negative ? str.slice(1) : str;
  const [wholePart = '0', fracPart = ''] = unsigned.split('.');
  const paddedFrac = (fracPart + '0'.repeat(decimals)).slice(0, decimals);
  const combined = BigInt(wholePart || '0') * (decimals === 4 ? SCALE_4 : SCALE_2) + BigInt(paddedFrac || '0');
  return negative ? -combined : combined;
}

function fromScaledBigInt(scaled: bigint, decimals: 2 | 4): number {
  const factor = decimals === 4 ? 10_000 : 100;
  return Number(scaled) / factor;
}

export function addQty(a: number | string, b: number | string): number {
  return fromScaledBigInt(toScaledBigInt(a, 4) + toScaledBigInt(b, 4), 4);
}

export function subQty(a: number | string, b: number | string): number {
  return fromScaledBigInt(toScaledBigInt(a, 4) - toScaledBigInt(b, 4), 4);
}

export function mulQty(a: number | string, b: number | string): number {
  const sa = toScaledBigInt(a, 4);
  const sb = toScaledBigInt(b, 4);
  return fromScaledBigInt((sa * sb) / SCALE_4, 4);
}

export function addMoney(a: number | string, b: number | string): number {
  return fromScaledBigInt(toScaledBigInt(a, 2) + toScaledBigInt(b, 2), 2);
}

export function calcLineTotal(qty: number | string, unitPrice: number | string): number {
  const sq = toScaledBigInt(qty, 4);
  const sp = toScaledBigInt(unitPrice, 4);
  // (qty * unitPrice) scaled at 10^8 -> divide by 10^6 to get cents (10^2)
  const cents = (sq * sp + 500_000n) / 1_000_000n;
  return fromScaledBigInt(cents, 2);
}

export function toFixedQty(val: number | string): string {
  return fromScaledBigInt(toScaledBigInt(val, 4), 4).toFixed(4);
}

export function toFixedMoney(val: number | string): string {
  return fromScaledBigInt(toScaledBigInt(val, 2), 2).toFixed(2);
}
