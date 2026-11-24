<script setup lang="ts">
import { X } from '@lucide/vue';
import { Button } from '~/components/trame/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '~/components/trame/ui/sheet';
import { BUILT_IN_PROVIDERS, PROVIDER_NAMES } from '~/console.constants';
import type { OAuthProvider, OAuthProviderForm, OAuthProviderType } from '~/console.types';

// The sheet of a sign-in provider, over the sign-in settings. Adding one starts by choosing its
// service (unless the page already names it), then fills its fields; a stored one opens on its
// fields, with Remove. Closing it goes back to the settings.
const props = defineProps<{
  providers: OAuthProvider[];
  stored?: OAuthProvider;
  initialType?: string;
}>();
const emit = defineEmits<{ close: [] }>();
const { t } = useI18n();
const { configure, remove } = useIdentitySettings();

const available = (type: string): type is OAuthProviderType =>
  type === 'oidc' ||
  (BUILT_IN_PROVIDERS.some((one) => one === type) &&
    !props.providers.some((one) => one.provider === type));

const open = ref(true);
const picked = ref<OAuthProviderType>();
const type = ref<OAuthProviderType | undefined>(
  props.stored?.type ??
    (props.initialType && available(props.initialType) ? props.initialType : undefined),
);
const fromPicker = !type.value;
const form = ref<OAuthProviderForm>(providerForm(type.value ?? 'oidc', props.stored));
const pending = ref(false);
const error = ref<string>();
const refused = ref<string[]>([]);
const removing = ref(false);

const title = computed(() => {
  if (!type.value) {
    return t('identity.picker.title');
  }
  if (type.value !== 'oidc') {
    return PROVIDER_NAMES[type.value];
  }
  return props.stored?.displayName ?? t('identity.picker.oidcTitle');
});
const lead = computed(() =>
  type.value ? t(`identity.provider.leads.${type.value}`) : t('identity.picker.lead'),
);

function proceed() {
  if (picked.value) {
    type.value = picked.value;
    form.value = providerForm(picked.value);
  }
}

function back() {
  type.value = undefined;
  error.value = undefined;
  refused.value = [];
}

async function submit() {
  if (!type.value) {
    proceed();
    return;
  }
  error.value = undefined;
  refused.value = providerProblems(type.value, form.value, props.stored);
  if (refused.value.length) {
    error.value = t('errors.invalid');
    return;
  }
  pending.value = true;
  const answer = await configure(
    providerId(type.value, form.value),
    providerInput(type.value, form.value),
  );
  pending.value = false;
  if (answer.ok) {
    emit('close');
    return;
  }
  error.value = t(errorKey(answer.code));
  refused.value = answer.fields;
}

async function confirmRemove() {
  if (!props.stored) {
    return;
  }
  pending.value = true;
  error.value = undefined;
  const answer = await remove(props.stored.provider);
  pending.value = false;
  if (answer.ok) {
    emit('close');
    return;
  }
  removing.value = false;
  error.value = t(errorKey(answer.code));
}
</script>

<template>
  <Sheet v-model:open="open" @update:open="(value) => !value && emit('close')">
    <SheetContent
      :show-close-button="false"
      class="inset-y-2 right-2 h-auto w-[calc(100%-1rem)] gap-0 overflow-hidden rounded-panel border sm:max-w-125"
    >
      <form class="flex min-h-0 flex-1 flex-col" novalidate @submit.prevent="submit">
        <header class="flex items-start gap-3 border-b border-border px-4.5 py-4">
          <div class="flex min-w-0 flex-1 flex-col gap-1">
            <SheetTitle class="text-base leading-[1.4] font-semibold tracking-[-0.01em]">
              {{ title }}
            </SheetTitle>
            <SheetDescription class="text-xs leading-[1.45] text-muted-foreground">
              {{ lead }}
            </SheetDescription>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            class="size-7.5 rounded-control"
            :aria-label="t('identity.provider.close')"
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
          <ProviderFields
            v-if="type"
            v-model="form"
            :type="type"
            :stored="stored"
            :refused="refused"
          />
          <ProviderPicker v-else v-model="picked" :providers="providers" />
        </div>

        <footer
          v-if="removing && stored"
          class="flex flex-wrap items-center justify-end gap-2 border-t border-border px-4.5 py-3"
        >
          <p role="status" class="mr-auto min-w-0 text-xs leading-[1.45] text-muted-foreground">
            {{ t('identity.provider.removeConfirm', { name: title }) }}
          </p>
          <Button type="button" variant="outline" @click="removing = false">
            {{ t('identity.provider.keep') }}
          </Button>
          <Button type="button" variant="destructive" :disabled="pending" @click="confirmRemove">
            {{ t('identity.provider.remove') }}
          </Button>
        </footer>
        <footer
          v-else
          class="flex items-center justify-end gap-2 border-t border-border px-4.5 py-3"
        >
          <Button
            v-if="stored"
            type="button"
            variant="ghost"
            class="mr-auto sm:mr-0"
            @click="removing = true"
          >
            {{ t('identity.provider.remove') }}
          </Button>
          <Button
            v-else-if="type && fromPicker"
            type="button"
            variant="ghost"
            class="mr-auto sm:mr-0"
            @click="back"
          >
            {{ t('identity.provider.back') }}
          </Button>
          <Button type="button" variant="outline" @click="emit('close')">
            {{ t('identity.provider.cancel') }}
          </Button>
          <Button type="submit" :disabled="pending || (!type && !picked)">
            {{
              t(
                !type
                  ? 'identity.picker.continue'
                  : stored
                    ? 'identity.provider.save'
                    : 'identity.provider.add',
              )
            }}
          </Button>
        </footer>
      </form>
    </SheetContent>
  </Sheet>
</template>
