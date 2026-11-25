<script setup lang="ts">
import { Plus } from '@lucide/vue';
import { Button } from '~/components/trame/ui/button';
import { MARKET_TABS } from '~/console.constants';

// The markets screen's header and tabs (Markets, Coverage), with « New market » once a market
// exists.
const props = defineProps<{ tab: 'markets' | 'coverage'; canAdd: boolean }>();
const { t } = useI18n();
const host = useBlockHost();
const add = computed(() => (props.canAdd ? host.href('marketNew') : null));
</script>

<template>
  <ConsolePageHeader :title="t('markets.title')" :lead="t('markets.lead')">
    <template v-if="add" #actions>
      <Button as-child>
        <NuxtLink :to="add"><Plus aria-hidden="true" />{{ t('markets.add') }}</NuxtLink>
      </Button>
    </template>
  </ConsolePageHeader>
  <ConsoleTabs
    :tabs="MARKET_TABS"
    prefix="markets.tabs"
    :label="t('markets.title')"
    :current-id="props.tab"
  />
</template>
