<script setup lang="ts">
import type { CatalogRevision } from '~/console.types';

// What a revision gives: its entitlements and its allocations, side by side.
defineProps<{ revision: CatalogRevision }>();
const { t, locale } = useI18n();
const number = (amount: number) => new Intl.NumberFormat(locale.value).format(amount);

function value(grant: CatalogRevision['entitlements'][number]): string {
  if (typeof grant.value === 'boolean') {
    return t(grant.value ? 'offerNew.entitlements.yes' : 'offerNew.entitlements.no');
  }
  if (grant.value === 'unlimited') {
    return t('offerNew.entitlements.modes.UNLIMITED');
  }
  return grant.mode === 'INCREMENT' ? `+${number(grant.value)}` : number(grant.value);
}
function expires(grant: CatalogRevision['allocations'][number]): string {
  if (!grant.expiration) {
    return '—';
  }
  return grant.expiration === 'after'
    ? t('offer.grants.afterDays', { count: grant.expirationDays ?? 0 }, grant.expirationDays ?? 0)
    : t(`offerNew.allocations.expirations.${grant.expiration}`);
}
</script>

<template>
  <div class="grid gap-4 lg:grid-cols-2">
    <section class="flex min-w-0 flex-col gap-2" :aria-label="t('offerNew.entitlements.title')">
      <h3 class="text-xs font-medium text-muted-foreground">
        {{ t('offerNew.entitlements.title') }}
      </h3>
      <div class="overflow-x-auto rounded-card border border-border bg-card">
        <table v-if="revision.entitlements.length" class="w-full min-w-110 text-left text-[13px]">
          <thead class="bg-muted text-xs text-muted-foreground">
            <tr class="h-9 border-b border-border">
              <th scope="col" class="pr-3 pl-3.5 font-medium">{{ t('offer.grants.key') }}</th>
              <th scope="col" class="w-22 pr-3 font-medium">
                {{ t('offerNew.entitlements.type') }}
              </th>
              <th scope="col" class="w-18 pr-3 font-medium">
                {{ t('offerNew.entitlements.mode') }}
              </th>
              <th scope="col" class="w-24 pr-3.5 text-right font-medium">
                {{ t('offerNew.entitlements.value') }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="grant in revision.entitlements"
              :key="grant.key"
              class="h-11 border-b border-border last:border-0"
            >
              <td class="pr-3 pl-3.5 font-mono text-xs break-all">{{ grant.key }}</td>
              <td class="pr-3">{{ t(`offerNew.entitlements.types.${grant.type}`) }}</td>
              <td class="pr-3">{{ t(`offerNew.entitlements.modes.${grant.mode}`) }}</td>
              <td class="pr-3.5 text-right font-medium tabular-nums">{{ value(grant) }}</td>
            </tr>
          </tbody>
        </table>
        <p v-else class="px-3.5 py-4 text-[13px] text-muted-foreground">
          {{ t('offer.grants.noEntitlement') }}
        </p>
      </div>
    </section>
    <section class="flex min-w-0 flex-col gap-2" :aria-label="t('offerNew.allocations.title')">
      <h3 class="text-xs font-medium text-muted-foreground">
        {{ t('offerNew.allocations.title') }}
      </h3>
      <div class="overflow-x-auto rounded-card border border-border bg-card">
        <table v-if="revision.allocations.length" class="w-full min-w-110 text-left text-[13px]">
          <thead class="bg-muted text-xs text-muted-foreground">
            <tr class="h-9 border-b border-border">
              <th scope="col" class="pr-3 pl-3.5 font-medium">{{ t('offer.grants.unit') }}</th>
              <th scope="col" class="w-24 pr-3 text-right font-medium">
                {{ t('offerNew.allocations.amount') }}
              </th>
              <th scope="col" class="w-22 pr-3 font-medium">{{ t('offer.grants.every') }}</th>
              <th scope="col" class="w-30 pr-3.5 font-medium">{{ t('offer.grants.expires') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="grant in revision.allocations"
              :key="`${grant.unit}:${grant.cadence}`"
              class="h-11 border-b border-border last:border-0"
            >
              <td class="pr-3 pl-3.5 font-mono text-xs break-all">{{ grant.unit }}</td>
              <td class="pr-3 text-right font-medium tabular-nums">{{ number(grant.amount) }}</td>
              <td class="pr-3">{{ t(`offerNew.allocations.cadences.${grant.cadence}`) }}</td>
              <td class="pr-3.5" :class="grant.expiration ? '' : 'text-muted-foreground'">
                {{ expires(grant) }}
              </td>
            </tr>
          </tbody>
        </table>
        <p v-else class="px-3.5 py-4 text-[13px] text-muted-foreground">
          {{ t('offer.grants.noAllocation') }}
        </p>
      </div>
    </section>
  </div>
</template>
