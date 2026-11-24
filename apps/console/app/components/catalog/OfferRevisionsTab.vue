<script setup lang="ts">
import { Plus } from '@lucide/vue';
import { Button } from '~/components/trame/ui/button';
import type { CatalogOffer, MigrationResult } from '~/console.types';

// An offer's revisions: what the current one gives, then the earlier ones, whose customers keep
// them; « View » shows what an earlier one gives in place of the current one. Owners and admins
// publish the next revision and move an earlier one's customers to the current one.
const props = defineProps<{ offer: CatalogOffer }>();
const { t, locale } = useI18n();
const host = useBlockHost();
const { session } = useAdminSession();

const publish = computed(() => host.href('offerRevisionNew', { offer: props.offer.key }));
const movable = computed(() => roleAllows(session.value?.admin.role, 'revisionMigrate'));
const moving = ref<number>();
const moved = ref<MigrationResult & { to: number }>();
function closeMove(result?: MigrationResult & { to: number }) {
  moving.value = undefined;
  moved.value = result ?? moved.value;
}

// The revision shown: the current one unless an earlier one was asked for.
const shownNumber = ref<number>();
const shown = computed(
  () =>
    props.offer.revisions.find((revision) => revision.number === shownNumber.value) ??
    props.offer.revisions.find((revision) => revision.number === props.offer.currentRevision),
);
const earlier = computed(() =>
  props.offer.revisions
    .filter((revision) => revision.number !== props.offer.currentRevision)
    .toSorted((a, b) => b.number - a.number),
);
const published = (at: string) =>
  new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium' }).format(new Date(at));
</script>

<template>
  <div v-if="shown" class="flex flex-col gap-7">
    <p
      v-if="moved"
      role="status"
      class="rounded-control border border-border bg-muted px-3 py-2 text-[13px]"
    >
      <span class="font-semibold">{{ t('moveCustomers.done', { number: moved.to }) }}</span>
      ·
      {{ t('moveCustomers.subscriptions', { count: moved.subscriptions }, moved.subscriptions) }},
      {{ t('moveCustomers.purchases', { count: moved.purchases }, moved.purchases) }}
    </p>

    <section class="flex flex-col gap-4" aria-labelledby="revision-shown">
      <div class="flex flex-col gap-3 sm:flex-row sm:items-start">
        <div class="flex min-w-0 flex-1 flex-col gap-1">
          <h2 id="revision-shown" class="text-base font-semibold">
            {{
              t(
                shown.number === offer.currentRevision
                  ? 'offer.revisions.current'
                  : 'offer.revisions.earlierTitle',
                { number: shown.number },
              )
            }}
          </h2>
          <p class="text-[13px] text-muted-foreground">{{ t('offer.revisions.lead') }}</p>
          <button
            v-if="shown.number !== offer.currentRevision"
            type="button"
            class="focus-ring w-fit rounded-sm text-xs font-medium underline underline-offset-2"
            @click="shownNumber = undefined"
          >
            {{ t('offer.revisions.backToCurrent', { number: offer.currentRevision }) }}
          </button>
        </div>
        <Button v-if="publish" as-child>
          <NuxtLink :to="publish">
            <Plus aria-hidden="true" />{{ t('offer.revisions.publish') }}
          </NuxtLink>
        </Button>
      </div>
      <RevisionGrants :revision="shown" />
    </section>

    <section v-if="earlier.length" class="flex flex-col gap-3" aria-labelledby="revisions-earlier">
      <div class="flex flex-col gap-1">
        <h2 id="revisions-earlier" class="text-base font-semibold">
          {{ t('offer.revisions.earlier') }}
        </h2>
        <p class="text-[13px] text-muted-foreground">{{ t('offer.revisions.earlierLead') }}</p>
      </div>
      <div class="overflow-x-auto rounded-card border border-border bg-card">
        <table class="w-full min-w-170 text-left text-[13px]">
          <thead class="bg-muted text-xs text-muted-foreground">
            <tr class="h-9.5 border-b border-border">
              <th scope="col" class="w-36 pr-3 pl-4 font-medium">
                {{ t('offer.revisions.revision') }}
              </th>
              <th scope="col" class="w-32 pr-3 font-medium">
                {{ t('offer.revisions.published') }}
              </th>
              <th scope="col" class="pr-3 font-medium">{{ t('offer.revisions.gives') }}</th>
              <th scope="col" class="pr-4">
                <span class="sr-only">{{ t('offer.revisions.actions') }}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="revision in earlier"
              :key="revision.number"
              class="h-12 border-b border-border last:border-0"
            >
              <td class="pr-3 pl-4 font-semibold">
                {{ t('offers.revisionNumber', { number: revision.number }) }}
              </td>
              <td class="pr-3">{{ published(revision.createdAt) }}</td>
              <td class="pr-3 text-muted-foreground">
                {{
                  t(
                    'offer.revisions.entitlements',
                    { count: revision.entitlements.length },
                    revision.entitlements.length,
                  )
                }}
                ·
                {{
                  t(
                    'offer.revisions.allocations',
                    { count: revision.allocations.length },
                    revision.allocations.length,
                  )
                }}
              </td>
              <td class="pr-4 text-right whitespace-nowrap">
                <button
                  type="button"
                  class="focus-ring rounded-sm font-medium hover:underline"
                  :aria-pressed="shownNumber === revision.number"
                  :aria-label="t('offer.revisions.viewNumber', { number: revision.number })"
                  @click="shownNumber = revision.number"
                >
                  {{ t('offer.revisions.view') }}
                </button>
                <Button
                  v-if="movable"
                  type="button"
                  variant="outline"
                  size="sm"
                  class="ml-4"
                  @click="moving = revision.number"
                >
                  {{ t('offer.revisions.move', { number: offer.currentRevision }) }}
                </Button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
    <MoveCustomersDialog v-if="moving" :offer="offer" :from="moving" @close="closeMove" />
  </div>
</template>
