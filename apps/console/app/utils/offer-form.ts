import {
  ALLOCATION_AMOUNT_MAX,
  CREDITS_UNIT,
  ENTITLEMENT_KEY_PATTERN,
  EXPIRATION_DAYS_MAX,
  LIMIT_MAX,
  MAX_ALLOCATIONS_PER_REVISION,
  MAX_ENTITLEMENTS_PER_REVISION,
  METER_KEY_PATTERN,
  METER_UNIT_PREFIX,
  OFFER_KEY_PATTERN,
  OFFER_NAME_MAX_LENGTH,
  UNLIMITED,
} from '~/console.constants';
import type {
  AllocationRow,
  CatalogOffer,
  CatalogRevision,
  GrantsForm,
  RevisionInput,
  EntitlementRow,
  EntitlementType,
  OfferForm,
  OfferInput,
} from '~/console.types';

export const emptyEntitlement = (): EntitlementRow => ({
  key: '',
  type: 'limit',
  mode: 'SET',
  value: '',
});
export const emptyAllocation = (): AllocationRow => ({
  unit: CREDITS_UNIT,
  amount: '',
  cadence: 'month',
  expiration: 'end_of_period',
  days: '',
});

// A whole number typed in a field, between its bounds; NaN otherwise.
function whole(value: string, min: number, max: number): number {
  const number = /^\d+$/.test(value.trim()) ? Number(value.trim()) : Number.NaN;
  return number >= min && number <= max ? number : Number.NaN;
}

export const isMeterUnit = (unit: string) =>
  unit.startsWith(METER_UNIT_PREFIX) &&
  METER_KEY_PATTERN.test(unit.slice(METER_UNIT_PREFIX.length));
export const isCredits = (unit: string) => unit.trim() === CREDITS_UNIT;

// The type each entitlement key already has in the catalog: a key keeps its type.
export function knownEntitlementTypes(
  offers: readonly CatalogOffer[],
): Map<string, EntitlementType> {
  return new Map(
    offers.flatMap((offer) =>
      offer.revisions.flatMap((revision) =>
        revision.entitlements.map((grant) => [grant.key, grant.type] as const),
      ),
    ),
  );
}

function entitlementProblem(row: EntitlementRow, known: Map<string, EntitlementType>): boolean {
  const key = row.key.trim();
  if (!ENTITLEMENT_KEY_PATTERN.test(key) || (known.has(key) && known.get(key) !== row.type)) {
    return true;
  }
  if (row.type === 'boolean' || row.mode === 'UNLIMITED') {
    return false;
  }
  return Number.isNaN(whole(row.value, row.mode === 'SET' ? 0 : 1, LIMIT_MAX));
}

function allocationProblem(row: AllocationRow): boolean {
  const unit = row.unit.trim();
  if (
    (!isCredits(unit) && !isMeterUnit(unit)) ||
    Number.isNaN(whole(row.amount, 1, ALLOCATION_AMOUNT_MAX))
  ) {
    return true;
  }
  if (!isCredits(unit)) {
    return row.cadence === 'once';
  }
  if (row.expiration === 'end_of_period' && row.cadence === 'once') {
    return true;
  }
  return row.expiration === 'after' && Number.isNaN(whole(row.days, 1, EXPIRATION_DAYS_MAX));
}

// What the API would refuse of a revision's grants (libs/domains/catalog, offer-revision.ts), by
// row: `entitlement-<i>`, `allocation-<i>`, or `grants` when there are too many.
export function grantProblems(form: GrantsForm, known: Map<string, EntitlementType>): string[] {
  const keys = form.entitlements.map((row) => row.key.trim());
  const units = form.allocations.map((row) => `${row.unit.trim()}:${row.cadence}`);
  return [
    ...form.entitlements.flatMap((row, index) =>
      entitlementProblem(row, known) || keys.indexOf(keys[index]!) !== index
        ? [`entitlement-${index}`]
        : [],
    ),
    ...form.allocations.flatMap((row, index) =>
      allocationProblem(row) || units.indexOf(units[index]!) !== index
        ? [`allocation-${index}`]
        : [],
    ),
    ...(form.entitlements.length > MAX_ENTITLEMENTS_PER_REVISION ||
    form.allocations.length > MAX_ALLOCATIONS_PER_REVISION
      ? ['grants']
      : []),
  ];
}

// What the API would refuse of a new offer (libs/domains/catalog, offer.ts), by field: `key`,
// `name`, then its grants'.
export function offerProblems(form: OfferForm, known: Map<string, EntitlementType>): string[] {
  const name = form.name.trim();
  return [
    ...(OFFER_KEY_PATTERN.test(form.key.trim()) ? [] : ['key']),
    ...(name && name.length <= OFFER_NAME_MAX_LENGTH ? [] : ['name']),
    ...grantProblems(form, known),
  ];
}

export function grantsInput(form: GrantsForm): RevisionInput {
  return {
    entitlements: form.entitlements.map((row) => {
      const key = row.key.trim();
      if (row.type === 'boolean') {
        return { key, type: row.type, mode: 'SET', value: row.value === 'true' };
      }
      return row.mode === 'UNLIMITED'
        ? { key, type: row.type, mode: 'SET', value: UNLIMITED }
        : { key, type: row.type, mode: row.mode, value: Number(row.value.trim()) };
    }),
    allocations: form.allocations.map((row) => {
      const credits = isCredits(row.unit);
      return {
        unit: row.unit.trim(),
        amount: Number(row.amount.trim()),
        cadence: row.cadence,
        expiration: credits ? row.expiration : null,
        expirationDays: credits && row.expiration === 'after' ? Number(row.days.trim()) : null,
      };
    }),
  };
}

export function offerInput(form: OfferForm): OfferInput {
  return {
    key: form.key.trim(),
    name: form.name.trim(),
    kind: form.kind,
    groupKey: form.group || null,
    ...grantsInput(form),
  };
}

// A revision's grants as rows to edit: what the next revision starts from.
export function grantsForm(revision: CatalogRevision): GrantsForm {
  return {
    entitlements: revision.entitlements.map((grant) => ({
      key: grant.key,
      type: grant.type,
      mode: grant.value === UNLIMITED ? 'UNLIMITED' : grant.mode,
      value:
        typeof grant.value === 'boolean' || grant.value === UNLIMITED
          ? String(grant.value === true)
          : String(grant.value),
    })),
    allocations: revision.allocations.map((grant) => ({
      unit: grant.unit,
      amount: String(grant.amount),
      cadence: grant.cadence,
      expiration: grant.expiration ?? 'end_of_period',
      days: grant.expirationDays === null ? '' : String(grant.expirationDays),
    })),
  };
}
