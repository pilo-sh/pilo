<script setup lang="ts">
import { LayoutGrid, Plus } from '@lucide/vue';
import { Button } from '~/components/trame/ui/button';
import type { CatalogGroupSummary } from '~/console.types';

// Offers that go together: each group with its selection, its offers and its default offer (one
// at a time groups only). Offers join a group from their own page; an empty group may be deleted.
const { t } = useI18n();
const host = useBlockHost();
const { session } = useAdminSession();
const { offers, groups, refresh } = useCatalogGroups();
const priceLabel = usePriceLabel();
onMounted(() => void refresh());

const add = computed(() => host.href('groupNew'));
const edit = (key: string) => host.href('group', { group: key });
const deletable = computed(() => roleAllows(session.value?.admin.role, 'groupDelete'));
const deleting = ref<CatalogGroupSummary>();
const members = (key: string) => groupOffers(offers.value ?? [], key);
const fallback = (group: CatalogGroupSummary) => defaultOfferOf(offers.value ?? [], group);
</script>

<template>
  <div class="flex w-full max-w-270 flex-col gap-5.5">
    <ConsolePageHeader :title="t('groups.title')" :lead="t('groups.lead')">
      <template v-if="add && groups?.length" #actions>
        <Button as-child>
          <NuxtLink :to="add"><Plus aria-hidden="true" />{{ t('groups.add') }}</NuxtLink>
        </Button>
      </template>
    </ConsolePageHeader>

    <template v-if="groups && offers">
      <div
        v-if="!groups.length"
        class="flex flex-col items-center gap-3 rounded-card border border-dashed border-border px-6 py-14 text-center"
      >
        <span class="flex size-10 items-center justify-center rounded-control bg-muted">
          <LayoutGrid class="size-5 text-muted-foreground" aria-hidden="true" />
        </span>
        <p class="text-base font-semibold">{{ t('groups.empty.title') }}</p>
        <p class="max-w-120 text-[13px] leading-normal text-muted-foreground">
          {{ t('groups.empty.lead') }}
        </p>
        <Button v-if="add" as-child class="mt-1">
          <NuxtLink :to="add"><Plus aria-hidden="true" />{{ t('groups.add') }}</NuxtLink>
        </Button>
      </div>

      <template v-else>
        <div
          class="focus-ring overflow-x-auto rounded-card border border-border bg-card"
          tabindex="0"
          role="region"
          :aria-label="t('groups.title')"
        >
          <table class="w-full min-w-200 text-left text-[13px] leading-normal">
            <thead class="bg-muted text-xs leading-[1.4] font-medium text-muted-foreground">
              <tr class="h-9.5 border-b border-border">
                <th scope="col" class="w-52 pr-3 pl-4 font-medium">{{ t('groups.group') }}</th>
                <th scope="col" class="w-34 pr-3 font-medium">{{ t('groups.selection') }}</th>
                <th scope="col" class="pr-3 font-medium">{{ t('groups.offers') }}</th>
                <th scope="col" class="w-52 pr-3 font-medium">{{ t('groups.defaultOffer') }}</th>
                <th scope="col" class="w-36 pr-4">
                  <span class="sr-only">{{ t('groups.actions') }}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="group in groups"
                :key="group.key"
                class="h-15 border-b border-border last:border-0"
              >
                <td class="pr-3 pl-4">
                  <p class="font-semibold break-words">{{ group.name }}</p>
                  <p class="font-mono text-xs text-muted-foreground">{{ group.key }}</p>
                </td>
                <td class="pr-3">{{ t(`groups.selections.${group.selection}`) }}</td>
                <td class="pr-3">
                  <ul v-if="members(group.key).length" class="flex flex-wrap gap-1.5">
                    <li
                      v-for="offer in members(group.key)"
                      :key="offer.key"
                      class="rounded-sm bg-muted px-1.5 py-0.5 font-mono text-xs"
                    >
                      {{ offer.key }}
                    </li>
                  </ul>
                  <span v-else class="text-muted-foreground">{{ t('groups.noOffer') }}</span>
                </td>
                <td class="pr-3">
                  <template v-if="group.selection === 'MULTIPLE'">
                    <span class="text-xs text-muted-foreground">{{ t('groups.singleOnly') }}</span>
                  </template>
                  <template v-else-if="fallback(group)">
                    <p>{{ fallback(group)!.offerName }}</p>
                    <p class="text-xs text-muted-foreground">
                      {{ priceLabel(fallback(group)!.price) }}
                    </p>
                  </template>
                  <span v-else class="text-muted-foreground">—</span>
                </td>
                <td class="pr-4 text-right whitespace-nowrap">
                  <NuxtLink
                    v-if="edit(group.key)"
                    :to="edit(group.key)!"
                    class="focus-ring rounded-sm font-medium hover:underline"
                    :aria-label="t('groups.editNamed', { name: group.name })"
                  >
                    {{ t('groups.edit') }}
                  </NuxtLink>
                  <button
                    v-if="deletable && !members(group.key).length"
                    type="button"
                    class="focus-ring ml-4 rounded-sm font-medium text-destructive hover:underline"
                    :aria-label="t('groups.deleteNamed', { name: group.name })"
                    @click="deleting = group"
                  >
                    {{ t('groups.delete') }}
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="text-xs text-muted-foreground">{{ t('groups.foot') }}</p>
      </template>
    </template>
    <GroupDeleteDialog v-if="deleting" :group="deleting" @close="deleting = undefined" />
  </div>
</template>
