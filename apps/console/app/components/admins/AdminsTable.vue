<script setup lang="ts">
import type { AdminRow } from '~/console.types';

// The instance's admins: name and email, role, last sign-in, and a link to manage each one when
// the host gives it (it gives none to a role that may not manage admins, nor before that page
// exists). Scrolls sideways on a narrow screen rather than squeezing its columns.
const props = defineProps<{ rows: AdminRow[] }>();
const { t } = useI18n();
const host = useBlockHost();
const manage = (row: AdminRow) => host.href('admin', { id: row.id });
const managed = computed(() => props.rows.some((row) => manage(row)));
</script>

<template>
  <div
    class="focus-ring overflow-x-auto rounded-card border border-border bg-card"
    tabindex="0"
    role="region"
    :aria-label="t('admins.title')"
  >
    <table class="w-full min-w-160 text-left text-[13px] leading-normal">
      <thead class="bg-muted text-xs leading-[1.4] font-medium text-muted-foreground">
        <tr class="h-9.5 border-b border-border">
          <th scope="col" class="pr-3 pl-4 font-medium">{{ t('admins.columns.admin') }}</th>
          <th scope="col" class="w-40 pr-3 font-medium">{{ t('admins.columns.role') }}</th>
          <th scope="col" class="w-50 pr-3 font-medium">{{ t('admins.columns.signedIn') }}</th>
          <th v-if="managed" scope="col" class="w-22.5 pr-3">
            <span class="sr-only">{{ t('admins.manage') }}</span>
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="row.id" class="h-14 border-b border-border last:border-0">
          <td class="pr-3 pl-4">
            <div class="flex min-w-0 items-center gap-2">
              <div class="min-w-0">
                <p class="truncate font-semibold">{{ row.name }}</p>
                <p class="truncate text-xs leading-[1.45] text-muted-foreground">
                  {{ row.email }}
                </p>
              </div>
              <span
                v-if="row.you"
                class="shrink-0 rounded-pill border border-border px-2 py-0.5 text-xs font-medium"
                >{{ t('admins.you') }}</span
              >
            </div>
          </td>
          <td class="pr-3">{{ row.role }}</td>
          <td class="pr-3">{{ row.signedIn }}</td>
          <td v-if="managed" class="pr-3 text-right">
            <NuxtLink
              v-if="manage(row)"
              :to="manage(row)!"
              class="focus-ring inline-flex h-7.5 items-center rounded-control px-3 font-medium hover:bg-muted"
              >{{ t('admins.manage') }}<span class="sr-only">: {{ row.name }}</span></NuxtLink
            >
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
