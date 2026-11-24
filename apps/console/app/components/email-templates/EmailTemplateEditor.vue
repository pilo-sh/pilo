<script setup lang="ts">
import { ArrowLeft } from '@lucide/vue';
import { Button } from '~/components/trame/ui/button';
import { Input } from '~/components/trame/ui/input';
import { fieldVariants } from '~/components/trame/ui/lib/controls';
import { CONSOLE_ROUTES, EMAIL_TEMPLATE_VIEWS, STATUS_TONE_CLASSES } from '~/console.constants';
import type { EmailTemplate, EmailTemplateView } from '~/console.types';

// One email in one language: its subject, its HTML and its plain text (both are sent), and a
// preview of the HTML with sample values. Owners and admins save it as the instance's own, or
// reset it to the built-in text; a read-only admin reads it. A variable is inserted where the
// cursor was, in the subject or the body last typed in.
const props = defineProps<{ template: EmailTemplate; locales: string[] }>();
const emit = defineEmits<{ changed: [] }>();
const { t, locale: consoleLocale } = useI18n();
const host = useBlockHost();
const { session } = useAdminSession();
const { save, reset } = useEmailTemplates();

const editable = computed(() => roleAllows(session.value?.admin.role, 'emailTemplateEdit'));
const form = reactive({ subject: '', html: '', text: '' });
watch(
  () => props.template,
  (template) =>
    Object.assign(form, { subject: template.subject, html: template.html, text: template.text }),
  { immediate: true },
);
const dirty = computed(
  () =>
    form.subject !== props.template.subject ||
    form.html !== props.template.html ||
    form.text !== props.template.text,
);

const view = ref<EmailTemplateView>('html');
const pending = ref(false);
const status = ref<{ ok: boolean; text: string }>();
const refused = ref<string[]>([]);
const invalid = (field: string) => refused.value.includes(field) || undefined;

const name = computed(() => t(`emailTemplates.types.${props.template.type}.name`));
const language = (code: string) => languageName(code, consoleLocale.value);
const tone = computed(() =>
  props.template.customized ? STATUS_TONE_CLASSES.info : STATUS_TONE_CLASSES.neutral,
);
const preview = computed(
  () =>
    `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;padding:24px;font:14px/1.6 system-ui,sans-serif;color:#1a1a1a;background:#fff}a{color:#1d4ed8}</style></head><body>${previewHtml(form.html)}</body></html>`,
);

// Where a variable goes: the field last focused, at its cursor.
type Part = 'subject' | 'html' | 'text';
const last = ref<{ part: Part; element: HTMLInputElement | HTMLTextAreaElement }>();
function remember(part: Part, event: FocusEvent) {
  last.value = { part, element: event.target as HTMLInputElement | HTMLTextAreaElement };
}
const placeholder = (variable: string) => `{{${variable}}}`;
async function insert(variable: string) {
  // A body hidden behind another view does not take it: the one shown does.
  const shown = (part: Part) => part === 'subject' || part === view.value;
  const target = last.value && shown(last.value.part) ? last.value : undefined;
  const part: Part = target?.part ?? (view.value === 'text' ? 'text' : 'html');
  const text = placeholder(variable);
  const value = form[part];
  const start = target?.element.selectionStart ?? value.length;
  const end = target?.element.selectionEnd ?? value.length;
  form[part] = `${value.slice(0, start)}${text}${value.slice(end)}`;
  if (part !== 'subject' && view.value === 'preview') {
    view.value = part;
  }
  await nextTick();
  const element = target?.element;
  if (element?.isConnected) {
    element.focus();
    element.setSelectionRange(start + text.length, start + text.length);
  }
}

function switchLocale(event: Event) {
  const to = host.href('emailTemplate', {
    type: props.template.type,
    locale: (event.target as HTMLSelectElement).value,
  });
  if (to) {
    void navigateTo(to);
  }
}

