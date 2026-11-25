<script setup lang="ts">
import { Database, KeyRound, Plus } from '@lucide/vue';
import { Button } from '~/components/trame/ui/button';

// The backends allowed to report usage: each source with the API keys it reports with and its
// status. A key reports for one source at most; a source without a working key cannot report.
const { t } = useI18n();
const host = useBlockHost();
const { sources, refresh } = useUsageSources();
const { apiKeys, refresh: refreshKeys } = useApiKeys();
onMounted(() => void Promise.all([refresh(), refreshKeys()]));

const add = computed(() => host.href('sourceNew'));
const manage = (key: string) => host.href('source', { source: key });
const keysOf = (credentials: string[]) => sourceKeys(credentials, apiKeys.value ?? []);
</script>

<template>
  <div class="flex w-full max-w-270 flex-col gap-5.5">
    <ConsolePageHeader :title="t('sources.title')" :lead="t('sources.lead')">
      <template v-if="add && sources?.length" #actions>
        <Button as-child>
          <NuxtLink :to="add"><Plus aria-hidden="true" />{{ t('sources.add') }}</NuxtLink>
        </Button>
      </template>
    </ConsolePageHeader>

    <template v-if="sources && apiKeys">
      <div
        v-if="!sources.length"
        class="flex flex-col items-center gap-3 rounded-card border border-dashed border-border px-6 py-14 text-center"
      >
        <span class="flex size-10 items-center justify-center rounded-control bg-muted">
          <Database class="size-5 text-muted-foreground" aria-hidden="true" />
        </span>
        <p class="text-base font-semibold">{{ t('sources.empty.title') }}</p>
        <p class="max-w-120 text-[13px] leading-normal text-muted-foreground">
          {{ t('sources.empty.lead') }}
        </p>
        <Button v-if="add" as-child class="mt-1">
          <NuxtLink :to="add"><Plus aria-hidden="true" />{{ t('sources.add') }}</NuxtLink>
        </Button>
      </div>

      <template v-else>
        <div
          class="focus-ring overflow-x-auto rounded-card border border-border bg-card"
          tabindex="0"
          role="region"
          :aria-label="t('sources.title')"
        >
          <table class="w-full min-w-200 text-left text-[13px] leading-normal">
            <thead class="bg-muted text-xs leading-[1.4] font-medium text-muted-foreground">
              <tr class="h-9.5 border-b border-border">
                <th scope="col" class="w-56 pr-3 pl-4 font-medium">{{ t('sources.source') }}</th>
                <th scope="col" class="pr-3 font-medium">{{ t('sources.keys.title') }}</th>
                <th scope="col" class="w-30 pr-3 font-medium">{{ t('sources.status') }}</th>
                <th scope="col" class="w-24 pr-4">
                  <span class="sr-only">{{ t('sources.actions') }}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="source in sources"
                :key="source.key"
                class="h-15 border-b border-border last:border-0"
              >
                <td class="py-2 pr-3 pl-4">
                  <p class="font-semibold break-words">{{ source.displayName }}</p>
                  <p class="font-mono text-xs text-muted-foreground">{{ source.key }}</p>
                </td>
                <td class="py-2 pr-3">
                  <ul v-if="source.credentials.length" class="flex flex-wrap gap-1.5">
                    <li
                      v-for="item in keysOf(source.credentials)"
                      :key="item.id"
                      class="max-w-full"
                    >
                      <SourceKeyChip :item="item" />
                    </li>
                  </ul>
                  <p v-else class="text-xs text-muted-foreground">{{ t('sources.keys.none') }}</p>
                </td>
                <td class="pr-3">
                  <StatusPill
                    :tone="source.active ? 'success' : 'neutral'"
                    :label="t(source.active ? 'sources.active' : 'sources.inactive')"
                  />
                </td>
                <td class="pr-4 text-right">
                  <NuxtLink
                    v-if="manage(source.key)"
                    :to="manage(source.key)!"
                    class="focus-ring rounded-sm font-medium hover:underline"
                    :aria-label="t('sources.manageNamed', { name: source.displayName })"
                  >
                    {{ t('sources.manage') }}
                  </NuxtLink>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p
          class="flex items-start gap-2.5 rounded-card border border-border bg-muted px-4 py-3 text-xs leading-[1.45] text-muted-foreground"
        >
          <KeyRound class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {{ t('sources.rotate') }}
        </p>
      </template>
    </template>
  </div>
</template>
