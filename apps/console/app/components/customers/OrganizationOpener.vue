<script setup lang="ts">
import { Button } from '~/components/trame/ui/button';
import { Input } from '~/components/trame/ui/input';
import { NuxtLink } from '#components';
import { ORGANIZATION_ID_PATTERN } from '~/console.constants';

// Opens an organization by its exact id (the admin API lists none), and the ones this admin opened
// lately in this browser.
const { t, locale } = useI18n();
const host = useBlockHost();
const { recent, load } = useRecentOrganizations();
onMounted(load);

const id = ref('');
const error = ref<string>();

async function open() {
  // Ids are lower case; one pasted in capitals is the same id.
  const typed = id.value.trim().toLowerCase();
  if (!ORGANIZATION_ID_PATTERN.test(typed)) {
    error.value = t('customerOrganizations.idInvalid');
    return;
  }
  error.value = undefined;
  const to = host.href('customerOrganization', { organization: typed });
  if (to) {
    await navigateTo(to);
  }
}

const opened = (at: string) =>
  openedWhen(at, locale.value, {
    today: (time) => t('customerOrganizations.today', { time }),
    yesterday: t('customerOrganizations.yesterday'),
  });
</script>

<template>
  <div class="flex flex-col gap-6">
    <form
      class="flex flex-col gap-2 rounded-card border border-border bg-card p-5"
      novalidate
      @submit.prevent="open"
    >
      <label for="organization-id" class="text-xs font-medium">
        {{ t('customerOrganizations.id') }}
      </label>
      <div class="flex gap-2">
        <Input
          id="organization-id"
          v-model="id"
          autocomplete="off"
          spellcheck="false"
          placeholder="org_…"
          class="min-w-0 flex-1 font-mono"
          aria-describedby="organization-id-hint"
          :aria-invalid="error ? true : undefined"
        />
        <Button type="submit">{{ t('customerOrganizations.open') }}</Button>
      </div>
      <p id="organization-id-hint" class="text-xs leading-[1.45] text-muted-foreground">
        {{ t('customerOrganizations.hint') }}
      </p>
      <p v-if="error" class="text-xs text-destructive" role="alert">{{ error }}</p>
    </form>

    <section
      v-if="recent.length"
      class="flex flex-col gap-2"
      aria-labelledby="recent-organizations"
    >
      <h2 id="recent-organizations" class="text-xs text-muted-foreground">
        {{ t('customerOrganizations.recent') }}
      </h2>
      <div class="overflow-x-auto rounded-card border border-border bg-card">
        <table class="w-full text-left text-[13px]">
          <thead class="bg-muted/50 text-xs text-muted-foreground">
            <tr>
              <th class="px-3.5 py-2.5 font-normal">
                {{ t('customerOrganizations.columns.organization') }}
              </th>
              <th class="px-3.5 py-2.5 font-normal">
                {{ t('customerOrganizations.columns.primaryOffer') }}
              </th>
              <th class="px-3.5 py-2.5 font-normal">
                {{ t('customerOrganizations.columns.opened') }}
              </th>
              <th class="px-3.5 py-2.5">
                <span class="sr-only">{{ t('customerOrganizations.open') }}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="one in recent" :key="one.id" class="border-t border-border">
              <td class="px-3.5 py-3 font-mono text-xs">{{ one.id }}</td>
              <td class="px-3.5 py-3">
                <template v-if="one.primaryOffer">
                  {{
                    t('customerOrganizations.offerRevision', {
                      name: one.primaryOffer.name,
                      revision: one.primaryOffer.revision,
                    })
                  }}
                </template>
                <span v-else class="text-muted-foreground">{{
                  t('customerOrganizations.noPrimaryOffer')
                }}</span>
              </td>
              <td class="px-3.5 py-3 text-muted-foreground">{{ opened(one.openedAt) }}</td>
              <td class="px-3.5 py-3 text-right">
                <component
                  :is="NuxtLink"
                  :to="host.href('customerOrganization', { organization: one.id }) ?? undefined"
                  class="rounded-control font-medium outline-none hover:underline focus-ring"
                  :aria-label="t('customerOrganizations.openOne', { id: one.id })"
                >
                  {{ t('customerOrganizations.open') }}
                </component>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>
