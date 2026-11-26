<script setup lang="ts">
import { Button } from '~/components/trame/ui/button';
import { Input } from '~/components/trame/ui/input';
import { REFERRAL_CODE_PLACEHOLDER, REFERRAL_URL_TEMPLATE_MAX_LENGTH } from '~/console.constants';
import type { ApiOutcome, EarlyAccessProfile, EarlyAccessSettings } from '~/console.types';

// The early access form's settings: the profiles a visitor picks from (added and removed at once)
// and the referral link each person on the waitlist shares (saved with Save).
const props = defineProps<{
  profiles: EarlyAccessProfile[];
  settings: EarlyAccessSettings;
  addProfile: (code: string) => Promise<ApiOutcome<EarlyAccessProfile>>;
  removeProfile: (code: string) => Promise<ApiOutcome<unknown>>;
  saveSettings: (template: string | null) => Promise<ApiOutcome<EarlyAccessSettings>>;
}>();
const { t } = useI18n();
const { session } = useAdminSession();
const editable = computed(() => roleAllows(session.value?.admin.role, 'earlyAccessEdit'));

const referralHint = computed(() =>
  t('earlyAccess.referral.hint', { placeholder: REFERRAL_CODE_PLACEHOLDER }),
);
// An example address; written in the script, as braces in a template attribute confuse vue-tsc.
const referralExample = `https://example.com/join?ref=${REFERRAL_CODE_PLACEHOLDER}`;
const link = ref(props.settings.referralUrlTemplate ?? '');
const pending = ref(false);
const invalid = ref(false);
const status = ref<{ ok: boolean; text: string }>();

async function submit() {
  status.value = undefined;
  invalid.value = !referralTemplateValid(link.value);
  if (invalid.value) {
    status.value = {
      ok: false,
      text: t('earlyAccess.referral.invalid', { placeholder: REFERRAL_CODE_PLACEHOLDER }),
    };
    return;
  }
  const value = link.value.trim() || null;
  if (value === props.settings.referralUrlTemplate) {
    status.value = { ok: true, text: t('earlyAccess.unchanged') };
    return;
  }
  pending.value = true;
  const answer = await props.saveSettings(value);
  pending.value = false;
  status.value = answer.ok
    ? { ok: true, text: t('earlyAccess.saved') }
    : { ok: false, text: t(errorKey(answer.code)) };
}
</script>

<template>
  <div class="flex flex-col gap-5">
    <CodeWhitelist
      id="early-access-profiles"
      :title="t('earlyAccess.profiles.title')"
      :lead="t('earlyAccess.profiles.lead')"
      placeholder="NEW_PROFILE"
      :hint="t('earlyAccess.profiles.hint')"
      :empty="t('earlyAccess.profiles.empty')"
      :codes="profiles.map((profile) => profile.code)"
      :editable="editable"
      :add="addProfile"
      :remove="removeProfile"
    />

    <form class="flex flex-col gap-5" novalidate @submit.prevent="submit">
      <section
        class="flex flex-col gap-3.5 rounded-card border border-border bg-card p-5"
        aria-labelledby="early-access-referral"
      >
        <div class="flex flex-col gap-1">
          <h2 id="early-access-referral" class="text-[13px] font-semibold">
            {{ t('earlyAccess.referral.title') }}
          </h2>
          <p class="text-xs leading-[1.45] text-muted-foreground">
            {{ t('earlyAccess.referral.lead') }}
          </p>
        </div>
        <FormField
          id="early-access-template"
          v-slot="{ describedby }"
          :label="t('earlyAccess.referral.label')"
          :hint="referralHint"
        >
          <Input
            id="early-access-template"
            v-model="link"
            type="url"
            inputmode="url"
            class="font-mono text-xs"
            :placeholder="referralExample"
            spellcheck="false"
            :maxlength="REFERRAL_URL_TEMPLATE_MAX_LENGTH"
            autocomplete="off"
            :disabled="!editable"
            :aria-describedby="describedby"
            :aria-invalid="invalid || undefined"
          />
        </FormField>
      </section>
      <div v-if="editable" class="flex flex-wrap items-center justify-end gap-3">
        <p
          v-if="status"
          :role="status.ok ? 'status' : 'alert'"
          class="text-[13px]"
          :class="status.ok ? 'text-muted-foreground' : 'text-destructive'"
        >
          {{ status.text }}
        </p>
        <Button type="submit" :disabled="pending">{{ t('earlyAccess.save') }}</Button>
      </div>
    </form>
  </div>
</template>
