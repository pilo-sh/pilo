<script setup lang="ts">
import { ChevronRight } from '@lucide/vue';
import { Button } from '~/components/trame/ui/button';
import { Input } from '~/components/trame/ui/input';
import { NuxtLink } from '#components';
import type { CustomerOrganization } from '~/console.types';

// Every organization of the instance, newest first: found by id, owner email or name, opened by a
// click. A page at a time, then « Load more ».
const { t, locale } = useI18n();
const host = useBlockHost();
const { organizations, more, pending, failure, search, loadMore } = useCustomerOrganizations();
onMounted(() => search(''));

const query = ref('');
const searched = ref('');

async function submit() {
  searched.value = query.value.trim();
  await search(searched.value);
}

// Under the title: the owner's email; « Personal » when the title is already that email.
const subtitle = (one: CustomerOrganization) =>
  one.name === null
    ? t('customerOrganizations.personal')
    : (one.owner?.email ?? t('customerOrganizations.noOwner'));

const created = (at: string) =>
  new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium' }).format(new Date(at));
</script>

<template>
  <div class="flex flex-col gap-4">
    <form class="flex gap-2" role="search" novalidate @submit.prevent="submit">
      <label for="organization-search" class="sr-only">{{
        t('customerOrganizations.search')
      }}</label>
      <Input
        id="organization-search"
        v-model="query"
        type="search"
        autocomplete="off"
        spellcheck="false"
        class="min-w-0 flex-1"
        :placeholder="t('customerOrganizations.search')"
      />
      <Button type="submit" variant="outline" :disabled="pending">
        {{ t('customerOrganizations.find') }}
      </Button>
    </form>

    <p v-if="failure" class="text-xs text-destructive" role="alert">
      {{
        t(failure.status === 400 ? 'customerOrganizations.searchInvalid' : errorKey(failure.code))
      }}
    </p>

    <p
      v-else-if="organizations?.length === 0"
      class="rounded-card border border-dashed border-border px-5 py-6 text-center text-[13px] text-muted-foreground"
      role="status"
    >
      {{
        searched
          ? t('customerOrganizations.noMatch', { query: searched })
          : t('customerOrganizations.none')
      }}
    </p>

    <ul
      v-else-if="organizations"
      class="overflow-hidden rounded-card border border-border bg-card"
      :aria-label="t('customerOrganizations.title')"
    >
      <li
        v-for="one in organizations"
        :key="one.id"
        class="border-t border-border first:border-t-0"
      >
        <component
          :is="NuxtLink"
          :to="host.href('customerOrganization', { organization: one.id }) ?? undefined"
          class="flex items-center gap-3 px-3.5 py-3 outline-none hover:bg-muted/50 focus-visible:bg-muted/50 focus-ring"
        >
          <span
            class="flex size-8 shrink-0 items-center justify-center rounded-control border border-border bg-muted text-xs font-medium text-muted-foreground"
            aria-hidden="true"
          >
            {{ organizationInitials(one.name, one.owner?.email) }}
          </span>
          <span class="flex min-w-0 flex-1 flex-col gap-0.5">
            <span class="truncate text-[13px] font-semibold">
              {{ one.name ?? one.owner?.email ?? t('customerOrganizations.personal') }}
            </span>
            <span class="truncate text-xs text-muted-foreground">
              {{ subtitle(one) }}
            </span>
          </span>
          <span class="hidden shrink-0 flex-col items-end gap-0.5 text-xs sm:flex">
            <span>{{ t('customerOrganizations.members', one.memberCount) }}</span>
            <span class="text-muted-foreground">{{ created(one.createdAt) }}</span>
          </span>
          <ChevronRight class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </component>
      </li>
    </ul>

    <div v-if="organizations?.length" class="flex items-center justify-between gap-3">
      <p class="text-xs text-muted-foreground">{{ t('customerOrganizations.newestFirst') }}</p>
      <Button v-if="more" type="button" variant="outline" :disabled="pending" @click="loadMore">
        {{ t('customerOrganizations.loadMore') }}
      </Button>
    </div>
  </div>
</template>
