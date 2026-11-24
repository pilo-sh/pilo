<script setup lang="ts">
import { X } from '@lucide/vue';
import { Button } from '~/components/trame/ui/button';
import { Input } from '~/components/trame/ui/input';
import { fieldVariants } from '~/components/trame/ui/lib/controls';
import {
  GITLAB_DEFAULT_ISSUER,
  MICROSOFT_DEFAULT_TENANT,
  OIDC_MAX_SCOPES,
  PROVIDER_FIELDS,
} from '~/console.constants';
import type { OAuthProvider, OAuthProviderForm, OAuthProviderType } from '~/console.types';

// The fields of a provider's sheet, those of its service only: the client registered there, the
// page of the product the sign-in returns to (registered there too), the button label and whether
// it is offered. A stored secret is never shown: typing one replaces it.
const props = defineProps<{
  type: OAuthProviderType;
  stored?: OAuthProvider;
  refused: readonly string[];
}>();
const form = defineModel<OAuthProviderForm>({ required: true });
const { t } = useI18n();

const shows = (field: string) => (PROVIDER_FIELDS[props.type] as readonly string[]).includes(field);
const invalid = (field: string) => props.refused.includes(field) || undefined;
const secretHolder = computed(() =>
  t(props.stored?.clientSecretSet ? 'identity.provider.stored' : 'identity.provider.required'),
);

const copied = ref(false);
async function copy() {
  try {
    await navigator.clipboard.writeText(form.value.redirectUri.trim());
    copied.value = true;
    setTimeout(() => (copied.value = false), 2000);
  } catch {
    copied.value = false;
  }
}

// Scopes are typed one by one: Enter, a space or a comma adds the one typed, and Backspace in
// the empty field takes the last one back.
const scope = ref('');
function addScope() {
  const value = scope.value.trim();
  if (value && !form.value.scopes.includes(value) && form.value.scopes.length < OIDC_MAX_SCOPES) {
    form.value.scopes = [...form.value.scopes, value];
  }
  scope.value = '';
}
function scopeKey(event: KeyboardEvent) {
  if (event.key === 'Enter' || event.key === ' ' || event.key === ',') {
    event.preventDefault();
    addScope();
  } else if (event.key === 'Backspace' && !scope.value && form.value.scopes.length) {
    form.value.scopes = form.value.scopes.slice(0, -1);
  }
}
function removeScope(value: string) {
  form.value.scopes = form.value.scopes.filter((one) => one !== value);
}
</script>

