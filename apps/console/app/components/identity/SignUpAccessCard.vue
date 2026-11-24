<script setup lang="ts">
import { SIGN_UP_ACCESSES } from '~/console.constants';
import type { IdentitySettings, SignUpAccess } from '~/console.types';

// The access a new account gets: open at once, or a waitlist an admin lets people out of. A
// choice applies at once; a read-only admin sees it.
const props = defineProps<{ settings: IdentitySettings; editable: boolean }>();
const { t } = useI18n();
const { save } = useIdentitySettings();

const pending = ref(false);
const status = ref<{ ok: boolean; text: string }>();

async function choose(access: SignUpAccess) {
  if (access === props.settings.signUpAccess || pending.value) {
    return;
  }
  pending.value = true;
  status.value = undefined;
  const answer = await save({ signUpAccess: access });
  pending.value = false;
  status.value = answer.ok
    ? { ok: true, text: t('identity.access.saved') }
    : { ok: false, text: t(errorKey(answer.code)) };
}
</script>

<template>
  <section
    class="flex flex-col gap-3.5 rounded-card border border-border bg-card p-4.5"
    aria-labelledby="sign-up-access-title"
  >
    <div class="flex flex-col gap-1">
      <h2 id="sign-up-access-title" class="text-[13px] leading-normal font-semibold">
        {{ t('identity.access.title') }}
      </h2>
      <p id="sign-up-access-lead" class="text-xs leading-[1.45] text-muted-foreground">
        {{ t('identity.access.lead') }}
      </p>
    </div>
    <div
      role="radiogroup"
      aria-labelledby="sign-up-access-title"
      aria-describedby="sign-up-access-lead"
      class="grid gap-2.5 sm:grid-cols-2"
    >
      <label
        v-for="access in SIGN_UP_ACCESSES"
        :key="access"
        class="flex items-start gap-2.5 rounded-control border px-3.5 py-3 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring"
        :class="[
          settings.signUpAccess === access ? 'border-foreground' : 'border-border',
          editable ? 'cursor-pointer' : 'cursor-default',
        ]"
      >
        <input
          type="radio"
          name="sign-up-access"
          class="mt-0.5 size-4 accent-foreground"
          :value="access"
          :checked="settings.signUpAccess === access"
          :disabled="!editable || pending"
          @change="choose(access)"
        />
        <span class="flex flex-col gap-0.5">
          <span class="text-[13px] leading-normal font-medium">
            {{ t(`identity.access.options.${access}.label`) }}
          </span>
          <span class="text-xs leading-[1.45] text-muted-foreground">
            {{ t(`identity.access.options.${access}.lead`) }}
          </span>
        </span>
      </label>
    </div>
    <p
      v-if="status"
      :role="status.ok ? 'status' : 'alert'"
      class="text-xs leading-[1.45]"
      :class="status.ok ? 'text-muted-foreground' : 'text-destructive'"
    >
      {{ status.text }}
    </p>
  </section>
</template>
