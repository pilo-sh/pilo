<script setup lang="ts">
import { History, Pencil } from '@lucide/vue';
import { Button } from '~/components/trame/ui/button';

// How many credits each unit of usage costs: the version in force with its rules, then the
// earlier ones. A version never changes: editing the rules publishes the next one.
const { t, locale } = useI18n();
const host = useBlockHost();
const { versions, refresh } = usePricingVersions();
onMounted(() => void refresh());

const current = computed(() => versions.value?.[0]);
const earlier = computed(() => versions.value?.slice(1) ?? []);
const editor = computed(() => host.href('pricingEdit'));
const view = (number: number) => host.href('pricingVersion', { version: String(number) });
</script>

<template>
  <div class="flex w-full max-w-270 flex-col gap-5.5">
    <ConsolePageHeader :title="t('pricing.title')" :lead="t('pricing.lead')">
      <template v-if="editor && current" #actions>
        <Button as-child>
          <NuxtLink :to="editor"><Pencil aria-hidden="true" />{{ t('pricing.edit') }}</NuxtLink>
        </Button>
      </template>
    </ConsolePageHeader>

    <template v-if="versions">
      <div
        v-if="!current"
        class="flex flex-col items-center gap-3 rounded-card border border-dashed border-border px-6 py-14 text-center"
      >
        <span class="flex size-10 items-center justify-center rounded-control bg-muted">
          <History class="size-5 text-muted-foreground" aria-hidden="true" />
        </span>
        <p class="text-base font-semibold">{{ t('pricing.empty.title') }}</p>
        <p class="max-w-120 text-[13px] leading-normal text-muted-foreground">
          {{ t('pricing.empty.lead') }}
        </p>
        <Button v-if="editor" as-child class="mt-1">
          <NuxtLink :to="editor"
            ><Pencil aria-hidden="true" />{{ t('pricing.empty.add') }}</NuxtLink
          >
        </Button>
      </div>

      <template v-else>
        <section class="flex flex-col gap-3" aria-labelledby="pricing-current">
          <div class="flex flex-wrap items-center gap-2.5">
            <h2 id="pricing-current" class="text-base font-semibold">
              {{ t('pricing.version', { number: current.number }) }}
            </h2>
            <StatusPill tone="success" :label="t('pricing.inForce')" />
            <span class="text-xs text-muted-foreground">
              {{ t('pricing.since', { date: publishedAt(current.publishedAt, locale) }) }}
            </span>
          </div>
          <RulesTable
            v-if="current.rules.length"
            :rules="current.rules"
            :label="t('pricing.version', { number: current.number })"
          />
          <p
            v-else
            class="rounded-card border border-dashed border-border px-4 py-6 text-center text-[13px] text-muted-foreground"
          >
            {{ t('pricing.noRule') }}
          </p>
          <p class="text-xs text-muted-foreground">{{ t('pricing.foot') }}</p>
        </section>

        <section
          v-if="earlier.length"
          class="flex flex-col gap-3"
          aria-labelledby="pricing-earlier"
        >
          <h2 id="pricing-earlier" class="text-base font-semibold">{{ t('pricing.earlier') }}</h2>
          <div class="overflow-x-auto rounded-card border border-border bg-card">
            <table class="w-full min-w-150 text-left text-[13px] leading-normal">
              <thead class="bg-muted text-xs leading-[1.4] font-medium text-muted-foreground">
                <tr class="h-9.5 border-b border-border">
                  <th scope="col" class="w-40 pr-3 pl-4 font-medium">
                    {{ t('pricing.versionColumn') }}
                  </th>
                  <th scope="col" class="pr-3 font-medium">{{ t('pricing.published') }}</th>
                  <th scope="col" class="w-28 pr-3 font-medium">{{ t('pricing.rules') }}</th>
                  <th scope="col" class="w-20 pr-4">
                    <span class="sr-only">{{ t('pricing.view') }}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="version in earlier"
                  :key="version.number"
                  class="h-11 border-b border-border last:border-0"
                >
                  <td class="pr-3 pl-4 font-semibold">
                    {{ t('pricing.version', { number: version.number }) }}
                  </td>
                  <td class="pr-3 text-muted-foreground">
                    {{ publishedAt(version.publishedAt, locale) }}
                  </td>
                  <td class="pr-3 tabular-nums">{{ version.rules.length }}</td>
                  <td class="pr-4 text-right">
                    <NuxtLink
                      v-if="view(version.number)"
                      :to="view(version.number)!"
                      class="focus-ring rounded-sm font-medium hover:underline"
                      :aria-label="t('pricing.viewNamed', { number: version.number })"
                    >
                      {{ t('pricing.view') }}
                    </NuxtLink>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </template>
    </template>
  </div>
</template>
