<script setup lang="ts">
import { ChevronRight } from '@lucide/vue';
import { EMAIL_TEMPLATE_GROUPS, STATUS_TONE_CLASSES } from '~/console.constants';
import type { EmailTemplateRow } from '~/console.types';

// The emails Platform sends, by area: per language, whether the instance customized it or the
// built-in text applies. English and French come built in; another language shows once one email
// is written in it. A row opens the editor in the console's language when the email has it.
const { t, locale } = useI18n();
const host = useBlockHost();
const { templates, refresh } = useEmailTemplates();
onMounted(() => void refresh());

const NuxtLink = resolveComponent('NuxtLink');
const tone = STATUS_TONE_CLASSES.info;
const locales = computed(() =>
  [...new Set((templates.value ?? []).map((template) => template.locale))].toSorted((a, b) =>
    a === 'en' ? -1 : b === 'en' ? 1 : a.localeCompare(b),
  ),
);

const groups = computed(() =>
  EMAIL_TEMPLATE_GROUPS.map((group) => ({
    id: group.id,
    rows: group.types.flatMap((type): EmailTemplateRow[] => {
      const own = (templates.value ?? []).filter((template) => template.type === type);
      if (!own.length) {
        return [];
      }
      const opened = own.find((template) => template.locale === locale.value) ?? own[0]!;
      return [
        {
          type,
          to: host.href('emailTemplate', { type, locale: opened.locale }),
          locales: locales.value.map((code) => ({
            locale: code,
            customized: own.find((template) => template.locale === code)?.customized,
          })),
        },
      ];
    }),
  })).filter((group) => group.rows.length > 0),
);
</script>

<template>
  <template v-if="templates">
    <p class="text-[13px] leading-normal text-muted-foreground">{{ t('emailTemplates.lead') }}</p>
    <section
      v-for="group in groups"
      :key="group.id"
      class="flex flex-col gap-2"
      :aria-labelledby="`email-group-${group.id}`"
    >
      <h2
        :id="`email-group-${group.id}`"
        class="text-xs leading-[1.4] font-medium text-muted-foreground"
      >
        {{ t(`emailTemplates.groups.${group.id}`) }}
      </h2>
      <ul class="overflow-hidden rounded-card border border-border bg-card">
        <li v-for="row in group.rows" :key="row.type" class="border-b border-border last:border-0">
          <component
            :is="row.to ? NuxtLink : 'div'"
            :to="row.to ?? undefined"
            class="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-4"
            :class="row.to && 'focus-ring hover:bg-muted/60'"
          >
            <span class="flex min-w-0 flex-1 flex-col gap-0.5">
              <span class="text-[13px] leading-normal font-semibold">
                {{ t(`emailTemplates.types.${row.type}.name`) }}
              </span>
              <span class="text-xs leading-[1.45] text-muted-foreground">
                {{ t(`emailTemplates.types.${row.type}.lead`) }}
              </span>
            </span>
            <span class="flex flex-wrap items-center gap-x-5 gap-y-1">
              <span
                v-for="cell in row.locales"
                :key="cell.locale"
                class="inline-flex min-w-25 items-center gap-1.5 text-xs leading-[1.45]"
              >
                <abbr
                  :title="languageName(cell.locale, locale)"
                  class="font-mono text-[11px] text-subtle-foreground no-underline uppercase"
                >
                  {{ cell.locale }}
                </abbr>
                <span
                  v-if="cell.customized"
                  class="inline-flex items-center gap-1.5 rounded-pill px-2 py-0.5 font-medium"
                  :class="tone.pill"
                >
                  {{ t('emailTemplates.customized') }}
                </span>
                <span v-else-if="cell.customized === false" class="text-muted-foreground">
                  {{ t('emailTemplates.builtIn') }}
                </span>
                <span v-else class="text-muted-foreground">
                  <span aria-hidden="true">—</span>
                  <span class="sr-only">{{ t('emailTemplates.missing') }}</span>
                </span>
              </span>
            </span>
            <ChevronRight
              v-if="row.to"
              class="hidden size-4 shrink-0 text-muted-foreground sm:block"
              aria-hidden="true"
            />
          </component>
        </li>
      </ul>
    </section>
    <p class="text-xs leading-[1.45] text-muted-foreground">{{ t('emailTemplates.note') }}</p>
  </template>
</template>
