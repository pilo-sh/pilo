<script setup lang="ts">
import { X } from '@lucide/vue';
import { MAX_COUNTRIES_PER_MARKET } from '~/console.constants';

// A market's countries as chips: codes typed (« gb ie », pasted lists too) are added on Enter,
// space, comma or leaving the field; Backspace in an empty field removes the last one. A code the
// browser does not know as a country stays typed and is reported.
const countries = defineModel<string[]>({ required: true });
const props = defineProps<{ id: string; describedby?: string; invalid?: boolean }>();
const emit = defineEmits<{ unknown: [codes: string[]] }>();
const { t, locale } = useI18n();
const typed = ref('');

// The text typed, flushed into chips; what is not a country stays in the field.
function flush() {
  const codes = parseCountries(typed.value);
  const known = codes.filter((code) => isCountry(code, locale.value));
  const unknown = codes.filter((code) => !isCountry(code, locale.value));
  countries.value = [...new Set([...countries.value, ...known])].slice(0, MAX_COUNTRIES_PER_MARKET);
  typed.value = unknown.join(' ');
  emit('unknown', unknown);
}
defineExpose({ flush });

function key(event: KeyboardEvent) {
  if (['Enter', ',', ' '].includes(event.key)) {
    event.preventDefault();
    flush();
  } else if (event.key === 'Backspace' && !typed.value) {
    countries.value = countries.value.slice(0, -1);
  }
}
const remove = (code: string) => {
  countries.value = countries.value.filter((one) => one !== code);
};
</script>

<template>
  <div
    class="flex min-h-9 flex-wrap items-center gap-1.5 rounded-control border border-input bg-background px-2 py-1.5 focus-within:outline-2 focus-within:outline-ring"
    :class="props.invalid ? 'border-destructive' : ''"
  >
    <span
      v-for="code in countries"
      :key="code"
      class="inline-flex items-center gap-1 rounded-sm bg-muted py-0.5 pr-0.5 pl-1.5 font-mono text-xs"
      :title="countryName(code, locale)"
    >
      {{ code }}
      <button
        type="button"
        class="focus-ring rounded-sm p-0.5 text-muted-foreground hover:text-foreground"
        :aria-label="t('marketSheet.removeCountry', { country: countryName(code, locale) })"
        @click="remove(code)"
      >
        <X class="size-3" aria-hidden="true" />
      </button>
    </span>
    <input
      :id="id"
      v-model="typed"
      class="min-w-28 flex-1 bg-transparent font-mono text-[13px] uppercase outline-none placeholder:font-sans placeholder:normal-case placeholder:text-muted-foreground"
      autocomplete="off"
      spellcheck="false"
      :placeholder="t('marketSheet.addCountry')"
      :aria-describedby="describedby"
      :aria-invalid="invalid || undefined"
      @keydown="key"
      @blur="flush"
    />
  </div>
</template>
