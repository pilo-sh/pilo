<script setup lang="ts">
import PageHeadingWithActions from '~/components/trame/blocks/page-heading/page-heading-with-actions.vue';
import SettingsIntegrationStatusList from '~/components/trame/blocks/settings/settings-integration-status-list.vue';
import type { CheckState } from '~/console.types';

const { t, locale } = useI18n();
useHead({ title: () => t('overview.title') });
useBreadcrumb(() => [{ label: t('overview.title') }]);

const { health } = useInstanceHealth();
const checked = computed(() => {
  const at = health.value.checkedAt;
  if (!at) {
    return undefined;
  }
  const time = new Intl.DateTimeFormat(locale.value, { timeStyle: 'medium' }).format(at);
  return t('status.checked', { at: time });
});
const item = (id: 'api' | 'database', state: CheckState) => ({
  id,
  name: t(`status.${id}.name`),
  description: t(`status.${id}.description`),
  state,
  stateLabel: t(`status.state.${state}`),
  checked: checked.value,
});
const items = computed(() => [
  item('api', health.value.api),
  item('database', health.value.database),
]);
</script>

<template>
  <PageHeadingWithActions
    :title="t('overview.title')"
    :lead="t('overview.lead')"
    :options="{ heading: 'h1' }"
  />
  <SettingsIntegrationStatusList :title="t('status.title')" :items="items" />
</template>