async function submit() {
  status.value = undefined;
  refused.value = [];
  const content = { subject: form.subject.trim(), html: form.html, text: form.text };
  const missing = (['subject', 'html', 'text'] as const).filter((part) => !content[part].trim());
  if (missing.length) {
    status.value = { ok: false, text: t('errors.invalid') };
    refused.value = [...missing];
    return;
  }
  const unknown = unknownVariables(content, props.template.variables);
  if (unknown.length) {
    status.value = {
      ok: false,
      text: t('emailTemplate.unknown', {
        unknown: unknown.map((one) => `{{${one}}}`).join(', '),
      }),
    };
    return;
  }
  pending.value = true;
  const answer = await save(props.template.type, props.template.locale, content);
  pending.value = false;
  if (!answer.ok) {
    status.value = { ok: false, text: t(errorKey(answer.code)) };
    refused.value = answer.fields;
    return;
  }
  status.value = { ok: true, text: t('emailTemplate.saved') };
  emit('changed');
}

async function resetToBuiltIn() {
  status.value = undefined;
  pending.value = true;
  const answer = await reset(props.template.type, props.template.locale);
  pending.value = false;
  if (!answer.ok) {
    status.value = { ok: false, text: t(errorKey(answer.code)) };
    return;
  }
  status.value = { ok: true, text: t('emailTemplate.resetDone') };
  emit('changed');
}
</script>

