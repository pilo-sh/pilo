<script setup lang="ts">
import { X } from '@lucide/vue';
import { Button } from '~/components/trame/ui/button';
import { Input } from '~/components/trame/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '~/components/trame/ui/sheet';
import { PAYMENT_KEY_PATTERN, PAYMENT_SECRET_MAX_LENGTH } from '~/console.constants';
import type { BillingProvider } from '~/console.types';

// Connecting a payment provider account, in three steps: name the connection, register its webhook
// address at the provider, paste the two secrets. The API checks the secret key with the provider
// before saving; secrets are never shown again. Switching account is the same, under a new name:
// customers who already pay keep the earlier connection.
const props = defineProps<{ provider: string; current?: BillingProvider }>();
const emit = defineEmits<{ close: [] }>();
const { t, te } = useI18n();
const { connect } = usePayments();
const { copied, copy } = useClipboard();

const open = ref(true);
const name = billingProviderName(props.provider);
const form = reactive({
  key: props.current?.configured ? '' : `${props.provider}-main`,
  apiSecret: '',
  webhookSecret: '',
});
const pending = ref(false);
const error = ref<string>();
const rejected = ref(false);
const refused = ref<string[]>([]);
const keyInput = useTemplateRef<{ $el: HTMLInputElement }>('key');

// The provider's own help when the console has it, the generic one otherwise (none for an
// example value).
function help(field: string): string | undefined {
  const own = `payments.providers.${props.provider}.${field}`;
  const generic = `payments.providers.default.${field}`;
  if (te(own)) {
    return t(own, { provider: name });
  }
  return te(generic) ? t(generic, { provider: name }) : undefined;
}
const invalid = (field: string) => refused.value.includes(field) || undefined;
const webhookUrl = computed(() =>
  paymentWebhookUrl(
    window.location.origin,
    paymentWebhookPath(props.provider, form.key.trim() || t('payments.sheet.keyHolder')),
  ),
);

async function submit() {
  error.value = undefined;
  rejected.value = false;
  const key = form.key.trim();
  refused.value = [
    ...(PAYMENT_KEY_PATTERN.test(key) ? [] : ['key']),
    ...(form.apiSecret && form.apiSecret.length <= PAYMENT_SECRET_MAX_LENGTH ? [] : ['apiSecret']),
    ...(form.webhookSecret && form.webhookSecret.length <= PAYMENT_SECRET_MAX_LENGTH
      ? []
      : ['webhookSecret']),
  ];
  if (refused.value.length) {
    error.value = t('errors.invalid');
    return;
  }
  pending.value = true;
  const answer = await connect({
    key,
    provider: props.provider,
    apiSecret: form.apiSecret,
    webhookSecret: form.webhookSecret,
  });
  pending.value = false;
  if (answer.ok) {
    emit('close');
    return;
  }
  if (answer.code === 'PROVIDER_CREDENTIALS_REJECTED') {
    rejected.value = true;
    refused.value = ['apiSecret'];
    return;
  }
  error.value = t(errorKey(answer.code), { provider: name });
  refused.value = answer.code === 'CONFIGURATION_KEY_TAKEN' ? ['key'] : answer.fields;
}

function focusKey(event: Event) {
  event.preventDefault();
  keyInput.value?.$el.focus();
}
</script>

