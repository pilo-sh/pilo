<script setup lang="ts">
import { Button } from '~/components/trame/ui/button';
import { Input } from '~/components/trame/ui/input';
import { GROWTH_CODE_PATTERN } from '~/console.constants';
import type { ApiOutcome } from '~/console.types';

// A whitelist of codes a public form offers (early access profiles, contact topics): each is
// added or removed at once. Removing one keeps it on what already used it.
const props = defineProps<{
  id: string;
  title: string;
  lead: string;
  placeholder: string;
  hint: string;
  empty: string;
  codes: string[];
  editable: boolean;
  add: (code: string) => Promise<ApiOutcome<unknown>>;
  remove: (code: string) => Promise<ApiOutcome<unknown>>;
}>();
const { t } = useI18n();
const typed = ref('');
const pending = ref(false);
const error = ref<string>();
const invalid = ref(false);

async function add() {
  if (pending.value) {
    return;
  }
  error.value = undefined;
  const code = growthCode(typed.value);
  invalid.value = !GROWTH_CODE_PATTERN.test(code);
  if (invalid.value) {
    error.value = t('codeWhitelist.invalid');
    return;
  }
  pending.value = true;
  const answer = await props.add(code);
  pending.value = false;
  if (answer.ok) {
    typed.value = '';
  } else {
    error.value = t(errorKey(answer.code));
  }
}

async function remove(code: string) {
  if (pending.value) {
    return;
  }
  error.value = undefined;
  pending.value = true;
  const answer = await props.remove(code);
  pending.value = false;
  if (!answer.ok) {
    error.value = t(errorKey(answer.code));
  }
}
</script>

<template>
  <section
    class="flex flex-col gap-3.5 rounded-card border border-border bg-card p-5"
    :aria-labelledby="`${id}-title`"
  >
    <div class="flex flex-col gap-1">
      <h2 :id="`${id}-title`" class="text-[13px] font-semibold">{{ title }}</h2>
      <p class="text-xs leading-[1.45] text-muted-foreground">{{ lead }}</p>
    </div>
    <ul v-if="codes.length" class="overflow-hidden rounded-control border border-border">
      <li
        v-for="code in codes"
        :key="code"
        class="flex min-h-10.5 items-center gap-3 border-b border-border px-3 last:border-b-0"
      >
        <span class="min-w-0 flex-1 truncate font-mono text-xs">{{ code }}</span>
        <Button
          v-if="editable"
          type="button"
          variant="ghost"
          size="sm"
          :disabled="pending"
          :aria-label="t('codeWhitelist.removeLabel', { code })"
          @click="remove(code)"
        >
          {{ t('codeWhitelist.remove') }}
        </Button>
      </li>
    </ul>
    <p v-else class="text-[13px] text-muted-foreground">{{ empty }}</p>
    <p v-if="error" role="alert" class="text-[13px] text-destructive">{{ error }}</p>
    <form v-if="editable" class="flex gap-2" novalidate @submit.prevent="add">
      <Input
        :id="`${id}-new`"
        v-model="typed"
        class="min-w-0 flex-1 font-mono text-xs uppercase placeholder:normal-case"
        :placeholder="placeholder"
        autocomplete="off"
        spellcheck="false"
        :aria-label="placeholder"
        :aria-describedby="`${id}-hint`"
        :aria-invalid="invalid || undefined"
      />
      <Button type="submit" variant="outline" :disabled="pending">
        {{ t('codeWhitelist.add') }}
      </Button>
    </form>
    <p :id="`${id}-hint`" class="text-xs leading-[1.45] text-muted-foreground">{{ hint }}</p>
  </section>
</template>
