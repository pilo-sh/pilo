<script setup lang="ts">
import { Button } from '~/components/trame/ui/button';
import type { PaymentConnection, RetiredPaymentConnection } from '~/console.types';

// The connections that no longer take new payments (ADR-016): disconnected ones still serve their
// customers and retire once nothing uses them; retired ones stay listed for the record. The active
// connection is the card above.
const emit = defineEmits<{ retired: [connection: RetiredPaymentConnection] }>();
const { t, locale } = useI18n();
const { session } = useAdminSession();
const { connections, refreshConnections } = usePayments();
const usageLabel = usePaymentUsage();
onMounted(() => void refreshConnections());

const canRetire = computed(() => roleAllows(session.value?.admin.role, 'paymentRetire'));
const previous = computed(() =>
  (connections.value ?? []).filter((connection) => connection.status !== 'ACTIVE'),
);
const providerName = computed(() => billingProviderName(previous.value[0]?.provider ?? ''));
const retiring = ref<string>();
const target = computed(() =>
  previous.value.find((connection) => connection.id === retiring.value),
);
const inUse = ({ usage }: PaymentConnection) => usage.subscriptions > 0 || usage.checkouts > 0;

const day = (value: string) =>
  new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium' }).format(new Date(value));
function ended(connection: PaymentConnection): string {
  const disconnected = connection.deactivatedAt ? day(connection.deactivatedAt) : '—';
  return connection.retiredAt
    ? t('payments.previous.retiredOn', {
        date: disconnected,
        retired: day(connection.retiredAt),
      })
    : disconnected;
}

function retired(connection: RetiredPaymentConnection) {
  retiring.value = undefined;
  emit('retired', connection);
}
</script>

<template>
  <section
    v-if="previous.length"
    class="flex flex-col gap-3"
    aria-labelledby="payment-previous-title"
  >
    <div class="flex flex-col gap-1">
      <h2 id="payment-previous-title" class="text-[13px] leading-normal font-semibold">
        {{ t('payments.previous.title') }}
      </h2>
      <p class="text-xs leading-[1.45] text-muted-foreground">
        {{ t('payments.previous.lead', { provider: providerName }) }}
      </p>
    </div>
    <div class="overflow-x-auto rounded-card border border-border bg-card">
      <table class="w-full min-w-180 text-left text-[13px] leading-normal">
        <thead class="bg-muted/60 text-xs text-muted-foreground">
          <tr>
            <th scope="col" class="px-3.5 py-2.5 font-normal">
              {{ t('payments.previous.account') }}
            </th>
            <th scope="col" class="px-3.5 py-2.5 font-normal">
              {{ t('payments.previous.mode') }}
            </th>
            <th scope="col" class="px-3.5 py-2.5 font-normal">
              {{ t('payments.previous.status') }}
            </th>
            <th scope="col" class="px-3.5 py-2.5 font-normal">
              {{ t('payments.previous.usedBy') }}
            </th>
            <th scope="col" class="px-3.5 py-2.5 font-normal">
              {{ t('payments.previous.disconnected') }}
            </th>
            <th scope="col" class="px-3.5 py-2.5">
              <span class="sr-only">{{ t('payments.previous.actions') }}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="connection in previous"
            :key="connection.id"
            class="border-t border-border align-middle"
          >
            <td class="px-3.5 py-3">
              <div class="flex flex-col gap-0.5">
                <span v-if="connection.accountName" class="font-semibold">
                  {{ connection.accountName }}
                </span>
                <span class="font-mono text-xs text-muted-foreground">
                  {{ connection.externalAccountId }}
                </span>
              </div>
            </td>
            <td class="px-3.5 py-3">
              {{ t(connection.livemode ? 'payments.live' : 'payments.test') }}
            </td>
            <td class="px-3.5 py-3">
              <span
                class="inline-flex rounded-pill px-2 py-0.5 text-xs leading-[1.45] font-medium"
                :class="
                  connection.status === 'RETIRED'
                    ? 'border border-border text-foreground'
                    : 'bg-muted text-muted-foreground'
                "
              >
                {{ t(`payments.previous.state.${connection.status}`) }}
              </span>
            </td>
            <td class="px-3.5 py-3">
              <span v-if="connection.status === 'RETIRED'" class="text-muted-foreground">—</span>
              <div v-else-if="inUse(connection)" class="flex flex-col gap-0.5">
                <span>{{ usageLabel(connection.usage) }}</span>
                <span class="text-xs text-muted-foreground">
                  {{ t('payments.previous.retireLater') }}
                </span>
              </div>
              <span v-else class="text-muted-foreground">{{ t('payments.previous.nothing') }}</span>
            </td>
            <td class="px-3.5 py-3 text-muted-foreground">{{ ended(connection) }}</td>
            <td class="px-3.5 py-3 text-right">
              <Button
                v-if="connection.status === 'DISCONNECTED' && canRetire"
                type="button"
                variant="outline"
                size="sm"
                :disabled="inUse(connection)"
                @click="retiring = connection.id"
              >
                {{ t('payments.retire.action') }}
              </Button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <RetireConnectionDialog
      v-if="target"
      :connection="target"
      :can-manage="canRetire"
      @close="retiring = undefined"
      @retired="retired"
    />
  </section>
</template>
