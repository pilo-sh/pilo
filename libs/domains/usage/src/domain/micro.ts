import { MICRO, MICRO_DIGITS } from './usage.constants.js';
import { CreditLimitExceededError, UsageInvalidError } from './errors.js';

// A decimal with at most 6 decimals, as an integer of millionths.
export function toMicro(value: number, field: string): number {
  const micro = Math.round(value * MICRO);
  if (
    !Number.isFinite(value) ||
    Math.abs(value * MICRO - micro) > 1e-6 * Math.max(1, Math.abs(micro))
  ) {
    throw new UsageInvalidError(`${field} has at most ${MICRO_DIGITS} decimals`);
  }
  if (!Number.isSafeInteger(micro)) {
    throw new UsageInvalidError(`${field} is too large`);
  }
  return micro;
}

export function fromMicro(micro: number): number {
  return micro / MICRO;
}

// quantity × rate, both in millionths, rounded up to the micro-credit: exact with BigInt.
export function costMicro(quantityMicro: number, rateMicro: number): number {
  const product = BigInt(quantityMicro) * BigInt(rateMicro);
  const divisor = BigInt(MICRO);
  const cost = product / divisor + (product % divisor === 0n ? 0n : 1n);
  if (cost > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new CreditLimitExceededError('The cost of an event line');
  }
  return Number(cost);
}

// Guards every result of arithmetic on micro-credits: inputs may each be valid while their sum
// is not.
export function assertSafeMicro(value: number, what: string): number {
  if (!Number.isSafeInteger(value)) {
    throw new CreditLimitExceededError(what);
  }
  return value;
}

export function addMicro(a: number, b: number, what: string): number {
  return assertSafeMicro(a + b, what);
}
