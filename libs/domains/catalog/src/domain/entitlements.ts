import { UNLIMITED } from './catalog.constants.js';
import type { EntitlementGrant, EntitlementValue } from './catalog.types.js';

function moreGenerous(a: EntitlementValue, b: EntitlementValue): EntitlementValue {
  if (a === UNLIMITED || b === UNLIMITED) {
    return UNLIMITED;
  }
  return Math.max(Number(a), Number(b));
}

// Effective entitlements of an organization from the grants of its active products, each
// counted `quantity` times (docs/CATALOG.md → Droits):
// 1. boolean: true when at least one SET true;
// 2. limit: the most generous SET (unlimited wins), 0 without SET, plus every INCREMENT;
// 3. keys absent from every product are not returned.
export function effectiveEntitlements(
  grants: { grant: EntitlementGrant; quantity: number }[],
): Record<string, EntitlementValue> {
  const result: Record<string, EntitlementValue> = {};
  const byKey = new Map<string, typeof grants>();
  for (const entry of grants) {
    byKey.set(entry.grant.key, [...(byKey.get(entry.grant.key) ?? []), entry]);
  }
  for (const [key, entries] of byKey) {
    const type = entries[0]!.grant.type;
    if (type === 'boolean') {
      result[key] = entries.some(({ grant }) => grant.mode === 'SET' && grant.value === true);
      continue;
    }
    let value: EntitlementValue = 0;
    for (const entry of entries.filter((candidate) => candidate.grant.mode === 'SET')) {
      value = moreGenerous(value, entry.grant.value);
    }
    for (const entry of entries.filter((candidate) => candidate.grant.mode === 'INCREMENT')) {
      value =
        value === UNLIMITED
          ? UNLIMITED
          : Number(value) + Number(entry.grant.value) * entry.quantity;
    }
    result[key] = value;
  }
  return result;
}
