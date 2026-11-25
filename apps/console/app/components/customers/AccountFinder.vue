<script setup lang="ts">
import { Button } from '~/components/trame/ui/button';
import { Input } from '~/components/trame/ui/input';
import { ACCOUNT_ACCESS_TONES } from '~/console.constants';
import type { CustomerAccount } from '~/console.types';

// Finds an application user by the exact email, shows who it is and its access, and lets owners and
// admins give access to an account on the waitlist. The email stays in the page, never in the URL.
const { t, locale } = useI18n();
const { session } = useAdminSession();
const { find, changeAccess } = useCustomerAccounts();

const editable = computed(() => roleAllows(session.value?.admin.role, 'accountAccessEdit'));
const email = ref('');
const searched = ref<string>();
const account = ref<CustomerAccount | null>();
const pending = ref(false);
const error = ref<string>();
const granting = ref(false);
const accessError = ref<string>();

async function search() {
  const typed = email.value.trim();
  error.value = undefined;
  accessError.value = undefined;
  if (!typed) {
    error.value = t('accounts.emailRequired');
    return;
  }
  pending.value = true;
  const answer = await find(typed);
  pending.value = false;
  if (!answer.ok) {
    account.value = undefined;
    error.value = t(answer.status === 400 ? 'accounts.emailInvalid' : errorKey(answer.code));
    return;
  }
  searched.value = typed;
  account.value = answer.data;
}

async function giveAccess() {
  if (!account.value) {
    return;
  }
  granting.value = true;
  accessError.value = undefined;
  const answer = await changeAccess(account.value.id, 'GRANTED');
  granting.value = false;
  if (answer.ok) {
    account.value = answer.data;
  } else {
    accessError.value = t(errorKey(answer.code));
  }
}

const created = computed(() =>
  account.value
    ? new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium' }).format(
        new Date(account.value.createdAt),
      )
    : '',
);
const language = computed(() =>
  account.value ? languageName(account.value.locale, locale.value) : '',
);
</script>

<template>
  <div class="flex flex-col gap-5">
    <form
      class="flex flex-col gap-2 rounded-card border border-border bg-card p-5"
      novalidate
      @submit.prevent="search"
    >
      <label for="account-email" class="text-xs font-medium">{{ t('accounts.email') }}</label>
      <div class="flex gap-2">
        <Input
          id="account-email"
          v-model="email"
          type="email"
          autocomplete="off"
          spellcheck="false"
          class="min-w-0 flex-1"
          aria-describedby="account-email-hint"
          :aria-invalid="error ? true : undefined"
        />
        <Button type="submit" :disabled="pending">{{ t('accounts.find') }}</Button>
      </div>
      <p id="account-email-hint" class="text-xs leading-[1.45] text-muted-foreground">
        {{ t('accounts.hint') }}
      </p>
      <p v-if="error" class="text-xs text-destructive" role="alert">{{ error }}</p>
    </form>

    <p
      v-if="account === null"
      class="rounded-card border border-dashed border-border px-5 py-6 text-center text-[13px] text-muted-foreground"
      role="status"
    >
      {{ t('accounts.none', { email: searched }) }}
    </p>

    <section
      v-else-if="account"
      class="flex flex-col gap-4 rounded-card border border-border bg-card p-5"
      :aria-label="account.firstName || account.email"
    >
      <div class="flex items-start gap-3">
        <span
          class="flex size-10 shrink-0 items-center justify-center rounded-pill bg-muted text-[13px] font-semibold"
          aria-hidden="true"
        >
          {{ (account.firstName || account.email).charAt(0).toUpperCase() }}
        </span>
        <div class="flex min-w-0 flex-1 flex-col gap-1">
          <span class="truncate text-[13px] font-semibold">{{
            account.firstName || account.email
          }}</span>
          <span class="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span class="truncate">{{ account.email }}</span>
            <StatusPill
              :tone="account.emailVerified ? 'success' : 'neutral'"
              :label="t(account.emailVerified ? 'accounts.verified' : 'accounts.unverified')"
            />
          </span>
        </div>
        <StatusPill
          :tone="ACCOUNT_ACCESS_TONES[account.access]"
          :label="t(`accounts.access.${account.access}`)"
        />
      </div>

      <dl class="flex flex-wrap gap-x-8 gap-y-3 text-xs">
        <div class="flex flex-col gap-1">
          <dt class="text-muted-foreground">{{ t('accounts.id') }}</dt>
          <dd class="font-mono">{{ account.id }}</dd>
        </div>
        <div class="flex flex-col gap-1">
          <dt class="text-muted-foreground">{{ t('accounts.language') }}</dt>
          <dd class="text-[13px]">{{ language }}</dd>
        </div>
        <div class="flex flex-col gap-1">
          <dt class="text-muted-foreground">{{ t('accounts.created') }}</dt>
          <dd class="text-[13px]">{{ created }}</dd>
        </div>
      </dl>

      <div class="flex flex-wrap items-center gap-3 border-t border-border pt-4">
        <div class="flex min-w-60 flex-1 flex-col gap-1">
          <h2 class="text-[13px] font-semibold">{{ t('accounts.accessTitle') }}</h2>
          <p class="text-xs leading-[1.45] text-muted-foreground">
            {{ t(`accounts.accessLead.${account.access}`) }}
          </p>
          <p v-if="accessError" class="text-xs text-destructive" role="alert">{{ accessError }}</p>
        </div>
        <Button
          v-if="editable && account.access === 'WAITLIST'"
          type="button"
          :disabled="granting"
          @click="giveAccess"
        >
          {{ t('accounts.giveAccess') }}
        </Button>
      </div>
    </section>
  </div>
</template>
