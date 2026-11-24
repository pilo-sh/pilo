<script setup lang="ts">
import { CreditCard } from '@lucide/vue';
import { Button } from '~/components/trame/ui/button';
import { PAYMENT_TABS, STATUS_TONE_CLASSES } from '~/console.constants';

// The Payments screen's provider tab. Connected: the provider account, its webhook address and
// « Switch account » (while its adapter is compatible). Otherwise, per adapter Pilo deployed: its checklist, and « Connect » once it
// is compatible. Owners and admins connect; a read-only admin sees the state.
const { t } = useI18n();
const host = useBlockHost();
const { provider, adapters, refresh } = usePayments();
const { copied, copy } = useClipboard();
onMounted(() => void refresh());

const NuxtLink = resolveComponent('NuxtLink');
const connected = computed(() => (provider.value?.configured ? provider.value : undefined));
const activeAdapter = computed(() =>
  adapters.value?.find((adapter) => adapter.provider === connected.value?.provider),
);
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
    <ConsolePageHeader :title="t('payments.title')" :lead="t('payments.lead')" />
    <ConsoleTabs :tabs="PAYMENT_TABS" prefix="payments.tabs" :label="t('payments.title')" />

    <template v-if="provider && adapters">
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
            <Button
              v-if="activeAdapter?.compatible && connectHref(connected.provider)"
              as-child
              variant="outline"
            >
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
          <template v-if="activeAdapter && !activeAdapter.compatible">
            <p
              role="status"
              class="rounded-control border border-warning-border bg-warning-soft px-3 py-2 text-xs leading-[1.45] text-warning-foreground"
            >
              {{ t('payments.adapterDown') }}
            </p>
            <AdapterChecklist :adapter="activeAdapter" :connected="true" />
          </template>
        </section>
        <p class="text-xs leading-[1.45] text-muted-foreground">{{ t('payments.switchNote') }}</p>
      </template>

      <template v-else-if="adapters.length">
        <section
          v-for="adapter in adapters"
          :key="adapter.provider"
          class="flex flex-col gap-3.5 rounded-card border border-border bg-card p-4.5"
          :aria-labelledby="`payment-adapter-${adapter.provider}`"
        >
          <template v-if="adapter.compatible">
            <div class="flex flex-wrap items-center gap-3">
              <span
                class="grid size-9 shrink-0 place-items-center rounded-control bg-muted"
                aria-hidden="true"
              >
                <CreditCard class="size-4.5" />
              </span>
              <div class="flex min-w-0 flex-1 flex-col gap-0.5">
                <h2
                  :id="`payment-adapter-${adapter.provider}`"
                  class="text-[13px] leading-normal font-semibold"
                >
                  {{ billingProviderName(adapter.provider) }}
                </h2>
                <p class="text-xs leading-[1.45] text-muted-foreground">
                  {{ t('payments.notConnected') }}
                </p>
              </div>
              <Button v-if="connectHref(adapter.provider)" as-child>
                <NuxtLink :to="connectHref(adapter.provider)">
                  {{ t('payments.connect', { provider: billingProviderName(adapter.provider) }) }}
                </NuxtLink>
              </Button>
            </div>
            <p class="border-t border-border pt-3.5 text-xs leading-[1.45] text-muted-foreground">
              {{ t('payments.adapter', { provider: billingProviderName(adapter.provider) }) }}
            </p>
          </template>
          <div v-else class="flex flex-col gap-1">
            <h2
              :id="`payment-adapter-${adapter.provider}`"
              class="text-[13px] leading-normal font-semibold"
            >
              {{ t('payments.adapter', { provider: billingProviderName(adapter.provider) }) }}
            </h2>
            <p class="text-xs leading-[1.45] text-muted-foreground">
              {{ t('payments.adapterLead') }}
            </p>
          </div>
          <AdapterChecklist :adapter="adapter" :connected="false" />
        </section>
      </template>

      <p
        v-else
        class="rounded-card border border-dashed border-border px-4 py-8 text-center text-[13px] text-muted-foreground"
      >
        {{ t('payments.noAdapter') }}
      </p>
    </template>
  </div>
</template>
