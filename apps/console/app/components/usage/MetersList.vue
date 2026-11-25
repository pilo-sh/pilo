<script setup lang="ts">
import { ChartNoAxesColumn, Plus } from '@lucide/vue';
import { Button } from '~/components/trame/ui/button';

// What the product reports as usage: each meter with its description, unit and status. A meter
// only counts; what it costs in credits is set in pricing versions. Meters are never deleted.
// Empty, the screen explains the three steps of usage.
const { t } = useI18n();
const host = useBlockHost();
const { meters, refresh } = useUsageMeters();
onMounted(() => void refresh());

const add = computed(() => host.href('meterNew'));
const edit = (key: string) => host.href('meter', { meter: key });
const steps = ['meter', 'source', 'pricing'] as const;
</script>

<template>
  <div class="flex w-full max-w-270 flex-col gap-5.5">
    <ConsolePageHeader :title="t('meters.title')" :lead="t('meters.lead')">
      <template v-if="add && meters?.length" #actions>
        <Button as-child>
          <NuxtLink :to="add"><Plus aria-hidden="true" />{{ t('meters.add') }}</NuxtLink>
        </Button>
      </template>
    </ConsolePageHeader>

    <template v-if="meters">
      <div
        v-if="!meters.length"
        class="flex flex-col items-center gap-3 rounded-card border border-dashed border-border px-6 py-10 text-center"
      >
        <span class="flex size-9 items-center justify-center rounded-control bg-muted">
          <ChartNoAxesColumn class="size-4.5" aria-hidden="true" />
        </span>
        <p class="text-base font-semibold">{{ t('meters.empty.title') }}</p>
        <p class="max-w-180 text-[13px] leading-normal text-muted-foreground">
          {{ t('meters.empty.lead') }}
        </p>
        <ol class="flex flex-wrap justify-center gap-3">
          <li
            v-for="(step, index) in steps"
            :key="step"
            class="flex items-center gap-3 rounded-control border border-border bg-card px-3 py-2 text-left"
          >
            <span
              class="flex size-5 items-center justify-center rounded-full border border-border text-[11px] text-muted-foreground"
              aria-hidden="true"
            >
              {{ index + 1 }}
            </span>
            <span class="flex flex-col">
              <span class="text-[13px] font-semibold">{{
                t(`meters.empty.steps.${step}.title`)
              }}</span>
              <span class="text-xs text-muted-foreground">{{
                t(`meters.empty.steps.${step}.example`)
              }}</span>
            </span>
          </li>
        </ol>
        <Button v-if="add" as-child class="mt-1">
          <NuxtLink :to="add"><Plus aria-hidden="true" />{{ t('meters.empty.add') }}</NuxtLink>
        </Button>
      </div>

      <template v-else>
        <div
          class="focus-ring overflow-x-auto rounded-card border border-border bg-card"
          tabindex="0"
          role="region"
          :aria-label="t('meters.title')"
        >
          <table class="w-full min-w-180 text-left text-[13px] leading-normal">
            <thead class="bg-muted text-xs leading-[1.4] font-medium text-muted-foreground">
              <tr class="h-9.5 border-b border-border">
                <th scope="col" class="pr-3 pl-4 font-medium">{{ t('meters.meter') }}</th>
                <th scope="col" class="w-36 pr-3 font-medium">{{ t('meters.unit') }}</th>
                <th scope="col" class="w-32 pr-3 font-medium">{{ t('meters.status') }}</th>
                <th scope="col" class="w-24 pr-4">
                  <span class="sr-only">{{ t('meters.actions') }}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="meter in meters"
                :key="meter.key"
                class="h-14.5 border-b border-border last:border-0"
              >
                <td class="py-2 pr-3 pl-4">
                  <p class="font-mono text-[13px] break-all">{{ meter.key }}</p>
                  <p class="text-xs" :class="meter.description ? '' : 'text-muted-foreground'">
                    {{ meter.description || t('meters.noDescription') }}
                  </p>
                </td>
                <td class="pr-3 font-mono text-xs text-muted-foreground">{{ meter.unit }}</td>
                <td class="pr-3">
                  <StatusPill
                    :tone="meter.active ? 'success' : 'neutral'"
                    :label="t(meter.active ? 'meters.active' : 'meters.inactive')"
                  />
                </td>
                <td class="pr-4 text-right">
                  <NuxtLink
                    v-if="edit(meter.key)"
                    :to="edit(meter.key)!"
                    class="focus-ring rounded-sm font-medium hover:underline"
                    :aria-label="t('meters.editNamed', { key: meter.key })"
                  >
                    {{ t('meters.edit') }}
                  </NuxtLink>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="text-xs text-muted-foreground">{{ t('meters.foot') }}</p>
      </template>
    </template>
  </div>
</template>
