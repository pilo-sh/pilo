<script setup lang="ts">
import { CreditCard } from '@lucide/vue';
import { Button } from '~/components/trame/ui/button';
import { BILLING_PROVIDER_NAMES, STATUS_TONE_CLASSES } from '~/console.constants';

// The Payments screen's provider tab. Connected: the provider account, its webhook address and
// « Switch account ». Otherwise, each provider Platform ships with « Connect ». Owners and admins
// connect; a read-only admin sees the state.
const { t } = useI18n();
const host = useBlockHost();
const { provider, refresh } = usePayments();
const { copied, copy } = useClipboard();
onMounted(() => void refresh());

const NuxtLink = resolveComponent('NuxtLink');
const connected = computed(() => (provider.value?.configured ? provider.value : undefined));
const providers = Object.keys(BILLING_PROVIDER_NAMES);
const connectHref = (name: string) => {
  const to = host.href('paymentConnect');
  return to && `${to}?provider=${encodeURIComponent(name)}`;
};
const webhookUrl = computed(() =>
  connected.value?.webhookPath
    ? paymentWebhookUrl(window.location.origin, connected.value.webhookPath)
    : '',
);
const tone = STATUS_TONE_CLASSES.success;
</script>

<template>
  <div class="flex w-full max-w-240 flex-col gap-5.5">
    <PaymentsHeader />

    <template v-if="provider">
      <template v-if="connected?.provider">
        <section
          class="flex flex-col gap-3.5 rounded-card border border-border bg-card p-4.5"
          aria-labelledby="payment-provider-title"
        >
          <div class="flex flex-wrap items-start gap-3">
            <span
              class="grid size-9 shrink-0 place-items-center rounded-control bg-muted"
              aria-hidden="true"
            >
              <CreditCard class="size-4.5" />
            </span>
            <div class="flex min-w-0 flex-1 flex-col gap-0.5">
              <div class="flex flex-wrap items-center gap-2">
                <h2 id="payment-provider-title" class="text-[13px] leading-normal font-semibold">
                  {{ billingProviderName(connected.provider) }}
                </h2>
                <span
                  class="inline-flex items-center gap-1.5 rounded-pill px-2 py-0.5 text-xs leading-[1.45] font-medium"
                  :class="tone.pill"
                >
                  <span class="size-1.5 rounded-pill" :class="tone.dot" />
                  {{ t('payments.connected') }}
                </span>
              </div>
              <p v-if="connected.mode" class="text-xs leading-[1.45] text-muted-foreground">
                {{
                  t(`payments.modes.${connected.mode}`, {
                    provider: billingProviderName(connected.provider),
                  })
                }}
              </p>
            </div>
            <Button v-if="connectHref(connected.provider)" as-child variant="outline">
              <NuxtLink :to="connectHref(connected.provider)">{{ t('payments.switch') }}</NuxtLink>
            </Button>
          </div>
          <dl
            class="grid grid-cols-1 gap-x-6 gap-y-2.5 border-t border-border pt-3.5 text-[13px] leading-normal sm:grid-cols-[10rem_1fr]"
          >
            <dt class="text-xs leading-[1.45] text-muted-foreground sm:pt-px">
              {{ t('payments.connection') }}
            </dt>
            <dd class="font-mono text-xs break-all">{{ connected.key }}</dd>
            <template v-if="connected.externalAccountId">
              <dt class="text-xs leading-[1.45] text-muted-foreground sm:pt-px">
                {{ t('payments.account', { provider: billingProviderName(connected.provider) }) }}
              </dt>
              <dd class="font-mono text-xs break-all">{{ connected.externalAccountId }}</dd>
            </template>
            <dt class="text-xs leading-[1.45] text-muted-foreground sm:pt-1.5">
              {{ t('payments.webhook') }}
            </dt>
            <dd class="flex items-center gap-2">
              <span class="min-w-0 flex-1 font-mono text-xs break-all">{{ webhookUrl }}</span>
              <Button type="button" variant="ghost" size="sm" @click="copy(webhookUrl)">
                {{ t(copied ? 'payments.copied' : 'payments.copy') }}
              </Button>
            </dd>
            <dt class="text-xs leading-[1.45] text-muted-foreground sm:pt-px">
              {{ t('payments.secrets') }}
            </dt>
            <dd class="text-xs leading-[1.45] text-muted-foreground">
              {{ t('payments.secretsStored') }}
            </dd>
          </dl>
        </section>
        <p class="text-xs leading-[1.45] text-muted-foreground">{{ t('payments.switchNote') }}</p>
      </template>

      <template v-else>
        <section
          v-for="name in providers"
          :key="name"
          class="flex flex-col gap-3.5 rounded-card border border-border bg-card p-4.5"
          :aria-labelledby="`payment-provider-${name}`"
        >
          <div class="flex flex-wrap items-center gap-3">
            <span
              class="grid size-9 shrink-0 place-items-center rounded-control bg-muted"
              aria-hidden="true"
            >
              <CreditCard class="size-4.5" />
            </span>
            <div class="flex min-w-0 flex-1 flex-col gap-0.5">
              <h2 :id="`payment-provider-${name}`" class="text-[13px] leading-normal font-semibold">
                {{ billingProviderName(name) }}
              </h2>
              <p class="text-xs leading-[1.45] text-muted-foreground">
                {{ t('payments.notConnected') }}
              </p>
            </div>
            <Button v-if="connectHref(name)" as-child>
              <NuxtLink :to="connectHref(name)">
                {{ t('payments.connect', { provider: billingProviderName(name) }) }}
              </NuxtLink>
            </Button>
          </div>
        </section>
      </template>
    </template>
  </div>
</template>
