<script setup lang="ts">
import { CreditCard, TriangleAlert } from '@lucide/vue';
import { Button } from '~/components/trame/ui/button';
import { BILLING_PROVIDER_NAMES, STATUS_TONE_CLASSES } from '~/console.constants';
import type { RetiredPaymentConnection } from '~/console.types';

// The Payments screen's provider tab. Connected: the provider account, its mode and webhook
// endpoint, with « Disconnect » and « Replace key ». Otherwise, each provider Platform ships with
// « Connect ». Owners and admins connect and disconnect; a read-only admin sees the state.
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
const { session } = useAdminSession();
const canDisconnect = computed(() => roleAllows(session.value?.admin.role, 'paymentDisconnect'));
const disconnecting = ref(false);

// A retirement whose endpoint is left at the provider (the key was already revoked there): the
// admin deletes it by hand. The address shown is the one the console proposes for new endpoints.
const left = ref<RetiredPaymentConnection>();
const announced = ref<string>();
function retired(connection: RetiredPaymentConnection) {
  left.value = connection.webhookEndpointLeft ? connection : undefined;
  announced.value = t('payments.retire.done');
}
const leftAccount = computed(() => left.value?.accountName ?? left.value?.externalAccountId);
const leftUrl = computed(() =>
  left.value ? paymentWebhookUrl(window.location.origin, left.value.webhookPath) : '',
);
</script>

<template>
  <div class="flex w-full max-w-240 flex-col gap-5.5">
    <PaymentsHeader />

    <p class="sr-only" role="status">{{ announced }}</p>
    <section
      v-if="left"
      class="flex items-start gap-3 rounded-card border border-warning-border bg-warning-soft px-4.5 py-3.5 text-warning-foreground"
      aria-labelledby="payment-left-title"
    >
      <TriangleAlert class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div class="flex min-w-0 flex-1 flex-col gap-1.5">
        <h2 id="payment-left-title" class="text-[13px] leading-normal font-semibold">
          {{
            t('payments.retire.leftTitle', {
              account: leftAccount,
              provider: billingProviderName(left.provider),
            })
          }}
        </h2>
        <p class="text-xs leading-[1.45]">
          {{ t('payments.retire.leftLead', { provider: billingProviderName(left.provider) }) }}
        </p>
        <code
          class="w-fit rounded-control border border-border bg-card px-2 py-1 font-mono text-xs break-all text-foreground"
        >
          {{ leftUrl }}
        </code>
      </div>
      <Button type="button" variant="ghost" size="sm" @click="left = undefined">
        {{ t('payments.retire.dismiss') }}
      </Button>
    </section>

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
            <Button
              v-if="canDisconnect"
              type="button"
              variant="ghost"
              @click="disconnecting = true"
            >
              {{ t('payments.disconnect.action') }}
            </Button>
            <Button v-if="connectHref(connected.provider)" as-child variant="outline">
              <NuxtLink :to="connectHref(connected.provider)">{{ t('payments.replace') }}</NuxtLink>
            </Button>
          </div>
          <dl
            class="grid grid-cols-1 gap-x-6 gap-y-2.5 border-t border-border pt-3.5 text-[13px] leading-normal sm:grid-cols-[10rem_1fr]"
          >
            <template v-if="connected.externalAccountId">
              <dt class="text-xs leading-[1.45] text-muted-foreground sm:pt-px">
                {{ t('payments.account', { provider: billingProviderName(connected.provider) }) }}
              </dt>
              <dd class="flex flex-wrap items-baseline gap-x-2 break-all">
                <span v-if="connected.accountName">{{ connected.accountName }}</span>
                <span class="font-mono text-xs">{{ connected.externalAccountId }}</span>
              </dd>
            </template>
            <template v-if="connected.livemode !== null">
              <dt class="text-xs leading-[1.45] text-muted-foreground sm:pt-px">
                {{ t('payments.mode') }}
              </dt>
              <dd>{{ t(connected.livemode ? 'payments.live' : 'payments.test') }}</dd>
            </template>
            <template v-if="connected.webhookSource">
              <dt class="text-xs leading-[1.45] text-muted-foreground sm:pt-px">
                {{ t('payments.webhookEndpoint') }}
              </dt>
              <dd>
                {{
                  t(`payments.webhookSources.${connected.webhookSource}`, {
                    provider: billingProviderName(connected.provider),
                  })
                }}
              </dd>
            </template>
            <!-- An endpoint made by hand must point here: its address stays at hand. -->
            <template v-if="connected.webhookSource === 'MANUAL'">
              <dt class="text-xs leading-[1.45] text-muted-foreground sm:pt-1.5">
                {{ t('payments.webhook') }}
              </dt>
              <dd class="flex items-center gap-2">
                <span class="min-w-0 flex-1 font-mono text-xs break-all">{{ webhookUrl }}</span>
                <Button type="button" variant="ghost" size="sm" @click="copy(webhookUrl)">
                  {{ t(copied ? 'payments.copied' : 'payments.copy') }}
                </Button>
              </dd>
            </template>
            <dt class="text-xs leading-[1.45] text-muted-foreground sm:pt-px">
              {{ t('payments.secrets', { provider: billingProviderName(connected.provider) }) }}
            </dt>
            <dd class="text-muted-foreground">{{ t('payments.secretsStored') }}</dd>
          </dl>
        </section>
        <p class="text-xs leading-[1.45] text-muted-foreground">
          {{ t('payments.replaceNote', { provider: billingProviderName(connected.provider) }) }}
        </p>
        <DisconnectProviderDialog
          v-if="disconnecting"
          :provider="connected.provider"
          @close="disconnecting = false"
        />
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

      <PaymentConnections @retired="retired" />
    </template>
  </div>
</template>