<template>
  <Sheet v-model:open="open" @update:open="(value) => !value && emit('close')">
    <SheetContent
      :show-close-button="false"
      class="inset-y-2 right-2 h-auto w-[calc(100%-1rem)] gap-0 overflow-hidden rounded-panel border sm:max-w-130"
      @open-auto-focus="focusKey"
    >
      <form class="flex min-h-0 flex-1 flex-col" novalidate @submit.prevent="submit">
        <header class="flex items-start gap-3 border-b border-border px-4.5 py-4">
          <div class="flex min-w-0 flex-1 flex-col gap-1">
            <SheetTitle class="text-base leading-[1.4] font-semibold tracking-[-0.01em]">
              {{
                t(current?.configured ? 'payments.sheet.switchTitle' : 'payments.sheet.title', {
                  provider: name,
                })
              }}
            </SheetTitle>
            <SheetDescription class="text-xs leading-[1.45] text-muted-foreground">
              {{ t('payments.sheet.lead') }}
            </SheetDescription>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            class="size-7.5 rounded-control"
            :aria-label="t('payments.sheet.close')"
            @click="emit('close')"
          >
            <X aria-hidden="true" />
          </Button>
        </header>

        <div class="flex min-h-0 flex-1 flex-col gap-5.5 overflow-y-auto p-4.5">
          <p
            v-if="error"
            role="alert"
            class="rounded-control border border-destructive-border bg-destructive/5 px-3 py-2 text-[13px] text-destructive"
          >
            {{ error }}
          </p>

          <ol class="flex flex-col gap-5.5">
            <li class="flex gap-3">
              <span
                class="grid size-5.5 shrink-0 place-items-center rounded-pill bg-foreground text-xs font-semibold text-background"
                aria-hidden="true"
              >
                1
              </span>
              <div class="flex min-w-0 flex-1 flex-col gap-2">
                <h3 class="text-[13px] leading-normal font-semibold">
                  {{ t('payments.sheet.nameStep') }}
                </h3>
                <FormField
                  id="payment-key"
                  v-slot="{ describedby }"
                  :label="t('payments.sheet.key')"
                  :hint="t('payments.sheet.keyHint')"
                >
                  <Input
                    id="payment-key"
                    ref="key"
                    v-model="form.key"
                    class="font-mono"
                    autocomplete="off"
                    spellcheck="false"
                    required
                    :placeholder="current?.configured ? `${provider}-2` : undefined"
                    :aria-describedby="describedby"
                    :aria-invalid="invalid('key')"
                  />
                </FormField>
              </div>
            </li>

            <li class="flex gap-3">
              <span
                class="grid size-5.5 shrink-0 place-items-center rounded-pill bg-foreground text-xs font-semibold text-background"
                aria-hidden="true"
              >
                2
              </span>
              <div class="flex min-w-0 flex-1 flex-col gap-2">
                <h3 class="text-[13px] leading-normal font-semibold">
                  {{ t('payments.sheet.webhookStep', { provider: name }) }}
                </h3>
                <p class="text-xs leading-[1.45] text-muted-foreground">
                  {{ help('webhookWhere') }}
                </p>
                <div class="flex items-center gap-2 rounded-control bg-muted px-3 py-2">
                  <span class="min-w-0 flex-1 font-mono text-xs break-all">{{ webhookUrl }}</span>
                  <Button type="button" variant="ghost" size="sm" @click="copy(webhookUrl)">
                    {{ t(copied ? 'payments.copied' : 'payments.copy') }}
                  </Button>
                </div>
                <p class="text-xs leading-[1.45] text-muted-foreground">
                  {{ t('payments.sheet.webhookHint') }}
                </p>
              </div>
            </li>

            <li class="flex gap-3">
              <span
                class="grid size-5.5 shrink-0 place-items-center rounded-pill bg-foreground text-xs font-semibold text-background"
                aria-hidden="true"
              >
                3
              </span>
              <div class="flex min-w-0 flex-1 flex-col gap-3.5">
                <h3 class="text-[13px] leading-normal font-semibold">
                  {{ t('payments.sheet.secretsStep') }}
                </h3>
                <FormField
                  id="payment-api-secret"
                  v-slot="{ describedby }"
                  :label="t('payments.sheet.apiSecret')"
                  :hint="help('apiSecretHint')"
                >
                  <Input
                    id="payment-api-secret"
                    v-model="form.apiSecret"
                    type="password"
                    class="font-mono"
                    autocomplete="off"
                    required
                    :placeholder="help('apiSecretHolder')"
                    :aria-describedby="describedby"
                    :aria-invalid="invalid('apiSecret')"
                  />
                </FormField>
                <FormField
                  id="payment-webhook-secret"
                  v-slot="{ describedby }"
                  :label="t('payments.sheet.webhookSecret')"
                  :hint="help('webhookSecretHint')"
                >
                  <Input
                    id="payment-webhook-secret"
                    v-model="form.webhookSecret"
                    type="password"
                    class="font-mono"
                    autocomplete="off"
                    required
                    :placeholder="help('webhookSecretHolder')"
                    :aria-describedby="describedby"
                    :aria-invalid="invalid('webhookSecret')"
                  />
                </FormField>
                <div
                  v-if="rejected"
                  role="alert"
                  class="flex flex-col gap-0.5 rounded-control border border-destructive-border bg-destructive/5 px-3 py-2.5"
                >
                  <p class="text-[13px] leading-normal font-semibold text-destructive">
                    {{ t('payments.sheet.rejected', { provider: name }) }}
                  </p>
                  <p class="text-xs leading-[1.45] text-destructive">
                    {{ t('payments.sheet.rejectedLead') }}
                  </p>
                </div>
              </div>
            </li>
          </ol>
        </div>

        <footer class="flex justify-end gap-2 border-t border-border px-4.5 py-3">
          <Button type="button" variant="outline" @click="emit('close')">
            {{ t('payments.sheet.cancel') }}
          </Button>
          <Button type="submit" :disabled="pending">{{ t('payments.sheet.submit') }}</Button>
        </footer>
      </form>
    </SheetContent>
  </Sheet>
</template>
