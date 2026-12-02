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
  UNLIMITED,
} from './catalog.constants.js';
import type {
  AllocationDefinition,
  EntitlementGrant,
  EntitlementType,
  ProductRevisionState,
} from './catalog.types.js';
import { CatalogInvalidError } from './errors.js';

function assertEntitlement(grant: EntitlementGrant): EntitlementGrant {
  if (!ENTITLEMENT_KEY_PATTERN.test(grant.key)) {
    throw new CatalogInvalidError(`Invalid entitlement key "${grant.key}"`);
  }
  if (grant.type === 'boolean') {
    if (grant.mode !== 'SET' || typeof grant.value !== 'boolean') {
      throw new CatalogInvalidError(`${grant.key}: a boolean entitlement is SET to true or false`);
    }
    return grant;
  }
  const valid =
    grant.mode === 'SET'
      ? grant.value === UNLIMITED || (Number.isInteger(grant.value) && Number(grant.value) >= 0)
      : Number.isInteger(grant.value) && Number(grant.value) > 0;
  if (!valid || (typeof grant.value === 'number' && grant.value > LIMIT_MAX)) {
    throw new CatalogInvalidError(
      `${grant.key}: a limit is SET to a whole number or "unlimited", or INCREMENTed by a positive whole number`,
    );
  }
  return grant;
}

function assertAllocation(allocation: AllocationDefinition): AllocationDefinition {
  const isCredits = allocation.unit === CREDITS_UNIT;
  const isMeter =
    allocation.unit.startsWith(METER_UNIT_PREFIX) &&
    METER_KEY_PATTERN.test(allocation.unit.slice(METER_UNIT_PREFIX.length));
  if (!isCredits && !isMeter) {
    throw new CatalogInvalidError(
      `Invalid allocation unit "${allocation.unit}": credits or meter:<key>`,
    );
  }
  if (
    !Number.isInteger(allocation.amount) ||
    allocation.amount <= 0 ||
    allocation.amount > ALLOCATION_AMOUNT_MAX
  ) {
    throw new CatalogInvalidError(`${allocation.unit}: amount must be a positive whole number`);
  }
  if (!isCredits) {
    if (allocation.expiration !== null || allocation.expirationDays !== null) {
      throw new CatalogInvalidError(`${allocation.unit}: included meter quantities do not expire`);
    }
    if (allocation.cadence === 'once') {
      throw new CatalogInvalidError(`${allocation.unit}: included meter quantities are periodic`);
    }
    return allocation;
  }
  if (allocation.expiration === null) {
    throw new CatalogInvalidError('credits: expiration is required');
  }
  if (allocation.expiration === 'end_of_period' && allocation.cadence === 'once') {
    throw new CatalogInvalidError('credits: one-time credits have no period to end with');
  }
  const daysValid =
    allocation.expiration === 'after'
      ? Number.isInteger(allocation.expirationDays) &&
        Number(allocation.expirationDays) > 0 &&
        Number(allocation.expirationDays) <= EXPIRATION_DAYS_MAX
      : allocation.expirationDays === null;
  if (!daysValid) {
    throw new CatalogInvalidError('credits: expirationDays is required with "after" only');
  }
  return allocation;
}

// What a product grants, frozen: changing a product creates a new revision, and existing
// customers keep theirs until migrated explicitly.
export class ProductRevision {
  private constructor(private readonly state: ProductRevisionState) {}

  static create(input: {
    id: string;
    productId: string;
    number: number;
    entitlements: EntitlementGrant[];
    allocations: AllocationDefinition[];
    // Types of the keys already used in the catalog: a key keeps its type.
    knownTypes: Map<string, EntitlementType>;
    now: Date;
  }): ProductRevision {
    if (input.entitlements.length > MAX_ENTITLEMENTS_PER_REVISION) {
      throw new CatalogInvalidError(`At most ${MAX_ENTITLEMENTS_PER_REVISION} entitlements`);
    }
    if (input.allocations.length > MAX_ALLOCATIONS_PER_REVISION) {
      throw new CatalogInvalidError(`At most ${MAX_ALLOCATIONS_PER_REVISION} allocations`);
    }
    const keys = input.entitlements.map((grant) => grant.key);
    if (new Set(keys).size !== keys.length) {
      throw new CatalogInvalidError('An entitlement key appears once per revision');
    }
    for (const grant of input.entitlements) {
      const known = input.knownTypes.get(grant.key);
      if (known !== undefined && known !== grant.type) {
        throw new CatalogInvalidError(`${grant.key} is a ${known} entitlement in the catalog`);
      }
    }
    const units = input.allocations.map((allocation) => `${allocation.unit}:${allocation.cadence}`);
    if (new Set(units).size !== units.length) {
      throw new CatalogInvalidError('An allocation unit appears once per cadence and revision');
    }
    return new ProductRevision({
      id: input.id,
      productId: input.productId,
      number: input.number,
      entitlements: input.entitlements.map(assertEntitlement),
      allocations: input.allocations.map(assertAllocation),
      createdAt: input.now,
    });
  }

  static restore(state: ProductRevisionState): ProductRevision {
    return new ProductRevision(structuredClone(state));
  }

  get id(): string {
    return this.state.id;
  }

  get productId(): string {
    return this.state.productId;
  }

  get number(): number {
    return this.state.number;
  }

  get entitlements(): EntitlementGrant[] {
    return structuredClone(this.state.entitlements);
  }

  get allocations(): AllocationDefinition[] {
    return structuredClone(this.state.allocations);
  }

  toState(): ProductRevisionState {
    return structuredClone(this.state);
  }
}
