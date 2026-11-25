<script setup lang="ts">
import { Plus, X } from '@lucide/vue';
import { Button } from '~/components/trame/ui/button';
import { Input } from '~/components/trame/ui/input';
import { fieldVariants } from '~/components/trame/ui/lib/controls';
import { MAX_SUPPORTED_LOCALES } from '~/console.constants';
import type { CatalogGroupSummary, CatalogSettings } from '~/console.types';

// The rules of the whole catalog: the group whose active offer is each organization's primary
// offer, the languages offers are translated into and the default one, and when an upgrade or a
// downgrade takes effect. One Save sends what changed; a read-only admin sees them.
const props = defineProps<{ settings: CatalogSettings; groups: CatalogGroupSummary[] }>();
const { t, locale } = useI18n();
const { session } = useAdminSession();
const { save } = useCatalogSettings();

const editable = computed(() => roleAllows(session.value?.admin.role, 'catalogSettingsEdit'));
const form = ref({
  primaryGroupKey: props.settings.primaryGroupKey,
  defaultLocale: props.settings.defaultLocale,
  supportedLocales: [...props.settings.supportedLocales],
  upgradeTiming: props.settings.upgradeTiming,
  downgradeTiming: props.settings.downgradeTiming,
});
const adding = ref(false);
const typed = ref('');
const typedRefused = ref(false);
const pending = ref(false);
const status = ref<{ ok: boolean; text: string }>();
const refused = ref<string[]>([]);
const languageInput = useTemplateRef<{ $el: HTMLInputElement }>('language');

// Adding the first language keeps the default listed, so the default stays one of them.
function addLanguage() {
  const code = normalizeLocale(typed.value);
  if (!code) {
    typedRefused.value = false;
    adding.value = false;
    return;
  }
  if (!isLocale(code)) {
    typedRefused.value = true;
    return;
  }
  const list = form.value.supportedLocales;
  const start = list.length ? list : [form.value.defaultLocale];
  form.value.supportedLocales = [...new Set([...start, code])].slice(0, MAX_SUPPORTED_LOCALES);
  typed.value = '';
  typedRefused.value = false;
}
function openAdding() {
  adding.value = true;
  void nextTick(() => languageInput.value?.$el.focus());
}
function removeLanguage(code: string) {
  form.value.supportedLocales = form.value.supportedLocales.filter((one) => one !== code);
}
function languageKey(event: KeyboardEvent) {
  if (event.key === 'Enter') {
    event.preventDefault();
    addLanguage();
  } else if (event.key === 'Escape') {
    typed.value = '';
    typedRefused.value = false;
    adding.value = false;
  }
}

const defaultOutside = computed(() => settingsProblems(form.value).includes('defaultOutside'));

async function submit() {
  status.value = undefined;
  refused.value = settingsProblems(form.value);
  if (refused.value.length) {
    status.value = { ok: false, text: t('errors.invalid') };
    return;
  }
  const changes = settingsChanges(form.value, props.settings);
  if (!Object.keys(changes).length) {
    status.value = { ok: true, text: t('catalogSettings.unchanged') };
    return;
  }
  pending.value = true;
  const answer = await save(changes);
  pending.value = false;
  status.value = answer.ok
    ? { ok: true, text: t('catalogSettings.saved') }
    : { ok: false, text: t(errorKey(answer.code)) };
}
</script>

