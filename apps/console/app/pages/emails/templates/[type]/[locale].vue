<script setup lang="ts">
import { CONSOLE_ROUTES } from '~/console.constants';
import type { EmailTemplate } from '~/console.types';

// One email template in one language. A language reset to built-in that has no built-in text
// (one the instance added) has no template left: the page goes back to the list.
const { t } = useI18n();
const route = useRoute();
const { templates, refresh, read } = useEmailTemplates();

const type = computed(() => String(route.params.type));
const locale = computed(() => String(route.params.locale));
const template = shallowRef<EmailTemplate>();
const missing = ref(false);

const name = computed(() =>
  template.value
    ? t(`emailTemplates.types.${template.value.type}.name`)
    : t('emailTemplates.title'),
);
useHead({ title: name });
useBreadcrumb(() => [
  { label: t('emails.title'), to: CONSOLE_ROUTES.emailTemplates },
  { label: name.value },
]);

// The languages this email exists in, the current one included.
const locales = computed(() =>
  [
    ...new Set([
      ...(templates.value ?? []).filter((one) => one.type === type.value).map((one) => one.locale),
      locale.value,
    ]),
  ].toSorted((a, b) => (a === 'en' ? -1 : b === 'en' ? 1 : a.localeCompare(b))),
);

async function load() {
  const answer = await read(type.value, locale.value);
  if (answer.ok) {
    template.value = answer.data;
    missing.value = false;
    return;
  }
  if (answer.status === 404 && template.value) {
    await navigateTo(CONSOLE_ROUTES.emailTemplates);
    return;
  }
  missing.value = true;
}

watch([type, locale], () => void load());
onMounted(() => {
  void load();
  if (!templates.value) {
    void refresh();
  }
});
</script>

<template>
  <EmailTemplateEditor
    v-if="template"
    :key="`${template.type}:${template.locale}`"
    :template="template"
    :locales="locales"
    @changed="load"
  />
  <p
    v-else-if="missing"
    class="rounded-card border border-dashed border-border px-4 py-8 text-center text-[13px] text-muted-foreground"
  >
    {{ t('errors.emailTemplateNotFound') }}
  </p>
</template>
