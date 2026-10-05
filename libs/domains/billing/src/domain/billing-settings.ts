import {
  CANCELLATION_TIMINGS,
  DEFAULT_GRACE_PERIOD_DAYS,
  GRACE_EXPIRED_OUTCOMES,
  MAX_GRACE_PERIOD_DAYS,
  REFUND_POLICIES,
  URL_TEMPLATE_MAX_LENGTH,
} from './billing.constants.js';
import type { BillingSettingsInput, BillingSettingsState } from './billing.types.js';
import { BillingInvalidError } from './errors.js';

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
      gracePeriodDays: DEFAULT_GRACE_PERIOD_DAYS,
      onGraceExpired: 'DOWNGRADE_TO_DEFAULT',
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
    ] as const) {
      assertUrlTemplate(field, next[field]);
    }
    if (
      !Number.isInteger(next.gracePeriodDays) ||
      next.gracePeriodDays < 0 ||
      next.gracePeriodDays > MAX_GRACE_PERIOD_DAYS
    ) {
      throw new BillingInvalidError(`gracePeriodDays is between 0 and ${MAX_GRACE_PERIOD_DAYS}`);
    }
    assertOneOf('onGraceExpired', next.onGraceExpired, GRACE_EXPIRED_OUTCOMES);
    assertOneOf('refundPolicy', next.refundPolicy, REFUND_POLICIES);
    assertOneOf('cancellationTiming', next.cancellationTiming, CANCELLATION_TIMINGS);
    this.state = next;
  }

  toState(): BillingSettingsState {
    return { ...this.state };
  }
}

// Return URLs come from the instance, never from the caller: no open redirect.
function assertUrlTemplate(field: string, value: string | null): void {
  if (value === null) {
    return;
  }
  let url: URL | null = null;
  try {
    url = new URL(value.replaceAll('{', '').replaceAll('}', ''));
  } catch {
    url = null;
  }
  if (
    !url ||
    !['https:', 'http:'].includes(url.protocol) ||
    value.length > URL_TEMPLATE_MAX_LENGTH
  ) {
    throw new BillingInvalidError(`${field} must be an absolute http(s) URL`);
  }
}

function assertOneOf(field: string, value: string, allowed: readonly string[]): void {
  if (!allowed.includes(value)) {
    throw new BillingInvalidError(`${field} must be one of ${allowed.join(', ')}`);
  }
}
