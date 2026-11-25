<script setup lang="ts">
import { Button } from '~/components/trame/ui/button';
import { fieldVariants } from '~/components/trame/ui/lib/controls';
import type { CatalogOffer } from '~/console.types';

// What customers read on pricing pages, for one revision (the current one first): one row per
// language of the catalog settings, and any other the revision is translated into. Without a
// translation, customers see the internal name. Owners and admins write or correct each one. The
// revision shown follows the address (`?revision=`), so a sheet closed comes back to it.
const props = defineProps<{ offer: CatalogOffer }>();
const { t, locale } = useI18n();
const { locales } = useCatalogOffer(() => props.offer.key);

const route = useRoute();
const router = useRouter();
const host = useBlockHost();
// Under a translation's sheet, the revision is in the path.
const asked = Number(route.query.revision ?? route.params.revision);
const number = ref(
  props.offer.revisions.some((one) => one.number === asked) ? asked : props.offer.currentRevision,
);
watch(number, (value) => void router.replace({ query: { ...route.query, revision: value } }));
const write = (code: string) =>
  host.href('offerTranslation', { offer: props.offer.key, revision: number.value, locale: code });
const revisions = computed(() => props.offer.revisions.toSorted((a, b) => b.number - a.number));
const revision = computed(() => props.offer.revisions.find((one) => one.number === number.value));
const rows = computed(() =>
  revision.value
    ? revisionLocales(revision.value, locales.value).map((code) => ({
        code,
        translation: revision.value?.translations.find((one) => one.locale === code),
      }))
    : [],
);
const updated = (at: string) =>
  new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium' }).format(new Date(at));
// The language's name in the console's language, capitalized (« Anglais »); the code if unknown.
const language = (code: string) => {
  try {
    const name = new Intl.DisplayNames([locale.value], { type: 'language' }).of(code) ?? code;
    return `${name.charAt(0).toLocaleUpperCase(locale.value)}${name.slice(1)}`;
  } catch {
    return code;
  }
};
</script>

<template>
  <div class="flex flex-col gap-4">
    <div class="flex flex-col gap-3 sm:flex-row sm:items-start">
      <div class="flex min-w-0 flex-1 flex-col gap-1">
        <h2 class="text-base font-semibold">{{ t('offer.translations.title', { number }) }}</h2>
        <p class="text-[13px] text-muted-foreground">{{ t('offer.translations.lead') }}</p>
      </div>
      <div class="w-full sm:w-52">
        <select
          v-model="number"
          :class="fieldVariants()"
          :aria-label="t('offer.revisions.revision')"
        >
          <option v-for="one in revisions" :key="one.number" :value="one.number">
            {{
              t(
                one.number === offer.currentRevision
                  ? 'offer.translations.currentOption'
                  : 'offers.revisionNumber',
                {
                  number: one.number,
                },
              )
            }}
          </option>
        </select>
      </div>
    </div>

    <div class="overflow-x-auto rounded-card border border-border bg-card">
      <table v-if="rows.length" class="w-full min-w-170 text-left text-[13px]">
        <thead class="bg-muted text-xs text-muted-foreground">
          <tr class="h-9.5 border-b border-border">
            <th scope="col" class="w-40 pr-3 pl-4 font-medium">
              {{ t('offer.translations.language') }}
            </th>
            <th scope="col" class="w-36 pr-3 font-medium">{{ t('offerNew.name') }}</th>
            <th scope="col" class="pr-3 font-medium">
              {{ t('offer.translations.shortDescription') }}
            </th>
            <th scope="col" class="w-24 pr-3 font-medium">
              {{ t('offer.translations.highlights') }}
            </th>
            <th scope="col" class="w-32 pr-3 font-medium">{{ t('offer.translations.updated') }}</th>
            <th scope="col" class="w-28 pr-4">
              <span class="sr-only">{{ t('offer.translations.actions') }}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="row.code" class="h-12 border-b border-border last:border-0">
            <td class="pr-3 pl-4">
              <span class="font-semibold">{{ language(row.code) }}</span>
              <span class="ml-1.5 font-mono text-xs text-muted-foreground">{{ row.code }}</span>
            </td>
            <template v-if="row.translation">
              <td class="pr-3 break-words">{{ row.translation.name }}</td>
              <td class="pr-3 break-words">{{ row.translation.shortDescription ?? '—' }}</td>
              <td class="pr-3 tabular-nums">{{ row.translation.highlights.length }}</td>
              <td class="pr-3">{{ updated(row.translation.updatedAt) }}</td>
            </template>
            <template v-else>
              <td class="pr-3 text-muted-foreground">—</td>
              <td class="pr-3 text-muted-foreground">{{ t('offer.translations.missing') }}</td>
              <td class="pr-3 text-muted-foreground">—</td>
              <td class="pr-3 text-muted-foreground">—</td>
            </template>
            <td class="pr-4 text-right">
              <NuxtLink
                v-if="write(row.code) && row.translation"
                :to="write(row.code)!"
                class="focus-ring rounded-sm font-medium hover:underline"
                :aria-label="t('offer.translations.editNamed', { language: language(row.code) })"
              >
                {{ t('offer.translations.edit') }}
              </NuxtLink>
              <Button v-else-if="write(row.code)" variant="outline" size="sm" as-child>
                <NuxtLink
                  :to="write(row.code)!"
                  :aria-label="
                    t('offer.translations.translateNamed', { language: language(row.code) })
                  "
                >
                  {{ t('offer.translations.translate') }}
                </NuxtLink>
              </Button>
            </td>
          </tr>
        </tbody>
      </table>
      <p v-else class="px-4 py-6 text-[13px] text-muted-foreground">
        {{ t('offer.translations.none') }}
      </p>
    </div>
    <p class="text-xs text-muted-foreground">{{ t('offer.translations.foot') }}</p>
  </div>
</template>
