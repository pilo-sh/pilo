import { BILLING_PROVIDER_NAMES, PAYMENT_WEBHOOK_PREFIX } from '~/console.constants';
import type { AdapterCheck, BillingAdapter } from '~/console.types';

// A payment provider's name, or its id when the console does not know it.
export function billingProviderName(provider: string): string {
  return BILLING_PROVIDER_NAMES[provider] ?? provider;
}

// Where a connection receives its provider's events: on this instance's own address, the one the
// console is served from.
export function paymentWebhookUrl(origin: string, path: string): string {
  return `${origin}${path}`;
}

export function paymentWebhookPath(provider: string, key: string): string {
  return `${PAYMENT_WEBHOOK_PREFIX}/${provider}/${key}`;
}

// An adapter's checklist, in order: each line is reached once the previous one is done. Payments
// can be connected once the adapter is compatible.
export function adapterChecks(adapter: BillingAdapter, connected: boolean): AdapterCheck[] {
  const deployed = adapter.configured;
  const reachable = deployed && adapter.reachable;
  const compatible = reachable && adapter.compatible;
  return [
    {
      id: 'deployed',
      state: deployed ? 'done' : 'failed',
      hint: deployed ? 'deployed.done' : 'deployed.failed',
    },
    {
      id: 'reachable',
      state: reachable ? 'done' : deployed ? 'failed' : 'pending',
      hint: reachable ? 'reachable.done' : deployed ? 'reachable.failed' : 'reachable.pending',
    },
    {
      id: 'compatible',
      state: compatible ? 'done' : reachable ? 'failed' : 'pending',
      hint: compatible ? 'compatible.done' : reachable ? 'compatible.failed' : 'compatible.pending',
    },
    {
      id: 'connected',
      state: connected ? 'done' : 'pending',
      hint: connected ? 'connected.done' : compatible ? 'connected.ready' : 'connected.pending',
    },
  ];
}

// Whether a return address template is one the API takes (libs/domains/billing,
// assertUrlTemplate): an absolute http(s) URL once its `{…}` placeholders are left out.
export function isBillingUrl(value: string, maxLength: number): boolean {
  if (value.length > maxLength) {
    return false;
  }
  try {
    const url = new URL(value.replaceAll('{', '').replaceAll('}', ''));
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}
