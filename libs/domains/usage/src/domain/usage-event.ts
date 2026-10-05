import {
  EXTERNAL_ID_MAX_LENGTH,
  MAX_EVENT_ITEMS,
  METADATA_MAX_BYTES,
  QUANTITY_MAX,
} from './usage.constants.js';
import type { RatedItem, UsageEventState, UsageItemInput } from './usage.types.js';
import { UnknownMeterError, UsageInvalidError } from './errors.js';
import { assertDimensions } from './dimensions.js';
import { addMicro, costMicro, toMicro } from './micro.js';
import type { PricingVersion } from './pricing-version.js';

// Consumption reported by a usage source, rated with the pricing version in force. Always
// recorded: the consumption already happened.
export class UsageEvent {
  private constructor(private readonly state: UsageEventState) {}

  static record(input: {
    id: string;
    organizationId: string;
    source: string;
    externalId: string;
    projectId: string | null;
    occurredAt: Date;
    items: UsageItemInput[];
    metadata: Record<string, unknown>;
    payloadHash: string;
    reservationId: string | null;
    pricing: PricingVersion | null;
    activeMeters: Set<string>;
    now: Date;
  }): UsageEvent {
    const externalId = input.externalId.trim();
    if (externalId.length === 0 || externalId.length > EXTERNAL_ID_MAX_LENGTH) {
      throw new UsageInvalidError(
        `id must contain between 1 and ${EXTERNAL_ID_MAX_LENGTH} characters`,
      );
    }
    if (input.items.length === 0 || input.items.length > MAX_EVENT_ITEMS) {
      throw new UsageInvalidError(`An event has between 1 and ${MAX_EVENT_ITEMS} items`);
    }
    if (new TextEncoder().encode(JSON.stringify(input.metadata)).length > METADATA_MAX_BYTES) {
      throw new UsageInvalidError(`metadata must stay under ${METADATA_MAX_BYTES} bytes`);
    }
    const items: RatedItem[] = input.items.map((item) => {
      if (!input.activeMeters.has(item.meter)) {
        throw new UnknownMeterError(item.meter);
      }
      if (item.quantity < 0 || item.quantity > QUANTITY_MAX) {
        throw new UsageInvalidError(`quantity must be between 0 and ${QUANTITY_MAX}`);
      }
      const dimensions = assertDimensions(item.dimensions);
      const quantityMicro = toMicro(item.quantity, 'quantity');
      const rule = input.pricing?.rateFor(item.meter, dimensions) ?? null;
      return {
        meter: item.meter,
        quantityMicro,
        dimensions,
        rateMicro: rule?.rateMicro ?? null,
        costMicro: rule ? costMicro(quantityMicro, rule.rateMicro) : 0,
      };
    });
    const total = items.reduce(
      (sum, item) => addMicro(sum, item.costMicro, 'The cost of the event'),
      0,
    );
    return new UsageEvent({
      id: input.id,
      organizationId: input.organizationId,
      source: input.source,
      externalId,
      projectId: input.projectId,
      occurredAt: input.occurredAt,
      items,
      pricingVersion: input.pricing?.number ?? null,
      costMicro: total,
      payloadHash: input.payloadHash,
      metadata: input.metadata,
      reservationId: input.reservationId,
      recordedAt: input.now,
    });
  }

  static restore(state: UsageEventState): UsageEvent {
    return new UsageEvent(structuredClone(state));
  }

  get id(): string {
    return this.state.id;
  }

  get organizationId(): string {
    return this.state.organizationId;
  }

  get payloadHash(): string {
    return this.state.payloadHash;
  }

  get costMicro(): number {
    return this.state.costMicro;
  }

  get occurredAt(): Date {
    return this.state.occurredAt;
  }

  toState(): UsageEventState {
    return structuredClone(this.state);
  }
}
