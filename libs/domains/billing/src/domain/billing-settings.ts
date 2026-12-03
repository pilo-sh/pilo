import {
  CANCELLATION_TIMINGS,
  DEFAULT_GRACE_PERIOD_DAYS,
  MAX_GRACE_PERIOD_DAYS,
  CHECKOUT_LINK_TOKEN_PLACEHOLDER,
  REFUND_POLICIES,
} from './billing.constants.js';
import type { BillingSettingsInput, BillingSettingsState } from './billing.types.js';
import { BillingInvalidError } from './errors.js';
import { assertUrlTemplate } from './url-template.js';

// The instance's billing policies: return URLs and what happens after payment failures,
// refunds and cancellations. Platform imposes none (ADR-009 § 7). Settings left out keep
// their value.
export class BillingSettings {
  private constructor(private state: BillingSettingsState) {}

  static initial(): BillingSettings {
    return new BillingSettings({
      successUrlTemplate: null,
      cancelUrlTemplate: null,
      portalReturnUrlTemplate: null,
      checkoutLinkUrlTemplate: null,
      gracePeriodDays: DEFAULT_GRACE_PERIOD_DAYS,
      refundPolicy: 'FULL_REFUND_REFUNDS_PURCHASE',
      cancellationTiming: 'END_OF_PERIOD',
      updatedAt: null,
    });
  }

  static restore(state: BillingSettingsState): BillingSettings {
    return new BillingSettings({ ...state });
  }

  change(input: BillingSettingsInput, now: Date): void {
    const defined = Object.fromEntries(
      Object.entries(input).filter(([, value]) => value !== undefined),
    ) as BillingSettingsInput;
    const next: BillingSettingsState = { ...this.state, ...defined, updatedAt: now };
    for (const field of [
      'successUrlTemplate',
      'cancelUrlTemplate',
      'portalReturnUrlTemplate',
      'checkoutLinkUrlTemplate',
    ] as const) {
      assertUrlTemplate(field, next[field]);
    }
    if (
      next.checkoutLinkUrlTemplate !== null &&
      !next.checkoutLinkUrlTemplate.includes(CHECKOUT_LINK_TOKEN_PLACEHOLDER)
    ) {
      throw new BillingInvalidError(
        `checkoutLinkUrlTemplate must contain ${CHECKOUT_LINK_TOKEN_PLACEHOLDER}`,
      );
    }
    if (
      !Number.isInteger(next.gracePeriodDays) ||
      next.gracePeriodDays < 0 ||
      next.gracePeriodDays > MAX_GRACE_PERIOD_DAYS
    ) {
      throw new BillingInvalidError(`gracePeriodDays is between 0 and ${MAX_GRACE_PERIOD_DAYS}`);
    }
    assertOneOf('refundPolicy', next.refundPolicy, REFUND_POLICIES);
    assertOneOf('cancellationTiming', next.cancellationTiming, CANCELLATION_TIMINGS);
    this.state = next;
  }

  toState(): BillingSettingsState {
    return { ...this.state };
  }
}

function assertOneOf(field: string, value: string, allowed: readonly string[]): void {
  if (!allowed.includes(value)) {
    throw new BillingInvalidError(`${field} must be one of ${allowed.join(', ')}`);
  }
}