<template>
  <div v-if="shows('id')" class="grid gap-4.5 sm:grid-cols-2">
    <FormField
      id="provider-id"
      v-slot="{ describedby }"
      :label="t('identity.provider.id')"
      :hint="t('identity.provider.idHint')"
    >
      <Input
        id="provider-id"
        v-model="form.id"
        class="font-mono"
        autocomplete="off"
        spellcheck="false"
        required
        :disabled="Boolean(stored)"
        :aria-describedby="describedby"
        :aria-invalid="invalid('id')"
      />
    </FormField>
    <FormField id="provider-label" v-slot="{ describedby }" :label="t('identity.provider.label')">
      <Input
        id="provider-label"
        v-model="form.displayName"
        autocomplete="off"
        required
        :aria-describedby="describedby"
        :aria-invalid="invalid('displayName')"
      />
    </FormField>
  </div>

  <FormField
    v-if="shows('discoveryUrl')"
    id="provider-discovery"
    v-slot="{ describedby }"
    :label="t('identity.provider.discovery')"
    :hint="t('identity.provider.httpsHint')"
  >
    <Input
      id="provider-discovery"
      v-model="form.discoveryUrl"
      type="url"
      class="font-mono"
      autocomplete="off"
      spellcheck="false"
      required
      :aria-describedby="describedby"
      :aria-invalid="invalid('discoveryUrl')"
    />
  </FormField>

  <FormField
    id="provider-client-id"
    v-slot="{ describedby }"
    :label="t(type === 'apple' ? 'identity.provider.servicesId' : 'identity.provider.clientId')"
    :hint="type === 'apple' ? t('identity.provider.servicesIdHint') : undefined"
  >
    <Input
      id="provider-client-id"
      v-model="form.clientId"
      class="font-mono"
      autocomplete="off"
      spellcheck="false"
      required
      :aria-describedby="describedby"
      :aria-invalid="invalid('clientId')"
    />
  </FormField>

  <FormField
    v-if="shows('clientSecret')"
    id="provider-secret"
    v-slot="{ describedby }"
    :label="t('identity.provider.clientSecret')"
    :hint="t('identity.provider.secretHint')"
  >
    <Input
      id="provider-secret"
      v-model="form.clientSecret"
      type="password"
      autocomplete="off"
      :placeholder="secretHolder"
      :required="!stored?.clientSecretSet"
      :aria-describedby="describedby"
      :aria-invalid="invalid('clientSecret')"
    />
  </FormField>

  <FormField
    v-if="shows('tenantId')"
    id="provider-tenant"
    v-slot="{ describedby }"
    :label="t('identity.provider.tenant')"
    :hint="t('identity.provider.tenantHint')"
  >
    <Input
      id="provider-tenant"
      v-model="form.tenantId"
      class="font-mono"
      autocomplete="off"
      spellcheck="false"
      :placeholder="MICROSOFT_DEFAULT_TENANT"
      :aria-describedby="describedby"
      :aria-invalid="invalid('tenantId')"
    />
  </FormField>

  <FormField
    v-if="shows('issuer')"
    id="provider-issuer"
    v-slot="{ describedby }"
    :label="t('identity.provider.issuer')"
    :hint="t('identity.provider.issuerHint')"
  >
    <Input
      id="provider-issuer"
      v-model="form.issuer"
      type="url"
      class="font-mono"
      autocomplete="off"
      spellcheck="false"
      :placeholder="GITLAB_DEFAULT_ISSUER"
      :aria-describedby="describedby"
      :aria-invalid="invalid('issuer')"
    />
  </FormField>

  <div v-if="shows('teamId')" class="grid gap-4.5 sm:grid-cols-2">
    <FormField
      id="provider-team"
      v-slot="{ describedby }"
      :label="t('identity.provider.teamId')"
      :hint="t('identity.provider.appleIdHint')"
    >
      <Input
        id="provider-team"
        v-model="form.teamId"
        class="font-mono uppercase"
        autocomplete="off"
        spellcheck="false"
        maxlength="10"
        required
        :aria-describedby="describedby"
        :aria-invalid="invalid('teamId')"
      />
    </FormField>
    <FormField
      id="provider-key"
      v-slot="{ describedby }"
      :label="t('identity.provider.keyId')"
      :hint="t('identity.provider.appleIdHint')"
    >
      <Input
        id="provider-key"
        v-model="form.keyId"
        class="font-mono uppercase"
        autocomplete="off"
        spellcheck="false"
        maxlength="10"
        required
        :aria-describedby="describedby"
        :aria-invalid="invalid('keyId')"
      />
    </FormField>
  </div>

  <FormField
    v-if="shows('privateKey')"
    id="provider-private-key"
    v-slot="{ describedby }"
    :label="t('identity.provider.privateKey')"
    :hint="
      t(stored?.privateKeySet ? 'identity.provider.keyStoredHint' : 'identity.provider.keyHint')
    "
  >
    <textarea
      id="provider-private-key"
      v-model="form.privateKey"
      rows="5"
      spellcheck="false"
      autocomplete="off"
      :class="fieldVariants()"
      class="h-auto min-h-28 resize-y py-2 font-mono text-xs leading-[1.6]"
      :placeholder="t('identity.provider.keyPlaceholder')"
      :required="!stored?.privateKeySet"
      :aria-describedby="describedby"
      :aria-invalid="invalid('privateKey')"
    />
  </FormField>

  <div class="flex flex-col gap-2">
    <FormField
      id="provider-redirect"
      v-slot="{ describedby }"
      :label="t('identity.provider.redirect')"
      :hint="t('identity.provider.redirectHint')"
    >
      <div class="flex gap-2">
        <Input
          id="provider-redirect"
          v-model="form.redirectUri"
          type="url"
          class="min-w-0 flex-1 font-mono"
          autocomplete="off"
          spellcheck="false"
          required
          :aria-describedby="describedby"
          :aria-invalid="invalid('redirectUri')"
        />
        <Button
          type="button"
          variant="outline"
          class="shrink-0"
          :disabled="!form.redirectUri.trim()"
          @click="copy"
        >
          {{ t(copied ? 'identity.provider.copied' : 'identity.provider.copy') }}
        </Button>
      </div>
    </FormField>
    <div class="flex flex-col gap-0.5 rounded-control bg-muted px-3 py-2.5">
      <p class="text-[13px] leading-normal font-semibold">
        {{ t(`identity.provider.register.${type}.title`) }}
      </p>
      <p class="text-xs leading-[1.45] text-muted-foreground">
        {{ t(`identity.provider.register.${type}.where`) }}
        {{ t('identity.provider.registerExact') }}
      </p>
    </div>
  </div>

  <div v-if="shows('scopes')" class="flex flex-col gap-1.5">
    <label for="provider-scope" class="text-xs leading-[1.4] font-medium">
      {{ t('identity.provider.scopes') }}
    </label>
    <div
      class="flex min-h-9 flex-wrap items-center gap-1.5 rounded-control border border-input bg-background px-2 py-1.5 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring"
      :class="invalid('scopes') && 'border-destructive'"
    >
      <span
        v-for="value in form.scopes"
        :key="value"
        class="flex items-center gap-0.5 rounded-sm bg-muted py-0.5 pr-0.5 pl-1.5 font-mono text-xs"
      >
        {{ value }}
        <button
          type="button"
          class="focus-ring grid size-4 place-items-center rounded-sm text-muted-foreground hover:text-foreground"
          :aria-label="t('identity.provider.removeScope', { scope: value })"
          @click="removeScope(value)"
        >
          <X class="size-3" aria-hidden="true" />
        </button>
      </span>
      <input
        id="provider-scope"
        v-model="scope"
        class="min-w-24 flex-1 bg-transparent text-[13px] outline-none placeholder:text-muted-foreground"
        autocomplete="off"
        spellcheck="false"
        :placeholder="t('identity.provider.addScope')"
        aria-describedby="provider-scope-hint"
        :aria-invalid="invalid('scopes')"
        @keydown="scopeKey"
        @blur="addScope"
      />
    </div>
    <p id="provider-scope-hint" class="text-xs leading-[1.45] text-muted-foreground">
      {{ t('identity.provider.scopesHint') }}
    </p>
  </div>

  <FormField
    v-if="!shows('id')"
    id="provider-label"
    v-slot="{ describedby }"
    :label="t('identity.provider.label')"
    :hint="t('identity.provider.optional')"
  >
    <Input
      id="provider-label"
      v-model="form.displayName"
      autocomplete="off"
      :aria-describedby="describedby"
      :aria-invalid="invalid('displayName')"
    />
  </FormField>

  <div class="flex items-start justify-between gap-4">
    <div class="flex flex-col gap-0.5">
      <span id="provider-offer" class="text-[13px] leading-normal font-semibold">
        {{ t('identity.provider.offer') }}
      </span>
      <span id="provider-offer-hint" class="text-xs leading-[1.45] text-muted-foreground">
        {{ t('identity.provider.offerHint') }}
      </span>
    </div>
    <ConsoleSwitch
      v-model="form.enabled"
      labelledby="provider-offer"
      describedby="provider-offer-hint"
    />
  </div>
</template>
