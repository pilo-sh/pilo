<script setup lang="ts">
import { Button } from '~/components/trame/ui/button';
import { CHECK_TONES } from '~/console.constants';
import type { CheckState, StatusRow } from '~/console.types';

// The instance at a glance, from the admin API's own reads (no summary endpoint). A new instance
// sees its five steps until it has an offer and an API key; then a running one sees what needs
// attention, its setup and its figures. A block whose reads the admin's role cannot make is not
// shown.
const { t, te, locale } = useI18n();
useHead({ title: () => t('overview.title') });
useBreadcrumb(() => [{ label: t('overview.title') }]);

const { health, check } = useInstanceHealth();
const { sources, refresh } = useInstanceOverview();
onMounted(() => void refresh());

const refreshing = ref(false);
async function refreshAll() {
  refreshing.value = true;
  await Promise.all([check(), refresh()]);
  refreshing.value = false;
}

const checked = computed(() => {
  const at = health.value.checkedAt;
  return at
    ? t('status.checked', {
        at: new Intl.DateTimeFormat(locale.value, { timeStyle: 'short' }).format(at),
      })
    : undefined;
});

const steps = computed(() => (sources.value ? readySteps(sources.value) : []));
const ready = computed(() => instanceReady(steps.value));
const attention = computed(() => (sources.value ? attentionItems(sources.value) : []));
const setup = computed(() => (sources.value ? setupItems(sources.value) : []));
const counts = computed(() => (sources.value ? overviewCounts(sources.value) : []));

const checkRow = (id: 'api' | 'database', state: CheckState): StatusRow => ({
  id,
  name: t(`status.${id}.name`),
  description: t(`status.${id}.description`),
  tone: CHECK_TONES[state],
  label: t(`status.state.${state}`),
});
const providerName = (id: string) => (te(`providers.${id}`) ? t(`providers.${id}`) : id);
const rows = computed(() => [
  checkRow('api', health.value.api),
  checkRow('database', health.value.database),
]);
</script>

<template>
  <ConsolePageHeader :title="t('overview.title')" :lead="t('overview.lead')">
    <template #actions>
      <p v-if="checked" class="text-xs leading-[1.45] text-muted-foreground">{{ checked }}</p>
      <Button size="sm" variant="outline" :disabled="refreshing" @click="refreshAll">
        {{ t('overview.refresh') }}
      </Button>
    </template>
  </ConsolePageHeader>

  <template v-if="sources && !ready">
    <OverviewReadyCard :steps="steps" />
    <div class="grid gap-4 md:grid-cols-2">
      <OverviewStatusCard :rows="rows" />
    </div>
  </template>

  <template v-else-if="sources">
    <OverviewAttentionCard v-if="attention.length" :items="attention" />
    <div class="grid items-stretch gap-4 md:grid-cols-2">
      <OverviewStatusCard :rows="rows" />
      <OverviewSetupCard v-if="setup.length" :items="setup" :sources="sources" />
    </div>
    <OverviewCounts v-if="counts.length" :counts="counts" />
    <p class="text-xs leading-[1.45] text-muted-foreground">{{ t('overview.note') }}</p>
  </template>

  <div v-else class="grid gap-4 md:grid-cols-2">
    <OverviewStatusCard :rows="rows" />
  </div>
</template>
