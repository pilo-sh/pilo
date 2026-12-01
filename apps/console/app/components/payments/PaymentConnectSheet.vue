<script setup lang="ts">
import { ChevronRight, X } from '@lucide/vue';
import { Button } from '~/components/trame/ui/button';
import { Input } from '~/components/trame/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '~/components/trame/ui/sheet';
import {
  PAYMENT_BASE_URL_MAX_LENGTH,
  PAYMENT_PERMISSION_ACCESS,
  PAYMENT_SECRET_MAX_LENGTH,
} from '~/console.constants';
import type { BillingProvider, BillingProviderInput } from '~/console.types';

// Connecting a payment provider account with one key (ADR-016): the API checks the key with the
// provider, then registers the webhook endpoint under the instance's public address, prefilled
// with this console's origin. « Advanced » changes that address, or takes the signing secret of an
// endpoint made by hand for an instance the provider cannot reach. Secrets are never shown again.
// Replacing the key is the same: customers who already pay keep the earlier account.
const props = defineProps<{ provider: string; current?: BillingProvider }>();
const emit = defineEmits<{ close: [] }>();
const { t, te } = useI18n();
const { connect } = usePayments();

const open = ref(true);
const name = billingProviderName(props.provider);
const form = reactive({
  apiSecret: '',
  publicBaseUrl: window.location.origin,
  manual: false,
  webhookSecret: '',
});
const advanced = ref(false);
const pending = ref(false);
const error = ref<string>();
// The provider's answer, shown under the fields.
const refusal = ref<'rejected' | 'insufficient' | 'urlRejected'>();
const missing = ref<string[]>([]);
const refused = ref<string[]>([]);
const keyInput = useTemplateRef<{ $el: HTMLInputElement }>('key');

// The provider's own help when the console has it, the generic one otherwise.
function help(field: string): string | undefined {
  const own = `payments.providers.${props.provider}.${field}`;
  const generic = `payments.providers.default.${field}`;
  if (te(own)) {
    return t(own, { provider: name });
  }
  return te(generic) ? t(generic, { provider: name }) : undefined;
}
const invalid = (field: string) => refused.value.includes(field) || undefined;

// « Webhook endpoints (write) »: the level depends on the permission's name only.
function permissionLabel(permission: string): string {
  const label = te(`payments.permissions.${permission}`)
    ? t(`payments.permissions.${permission}`)
    : permission;
  const access = PAYMENT_PERMISSION_ACCESS[permission];
  return access ? t(`payments.access.${access}`, { permission: label }) : label;
}

