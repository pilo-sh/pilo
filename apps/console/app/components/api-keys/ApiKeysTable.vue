<script setup lang="ts">
import { API_KEY_STATE_TONES, STATUS_TONE_CLASSES } from '~/console.constants';
import type { ApiKeyRow, ApiKeyState } from '~/console.types';

// The instance's API keys: name and visible beginning, scopes, last use, status, and Revoke on an
// active key when the admin's role may revoke. Scrolls sideways on a narrow screen rather than
// squeezing its columns.
defineProps<{ rows: ApiKeyRow[]; revocable: boolean }>();
const emit = defineEmits<{ revoke: [row: ApiKeyRow] }>();
const { t } = useI18n();

const tone = (state: ApiKeyState) => STATUS_TONE_CLASSES[API_KEY_STATE_TONES[state]];
</script>

<template>
  <div
    class="focus-ring overflow-x-auto rounded-card border border-border bg-card"
    tabindex="0"
    role="region"
    :aria-label="t('apiKeys.title')"
  >
    <table class="w-full min-w-190 text-left text-[13px] leading-normal">
      <thead class="bg-muted text-xs leading-[1.4] font-medium text-muted-foreground">
        <tr class="h-9.5 border-b border-border">
          <th scope="col" class="w-55 pr-3 pl-4 font-medium">{{ t('apiKeys.columns.key') }}</th>
          <th scope="col" class="pr-3 font-medium">{{ t('apiKeys.columns.scopes') }}</th>
          <th scope="col" class="w-36 pr-3 font-medium">{{ t('apiKeys.columns.lastUsed') }}</th>
          <th scope="col" class="w-56 pr-3 font-medium">{{ t('apiKeys.columns.status') }}</th>
          <th v-if="revocable" scope="col" class="w-22.5 pr-3">
            <span class="sr-only">{{ t('apiKeys.revoke') }}</span>
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="row.id" class="h-14.5 border-b border-border last:border-0">
          <td class="pr-3 pl-4">
            <p class="truncate font-semibold">{{ row.name }}</p>
            <p class="truncate font-mono text-xs leading-[1.45] text-muted-foreground">
              {{ row.prefix }}…
            </p>
          </td>
          <td class="pr-3">
            <ul class="flex flex-wrap items-center gap-1.5">
              <li
                v-for="scope in row.scopes"
                :key="scope"
                class="rounded-control bg-muted px-1.5 py-0.5 font-mono text-[11.5px] leading-[1.45]"
              >
                {{ scope }}
              </li>
              <li v-if="row.more" class="text-xs leading-[1.45] text-muted-foreground">
                {{ t('apiKeys.more', { count: row.more }) }}
              </li>
            </ul>
          </td>
          <td class="pr-3" :class="!row.lastUsed && 'text-muted-foreground'">
            {{ row.lastUsed ?? t('apiKeys.never') }}
          </td>
          <td class="pr-3">
            <div class="flex flex-wrap items-center gap-2">
              <span
                class="inline-flex items-center gap-1.5 rounded-pill px-2 py-0.5 text-xs leading-[1.45] font-medium"
                :class="tone(row.state).pill"
              >
                <span class="size-1.5 rounded-pill" :class="tone(row.state).dot" />
                {{ t(`apiKeys.states.${row.state}`) }}
              </span>
              <span v-if="row.since" class="text-xs leading-[1.45] text-muted-foreground">
                {{ row.since }}
              </span>
            </div>
          </td>
          <td v-if="revocable" class="pr-3 text-right">
            <button
              v-if="row.state === 'active'"
              type="button"
              class="focus-ring inline-flex h-7.5 items-center rounded-control px-3 font-medium hover:bg-muted"
              @click="emit('revoke', row)"
            >
              {{ t('apiKeys.revoke') }}<span class="sr-only">: {{ row.name }}</span>
            </button>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