<template>
  <form class="flex flex-col gap-5" novalidate @submit.prevent="submit">
    <header class="flex flex-col gap-3 sm:flex-row sm:items-end">
      <div class="flex min-w-0 flex-1 flex-col gap-1.5">
        <NuxtLink
          :to="CONSOLE_ROUTES.emailTemplates"
          class="focus-ring inline-flex w-fit items-center gap-1 rounded-control text-xs leading-[1.45] text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft class="size-3" aria-hidden="true" />{{ t('emailTemplates.title') }}
        </NuxtLink>
        <div class="flex flex-wrap items-center gap-2.5">
          <h1 class="text-2xl leading-[1.15] font-semibold tracking-[-0.02em] break-words">
            {{ name }}
          </h1>
          <span
            class="inline-flex items-center gap-1.5 rounded-pill px-2 py-0.5 text-xs leading-[1.45] font-medium"
            :class="tone.pill"
          >
            <span class="size-1.5 rounded-pill" :class="tone.dot" />
            {{ t(template.customized ? 'emailTemplates.customized' : 'emailTemplates.builtIn') }}
          </span>
        </div>
        <p class="font-mono text-xs leading-[1.45] text-muted-foreground">{{ template.type }}</p>
      </div>
      <div class="flex flex-wrap items-center gap-2 sm:shrink-0 sm:flex-nowrap">
        <label for="email-template-locale" class="sr-only">{{ t('emailTemplate.language') }}</label>
        <select
          id="email-template-locale"
          :value="template.locale"
          :class="[fieldVariants(), 'w-40']"
          @change="switchLocale"
        >
          <option v-for="code in locales" :key="code" :value="code">{{ language(code) }}</option>
        </select>
        <template v-if="editable">
          <Button
            v-if="template.customized"
            type="button"
            variant="outline"
            :disabled="pending"
            @click="resetToBuiltIn"
          >
            {{ t('emailTemplate.reset') }}
          </Button>
          <Button type="submit" :disabled="pending || !dirty">{{ t('emailTemplate.save') }}</Button>
        </template>
      </div>
    </header>

    <p
      v-if="status"
      :role="status.ok ? 'status' : 'alert'"
      class="rounded-control px-3 py-2 text-[13px]"
      :class="
        status.ok
          ? 'bg-success-soft text-success-foreground'
          : 'border border-destructive-border bg-destructive/5 text-destructive'
      "
    >
      {{ status.text }}
    </p>

    <div class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_15.5rem] lg:items-start">
      <div class="flex min-w-0 flex-col gap-4">
        <div class="flex flex-col gap-1.5">
          <label for="email-template-subject" class="text-xs leading-[1.4] font-medium">
            {{ t('emailTemplate.subject') }}
          </label>
          <Input
            id="email-template-subject"
            v-model="form.subject"
            :readonly="!editable"
            autocomplete="off"
            :aria-invalid="invalid('subject')"
            @focus="remember('subject', $event)"
          />
        </div>

        <div class="flex flex-col gap-2">
          <div
            role="tablist"
            :aria-label="t('emailTemplate.body')"
            class="inline-flex w-fit gap-0.5 rounded-control bg-muted p-0.5"
          >
            <button
              v-for="one in EMAIL_TEMPLATE_VIEWS"
              :id="`email-template-tab-${one}`"
              :key="one"
              type="button"
              role="tab"
              :aria-selected="view === one"
              aria-controls="email-template-panel"
              class="focus-ring h-7 rounded-[calc(var(--radius-control)-2px)] px-2.5 text-xs font-medium"
              :class="
                view === one
                  ? 'bg-card text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              "
              @click="view = one"
            >
              {{ t(`emailTemplate.views.${one}`) }}
            </button>
          </div>
          <div
            id="email-template-panel"
            role="tabpanel"
            :aria-labelledby="`email-template-tab-${view}`"
          >
            <textarea
              v-if="view !== 'preview'"
              :key="view"
              v-model="form[view]"
              :readonly="!editable"
              :aria-label="t(`emailTemplate.views.${view}`)"
              :aria-invalid="invalid(view)"
              spellcheck="false"
              :class="[
                fieldVariants(),
                'h-auto min-h-80 resize-y py-2.5 font-mono text-[12.5px] leading-[1.6]',
              ]"
              @focus="remember(view, $event)"
            />
            <div v-else class="rounded-card border border-border bg-muted p-4">
              <iframe
                :title="t('emailTemplate.views.preview')"
                :srcdoc="preview"
                sandbox=""
                class="h-80 w-full rounded-control border border-border bg-white"
              />
            </div>
          </div>
          <p class="text-xs leading-[1.45] text-muted-foreground">{{ t('emailTemplate.both') }}</p>
          <p v-if="view === 'preview'" class="text-xs leading-[1.45] text-muted-foreground">
            {{ t('emailTemplate.previewNote') }}
          </p>
        </div>
      </div>

      <aside
        class="flex flex-col gap-3 rounded-card border border-border bg-card p-4"
        aria-labelledby="email-template-variables"
      >
        <div class="flex flex-col gap-1">
          <h2 id="email-template-variables" class="text-[13px] leading-normal font-semibold">
            {{ t('emailTemplate.variables') }}
          </h2>
          <p class="text-xs leading-[1.45] text-muted-foreground">
            {{ t(editable ? 'emailTemplate.variablesLead' : 'emailTemplate.variablesReadOnly') }}
          </p>
        </div>
        <ul class="flex flex-col gap-2.5">
          <li v-for="variable in template.variables" :key="variable" class="flex flex-col gap-1">
            <component
              :is="editable ? 'button' : 'code'"
              :type="editable ? 'button' : undefined"
              class="w-fit rounded-control bg-muted px-1.5 py-0.5 font-mono text-[11.5px] leading-[1.45]"
              :class="editable && 'focus-ring hover:bg-border'"
              @click="editable && insert(variable)"
              v-text="placeholder(variable)"
            />
            <span class="text-xs leading-[1.45] text-muted-foreground">
              {{ t(`emailTemplate.variableHints.${variable}`) }}
            </span>
          </li>
        </ul>
        <p class="border-t border-border pt-3 text-xs leading-[1.45] text-muted-foreground">
          {{ t('emailTemplate.fallback', { language: language(template.locale) }) }}
        </p>
      </aside>
    </div>
  </form>
</template>
