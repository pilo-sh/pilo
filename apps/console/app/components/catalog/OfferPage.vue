<script setup lang="ts">
import { ArrowLeft, Pencil } from '@lucide/vue';
import { Button } from '~/components/trame/ui/button';
import { CONSOLE_ROUTES, OFFER_TABS } from '~/console.constants';

// One offer: its name, kind, status, key, group, current revision and creation date, then the
// tab asked for (revisions, prices or translations). Owners and admins stop offering it to new
// customers or offer it again (existing customers keep it). An unknown offer goes back to the list.
const props = defineProps<{ tab: 'revisions' | 'prices' | 'translations' }>();
const { t, locale } = useI18n();
const route = useRoute();
const key = computed(() => String(route.params.offer));
const { offer, refresh, setActive } = useCatalogOffer(key);
const { session } = useAdminSession();
onMounted(() => void refresh());

watchEffect(() => {
  if (offer.value === null) {
    void navigateTo(CONSOLE_ROUTES.offers, { replace: true });
  }
});
useHead({ title: () => offer.value?.name ?? t('offers.title') });
useBreadcrumb(() => [
  { label: t('offers.title'), to: CONSOLE_ROUTES.offers },
  { label: offer.value?.name ?? key.value },
]);

const host = useBlockHost();
const editable = computed(() => roleAllows(session.value?.admin.role, 'offerActivate'));
const edit = computed(() => host.href('offerEdit', { offer: key.value }));
const pending = ref(false);
const error = ref<string>();
async function toggle() {
  if (!offer.value) {
    return;
  }
  pending.value = true;
  error.value = undefined;
  const answer = await setActive(!offer.value.active);
  pending.value = false;
  if (!answer.ok) {
    error.value = t(errorKey(answer.code));
  }
}

const counts = computed(() =>
  offer.value
    ? {
        revisions: offer.value.revisions.length,
        prices: offer.value.prices.length,
        translations: offer.value.revisions.find(
          (revision) => revision.number === offer.value?.currentRevision,
        )?.translations.length,
      }
    : {},
);
const created = computed(() =>
  offer.value
    ? new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium' }).format(
        new Date(offer.value.createdAt),
      )
    : '',
);
</script>

<template>
  <div v-if="offer" class="flex w-full max-w-270 flex-col gap-5">
    <header class="flex flex-col gap-2">
      <NuxtLink
        :to="CONSOLE_ROUTES.offers"
        class="focus-ring inline-flex w-fit items-center gap-1 rounded-sm text-xs text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft class="size-3.5" aria-hidden="true" />{{ t('offers.title') }}
      </NuxtLink>
      <div class="flex flex-col gap-3 sm:flex-row sm:items-start">
        <div class="flex min-w-0 flex-1 flex-col gap-1.5">
          <div class="flex flex-wrap items-center gap-2">
            <h1 class="text-2xl leading-[1.15] font-semibold tracking-[-0.02em] break-words">
              {{ offer.name }}
            </h1>
            <span class="rounded-pill border border-border px-2 py-0.5 text-xs font-medium">
              {{ t(`offers.kinds.${offer.kind}`) }}
            </span>
            <StatusPill
              :tone="offer.active ? 'success' : 'neutral'"
              :label="t(offer.active ? 'offers.active' : 'offers.inactive')"
            />
          </div>
          <p class="text-xs leading-normal text-muted-foreground">
            <span class="font-mono">{{ offer.key }}</span>
            <template v-if="offer.group">
              · {{ t('offer.group') }} <span class="font-mono">{{ offer.group }}</span>
            </template>
            · {{ t('offer.currentRevision', { number: offer.currentRevision }) }} ·
            {{ t('offer.created', { date: created }) }}
          </p>
        </div>
        <div class="flex shrink-0 gap-2">
          <Button v-if="edit" variant="outline" as-child>
            <NuxtLink :to="edit"><Pencil aria-hidden="true" />{{ t('offer.edit') }}</NuxtLink>
          </Button>
          <Button v-if="editable" variant="outline" :disabled="pending" @click="toggle">
            {{ t(offer.active ? 'offer.deactivate' : 'offer.activate') }}
          </Button>
        </div>
      </div>
      <p
        v-if="error"
        role="alert"
        class="rounded-control border border-destructive-border bg-destructive/5 px-3 py-2 text-[13px] text-destructive"
      >
        {{ error }}
      </p>
      <p v-else-if="!offer.active" class="text-xs text-muted-foreground">
        {{ t('offer.inactiveLead') }}
      </p>
    </header>

    <ConsoleTabs
      :tabs="OFFER_TABS"
      prefix="offer.tabs"
      :label="offer.name"
      :record="{ offer: offer.key }"
      :counts="counts"
      :current-id="props.tab"
      count-tone="muted"
    />

    <OfferRevisionsTab v-if="props.tab === 'revisions'" :offer="offer" />
    <OfferPricesTab v-else-if="props.tab === 'prices'" :offer="offer" />
    <OfferTranslationsTab v-else :offer="offer" />
  </div>
</template>