<template>
  <form class="flex flex-col gap-5" novalidate @submit.prevent="submit">
    <section
      class="flex flex-col gap-3.5 rounded-card border border-border bg-card p-5"
      aria-labelledby="settings-primary"
    >
      <div class="flex flex-col gap-1">
        <h2 id="settings-primary" class="text-[13px] font-semibold">
          {{ t('catalogSettings.primary.title') }}
        </h2>
        <p id="settings-primary-lead" class="text-xs leading-[1.45] text-muted-foreground">
          {{ t('catalogSettings.primary.lead') }}
        </p>
      </div>
      <select
        v-model="form.primaryGroupKey"
        :class="fieldVariants()"
        :disabled="!editable"
        aria-labelledby="settings-primary"
        aria-describedby="settings-primary-lead"
      >
        <option :value="null">{{ t('catalogSettings.primary.none') }}</option>
        <option v-for="group in groups" :key="group.key" :value="group.key">
          {{ group.name }} ({{ group.key }})
        </option>
      </select>
    </section>

    <section
      class="flex flex-col gap-3.5 rounded-card border border-border bg-card p-5"
      aria-labelledby="settings-languages"
    >
      <div class="flex flex-col gap-1">
        <h2 id="settings-languages" class="text-[13px] font-semibold">
          {{ t('catalogSettings.languages.title') }}
        </h2>
        <p class="text-xs leading-[1.45] text-muted-foreground">
          {{ t('catalogSettings.languages.lead') }}
        </p>
      </div>
      <div class="flex flex-col gap-2">
        <p id="settings-supported" class="text-xs font-medium">
          {{ t('catalogSettings.languages.supported') }}
        </p>
        <ul class="flex flex-wrap items-center gap-1.5" aria-labelledby="settings-supported">
          <li
            v-for="code in form.supportedLocales"
            :key="code"
            class="inline-flex items-center gap-1 rounded-sm border border-border py-0.5 pr-0.5 pl-2 font-mono text-xs"
            :title="languageName(code, locale)"
          >
            {{ code }}
            <button
              v-if="editable"
              type="button"
              class="focus-ring rounded-sm p-0.5 text-muted-foreground hover:text-foreground"
              :aria-label="
                t('catalogSettings.languages.remove', { language: languageName(code, locale) })
              "
              @click="removeLanguage(code)"
            >
              <X class="size-3" aria-hidden="true" />
            </button>
          </li>
          <li v-if="!form.supportedLocales.length" class="text-xs text-muted-foreground">
            {{ t('catalogSettings.languages.any') }}
          </li>
          <li v-if="editable">
            <Input
              v-if="adding"
              ref="language"
              v-model="typed"
              class="h-7 w-32 font-mono text-xs"
              autocomplete="off"
              spellcheck="false"
              placeholder="de, pt-BR"
              :aria-label="t('catalogSettings.languages.add')"
              :aria-invalid="typedRefused || undefined"
              aria-describedby="settings-language-refused"
              @keydown="languageKey"
              @blur="addLanguage"
            />
            <Button v-else type="button" variant="ghost" size="sm" @click="openAdding">
              <Plus aria-hidden="true" />{{ t('catalogSettings.languages.add') }}
            </Button>
          </li>
        </ul>
        <p v-if="typedRefused" id="settings-language-refused" class="text-xs text-destructive">
          {{ t('catalogSettings.languages.refused') }}
        </p>
      </div>
      <div class="flex flex-col gap-1.5">
        <label for="settings-default" class="text-xs font-medium">{{
          t('catalogSettings.languages.default')
        }}</label>
        <select
          v-if="form.supportedLocales.length"
          id="settings-default"
          v-model="form.defaultLocale"
          :class="fieldVariants()"
          :disabled="!editable"
          aria-describedby="settings-default-hint"
          :aria-invalid="defaultOutside || undefined"
        >
          <option v-if="defaultOutside" :value="form.defaultLocale" disabled>
            {{ languageName(form.defaultLocale, locale) }}
          </option>
          <option v-for="code in form.supportedLocales" :key="code" :value="code">
            {{ languageName(code, locale) }}
          </option>
        </select>
        <Input
          v-else
          id="settings-default"
          v-model="form.defaultLocale"
          class="font-mono"
          autocomplete="off"
          spellcheck="false"
          :disabled="!editable"
          aria-describedby="settings-default-hint"
          :aria-invalid="refused.includes('defaultLocale') || undefined"
          @blur="form.defaultLocale = normalizeLocale(form.defaultLocale)"
        />
        <p id="settings-default-hint" class="text-xs text-muted-foreground">
          {{ t('catalogSettings.languages.defaultHint') }}
        </p>
        <p v-if="defaultOutside" class="text-xs text-destructive" role="status">
          {{
            t('catalogSettings.languages.defaultOutside', {
              language: languageName(form.defaultLocale, locale),
            })
          }}
        </p>
      </div>
    </section>

    <section
      class="flex flex-col gap-3.5 rounded-card border border-border bg-card p-5"
      aria-labelledby="settings-changes"
    >
      <div class="flex flex-col gap-1">
        <h2 id="settings-changes" class="text-[13px] font-semibold">
          {{ t('catalogSettings.changes.title') }}
        </h2>
        <p class="text-xs leading-[1.45] text-muted-foreground">
          {{ t('catalogSettings.changes.lead') }}
        </p>
      </div>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <p id="settings-upgrades" class="text-[13px]">
          {{ t('catalogSettings.changes.upgrades') }}
        </p>
        <TimingChoice
          v-model="form.upgradeTiming"
          labelledby="settings-upgrades"
          :disabled="!editable"
        />
      </div>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <p id="settings-downgrades" class="text-[13px]">
          {{ t('catalogSettings.changes.downgrades') }}
        </p>
        <TimingChoice
          v-model="form.downgradeTiming"
          labelledby="settings-downgrades"
          :disabled="!editable"
        />
      </div>
    </section>

    <div class="flex flex-wrap items-center justify-end gap-3">
      <p
        v-if="status"
        :role="status.ok ? 'status' : 'alert'"
        class="mr-auto text-xs leading-[1.45]"
        :class="status.ok ? 'text-muted-foreground' : 'text-destructive'"
      >
        {{ status.text }}
      </p>
      <Button v-if="editable" type="submit" :disabled="pending || defaultOutside">
        {{ t('catalogSettings.save') }}
      </Button>
    </div>
  </form>
</template>