// The API's rule (configure-billing-provider.ts): an absolute http(s) address, without query,
// fragment or credentials.
function isBaseUrl(value: string): boolean {
  if (value.length > PAYMENT_BASE_URL_MAX_LENGTH) {
    return false;
  }
  try {
    const url = new URL(value);
    return (
      (url.protocol === 'https:' || url.protocol === 'http:') &&
      !url.search &&
      !url.hash &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

const secretOk = (value: string) =>
  value.trim() !== '' && value.length <= PAYMENT_SECRET_MAX_LENGTH;

function webhookFieldError(): string[] {
  if (form.manual) {
    return secretOk(form.webhookSecret) ? [] : ['webhookSecret'];
  }
  return isBaseUrl(form.publicBaseUrl.trim()) ? [] : ['publicBaseUrl'];
}

async function submit() {
  error.value = undefined;
  refusal.value = undefined;
  missing.value = [];
  refused.value = [...(secretOk(form.apiSecret) ? [] : ['apiSecret']), ...webhookFieldError()];
  if (refused.value.length) {
    advanced.value ||= refused.value.some((field) => field !== 'apiSecret');
    error.value = t('errors.invalid');
    return;
  }
  const input: BillingProviderInput = form.manual
    ? { provider: props.provider, apiSecret: form.apiSecret, webhookSecret: form.webhookSecret }
    : {
        provider: props.provider,
        apiSecret: form.apiSecret,
        publicBaseUrl: form.publicBaseUrl.trim(),
      };
  pending.value = true;
  const answer = await connect(input);
  pending.value = false;
  if (answer.ok) {
    emit('close');
    return;
  }
  if (answer.code === 'PROVIDER_CREDENTIALS_REJECTED') {
    refusal.value = 'rejected';
    refused.value = ['apiSecret'];
  } else if (answer.code === 'PROVIDER_CREDENTIALS_INSUFFICIENT') {
    refusal.value = 'insufficient';
    missing.value = answer.permissions ?? [];
    refused.value = ['apiSecret'];
  } else if (answer.code === 'PROVIDER_WEBHOOK_URL_REJECTED') {
    refusal.value = 'urlRejected';
    refused.value = ['publicBaseUrl'];
    advanced.value = true;
  } else {
    error.value = t(errorKey(answer.code), { provider: name });
    refused.value = answer.fields;
  }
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
        <header class="flex items-start gap-3 px-6 pt-6 pb-4">
          <div class="flex min-w-0 flex-1 flex-col gap-1">
            <SheetTitle class="text-base leading-[1.4] font-semibold tracking-[-0.01em]">
              {{
                t(current?.configured ? 'payments.sheet.replaceTitle' : 'payments.sheet.title', {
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

        <div class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 pb-6">
          <p
            v-if="error"
            role="alert"
            class="rounded-control border border-destructive-border bg-destructive/5 px-3 py-2 text-[13px] text-destructive"
          >
            {{ error }}
          </p>

          <FormField
            id="payment-api-secret"
            v-slot="{ describedby }"
            :label="help('apiSecret') ?? t('payments.sheet.apiSecret')"
            :hint="help('apiSecretHint')"
          >
            <Input
              id="payment-api-secret"
              ref="key"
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

          <div class="flex flex-col gap-3">
            <button
              type="button"
              class="focus-ring flex w-fit items-center gap-1.5 rounded-control text-[13px] leading-normal font-medium"
              :aria-expanded="advanced"
              aria-controls="payment-advanced"
              @click="advanced = !advanced"
            >
              <ChevronRight
                class="size-4 transition-transform"
                :class="advanced && 'rotate-90'"
                aria-hidden="true"
              />
              {{ t('payments.sheet.advanced') }}
            </button>

            <div v-show="advanced" id="payment-advanced" class="flex flex-col gap-4 pl-5.5">
              <FormField
                v-if="!form.manual"
                id="payment-base-url"
                v-slot="{ describedby }"
                :label="t('payments.sheet.baseUrl')"
                :hint="t('payments.sheet.baseUrlHint', { provider: name })"
              >
                <Input
                  id="payment-base-url"
                  v-model="form.publicBaseUrl"
                  type="url"
                  class="font-mono"
                  autocomplete="off"
                  spellcheck="false"
                  :aria-describedby="describedby"
                  :aria-invalid="invalid('publicBaseUrl')"
                />
              </FormField>

              <div class="flex items-start gap-3">
                <ConsoleSwitch
                  v-model="form.manual"
                  labelledby="payment-manual-label"
                  describedby="payment-manual-hint"
                />
                <div class="flex min-w-0 flex-col gap-0.5">
                  <span id="payment-manual-label" class="text-[13px] leading-normal font-medium">
                    {{ t('payments.sheet.manual') }}
                  </span>
                  <span
                    id="payment-manual-hint"
                    class="text-xs leading-[1.45] text-muted-foreground"
                  >
                    {{ t('payments.sheet.manualHint', { provider: name }) }}
                  </span>
                </div>
              </div>

              <FormField
                v-if="form.manual"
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
                  :placeholder="help('webhookSecretHolder')"
                  :aria-describedby="describedby"
                  :aria-invalid="invalid('webhookSecret')"
                />
              </FormField>
            </div>
          </div>

          <div
            v-if="refusal"
            role="alert"
            class="flex flex-col gap-1 rounded-control border border-destructive-border bg-destructive/5 px-3 py-2.5 text-destructive"
          >
            <p class="text-[13px] leading-normal font-semibold">
              {{ t(`payments.sheet.${refusal}`, { provider: name }) }}
            </p>
            <p class="text-xs leading-[1.45]">
              {{ t(`payments.sheet.${refusal}Lead`, { provider: name }) }}
            </p>
            <ul v-if="refusal === 'insufficient' && missing.length" class="text-xs leading-[1.45]">
              <li v-for="permission in missing" :key="permission">
                {{ permissionLabel(permission) }}
              </li>
            </ul>
          </div>
        </div>

        <footer class="flex justify-end gap-2 border-t border-border px-6 py-3">
          <Button type="button" variant="outline" @click="emit('close')">
            {{ t('payments.sheet.cancel') }}
          </Button>
          <Button type="submit" :disabled="pending">{{ t('payments.sheet.submit') }}</Button>
        </footer>
      </form>
    </SheetContent>
  </Sheet>
</template>
