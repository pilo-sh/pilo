<script setup lang="ts">
import { X } from '@lucide/vue';
import { Button } from '~/components/trame/ui/button';
import { Checkbox } from '~/components/trame/ui/checkbox';
import { Input } from '~/components/trame/ui/input';
import { fieldVariants } from '~/components/trame/ui/lib/controls';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '~/components/trame/ui/sheet';
import { API_KEY_EXPIRIES, API_KEY_SCOPE_GROUPS } from '~/console.constants';
import type { ApiKeyExpiry, CreatedApiKey } from '~/console.types';

// The sheet creating an API key, over the list: its name, the scopes it holds, by area with what
// each one allows, and when it expires. None of them changes later. The key created goes to the
// page, which shows its secret once; closing the sheet goes back to the list.
const emit = defineEmits<{ created: [key: CreatedApiKey]; close: [] }>();
const { t, locale } = useI18n();
const { create } = useApiKeys();

const open = ref(true);
const form = reactive({
  name: '',
  scopes: [] as string[],
  expiry: 'never' as ApiKeyExpiry,
  date: '',
});
const pending = ref(false);
const error = ref<string>();
const refused = ref<string[]>([]);
const nameInput = useTemplateRef<{ $el: HTMLInputElement }>('name');

const invalid = (field: string) => refused.value.includes(field) || undefined;
// A chosen date is in the future: tomorrow at the earliest, in the admin's time zone.
const tomorrow = computed(() => {
  const next = new Date();
  next.setDate(next.getDate() + 1);
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}`;
});
const expiryLabel = (expiry: ApiKeyExpiry) =>
  expiry === 'never' || expiry === 'date'
    ? t(`apiKeyNew.expiries.${expiry}`)
    : t('apiKeyNew.expiries.days', { count: Number(expiry) }, Number(expiry));

function toggle(scope: string, checked: boolean) {
  form.scopes = checked
    ? [...form.scopes, scope]
    : form.scopes.filter((granted) => granted !== scope);
}

async function submit() {
  error.value = undefined;
  refused.value = [];
  const name = form.name.trim();
  const expiresAt = apiKeyExpiresAt(form.expiry, form.date);
  const missing = [
    ...(name ? [] : ['name']),
    ...(form.scopes.length ? [] : ['scopes']),
    ...(form.expiry === 'date' && !expiresAt ? ['expiresAt'] : []),
  ];
  if (missing.length) {
    error.value = t('errors.invalid');
    refused.value = missing;
    return;
  }
  pending.value = true;
  const answer = await create({ name, scopes: form.scopes, ...(expiresAt ? { expiresAt } : {}) });
  pending.value = false;
  if (answer.ok) {
    emit('created', answer.data);
    return;
  }
  error.value = t(errorKey(answer.code));
  refused.value = answer.fields;
}

function focusName(event: Event) {
  event.preventDefault();
  nameInput.value?.$el.focus();
}
</script>

<template>
  <Sheet v-model:open="open" @update:open="(value) => !value && emit('close')">
    <SheetContent
      :show-close-button="false"
      class="inset-y-2 right-2 h-auto w-[calc(100%-1rem)] gap-0 overflow-hidden rounded-panel border sm:max-w-125"
      @open-auto-focus="focusName"
    >
      <form class="flex min-h-0 flex-1 flex-col" novalidate @submit.prevent="submit">
        <header class="flex items-start gap-3 border-b border-border px-4.5 py-4">
          <div class="flex min-w-0 flex-1 flex-col gap-1">
            <SheetTitle class="text-base leading-[1.4] font-semibold tracking-[-0.01em]">
              {{ t('apiKeyNew.title') }}
            </SheetTitle>
            <SheetDescription class="text-xs leading-[1.45] text-muted-foreground">
              {{ t('apiKeyNew.lead') }}
            </SheetDescription>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            class="size-7.5 rounded-control"
            :aria-label="t('apiKeyNew.close')"
            @click="emit('close')"
          >
            <X aria-hidden="true" />
          </Button>
        </header>

        <div class="flex min-h-0 flex-1 flex-col gap-4.5 overflow-y-auto p-4.5">
          <p
            v-if="error"
            role="alert"
            class="rounded-control border border-destructive-border bg-destructive/5 px-3 py-2 text-[13px] text-destructive"
          >
            {{ error }}
          </p>

          <div class="flex flex-col gap-1.5">
            <label for="api-key-name" class="text-xs leading-[1.4] font-medium">
              {{ t('apiKeyNew.name') }}
            </label>
            <Input
              id="api-key-name"
              ref="name"
              v-model="form.name"
              autocomplete="off"
              required
              :aria-invalid="invalid('name')"
            />
          </div>

          <fieldset class="flex flex-col gap-3" :aria-invalid="invalid('scopes')">
            <legend class="mb-3 text-xs leading-[1.4] font-medium">
              {{ t('apiKeyNew.scopes') }}
            </legend>
            <div
              v-for="group in API_KEY_SCOPE_GROUPS"
              :key="group.id"
              role="group"
              :aria-labelledby="`api-key-area-${group.id}`"
              class="flex flex-col gap-2"
            >
              <p
                :id="`api-key-area-${group.id}`"
                class="text-xs leading-[1.4] text-muted-foreground"
              >
                {{ t(`apiKeyNew.areas.${group.id}`) }}
              </p>
              <label
                v-for="scope in group.scopes"
                :key="scope"
                class="flex cursor-pointer items-start gap-2.5"
              >
                <Checkbox
                  class="mt-0.5"
                  :model-value="form.scopes.includes(scope)"
                  :aria-describedby="`api-key-scope-${scope}`"
                  @update:model-value="(checked) => toggle(scope, checked === true)"
                />
                <span class="flex min-w-0 flex-col gap-0.5">
                  <span class="font-mono text-[12.5px] leading-[1.45]">{{ scope }}</span>
                  <span
                    :id="`api-key-scope-${scope}`"
                    class="text-xs leading-[1.45] text-muted-foreground"
                  >
                    {{ t(`apiKeyNew.scopeHints.${scope.replace('.', '_')}`) }}
                  </span>
                </span>
              </label>
            </div>
          </fieldset>

          <div class="flex flex-col gap-1.5">
            <label for="api-key-expiry" class="text-xs leading-[1.4] font-medium">
              {{ t('apiKeyNew.expires') }}
            </label>
            <select
              id="api-key-expiry"
              v-model="form.expiry"
              :class="fieldVariants()"
              aria-describedby="api-key-expiry-hint"
            >
              <option v-for="expiry in API_KEY_EXPIRIES" :key="expiry" :value="expiry">
                {{ expiryLabel(expiry) }}
              </option>
            </select>
            <Input
              v-if="form.expiry === 'date'"
              v-model="form.date"
              type="date"
              :min="tomorrow"
              :lang="locale"
              required
              :aria-label="t('apiKeyNew.date')"
              :aria-invalid="invalid('expiresAt')"
            />
            <p id="api-key-expiry-hint" class="text-xs leading-[1.45] text-muted-foreground">
              {{ t('apiKeyNew.expiresHint') }}
            </p>
          </div>
        </div>

        <footer class="flex justify-end gap-2 border-t border-border px-4.5 py-3">
          <Button type="button" variant="outline" @click="emit('close')">
            {{ t('apiKeyNew.cancel') }}
          </Button>
          <Button type="submit" :disabled="pending">{{ t('apiKeyNew.submit') }}</Button>
        </footer>
      </form>
    </SheetContent>
  </Sheet>
</template>
