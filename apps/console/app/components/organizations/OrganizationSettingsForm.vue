<script setup lang="ts">
import { Button } from '~/components/trame/ui/button';
import { Checkbox } from '~/components/trame/ui/checkbox';
import { Input } from '~/components/trame/ui/input';
import { fieldVariants } from '~/components/trame/ui/lib/controls';
import {
  FIRST_VISITS,
  ORGANIZATION_NAME_MAX_LENGTH,
  PROJECT_VISIBILITIES,
} from '~/console.constants';
import type { OrganizationSettings, OrganizationsForm, ProjectSettings } from '~/console.types';

// How the customer's customers group their work and invite others: the kinds of organization,
// what happens at a person's first visit, and the pages of the customer's front invitations and
// access requests lead to, for organizations and projects. One Save sends both settings; a
// read-only admin sees them.
const props = defineProps<{ organization: OrganizationSettings; project: ProjectSettings }>();
const { t } = useI18n();
const { session } = useAdminSession();
const { save } = useOrganizationSettings();

const editable = computed(() => roleAllows(session.value?.admin.role, 'organizationSettingsEdit'));
const form = ref<OrganizationsForm>(organizationsForm(props.organization, props.project));
const pending = ref(false);
const status = ref<{ ok: boolean; text: string }>();
const refused = ref<string[]>([]);
const invalid = (field: string) => refused.value.includes(field) || undefined;

// A kind turned off closes the first visit choice that needs it.
watch(
  () => [form.value.teamOrganizationsEnabled, form.value.personalOrganizationEnabled],
  () => {
    if (!firstVisitAllowed(form.value.firstVisit, form.value)) {
      form.value.firstVisit = 'nothing';
    }
  },
);

const kinds = [
  { id: 'team', field: 'teamOrganizationsEnabled' },
  { id: 'personal', field: 'personalOrganizationEnabled' },
] as const;
const urlFields = (scope: 'organization' | 'project') =>
  scope === 'organization'
    ? ([
        { id: 'invitationUrl', hint: 'invitation' },
        { id: 'accessRequestUrl', hint: 'accessRequest' },
      ] as const)
    : ([
        { id: 'projectInvitationUrl', hint: 'invitation' },
        { id: 'projectAccessRequestUrl', hint: 'projectAccessRequest' },
      ] as const);

async function submit() {
  status.value = undefined;
  refused.value = organizationsProblems(form.value);
  if (refused.value.length) {
    status.value = {
      ok: false,
      text: t(refused.value.includes('kinds') ? 'organizations.kinds.required' : 'errors.invalid'),
    };
    return;
  }
  pending.value = true;
  const answers = await save(organizationsInput(form.value));
  pending.value = false;
  const failed = answers.find((answer) => !answer.ok);
  status.value =
    failed && !failed.ok
      ? { ok: false, text: t(errorKey(failed.code)) }
      : { ok: true, text: t('organizations.saved') };
}
</script>

<template>
  <form class="flex flex-col gap-5.5" novalidate @submit.prevent="submit">
    <fieldset
      class="flex flex-col gap-4 rounded-card border border-border bg-card p-4.5"
      :disabled="!editable"
      aria-describedby="organization-kinds-lead"
    >
      <div class="flex flex-col gap-1">
        <legend class="text-[13px] leading-normal font-semibold">
          {{ t('organizations.kinds.title') }}
        </legend>
        <p
          id="organization-kinds-lead"
          class="text-xs leading-[1.45]"
          :class="invalid('kinds') ? 'text-destructive' : 'text-muted-foreground'"
        >
          {{ t('organizations.kinds.lead') }}
        </p>
      </div>
      <div v-for="kind in kinds" :key="kind.id" class="flex items-center gap-4">
        <div class="flex min-w-0 flex-1 flex-col gap-0.5">
          <p :id="`organization-kind-${kind.id}`" class="text-[13px] leading-normal font-medium">
            {{ t(`organizations.kinds.${kind.id}.label`) }}
          </p>
          <p
            :id="`organization-kind-${kind.id}-hint`"
            class="text-xs leading-[1.45] text-muted-foreground"
          >
            {{ t(`organizations.kinds.${kind.id}.lead`) }}
          </p>
        </div>
        <ConsoleSwitch
          v-model="form[kind.field]"
          :labelledby="`organization-kind-${kind.id}`"
          :describedby="`organization-kind-${kind.id}-hint`"
          :disabled="!editable"
        />
      </div>
    </fieldset>

    <fieldset
      class="flex flex-col gap-3 rounded-card border border-border bg-card p-4.5"
      :disabled="!editable"
    >
      <div class="mb-1 flex flex-col gap-1">
        <legend class="text-[13px] leading-normal font-semibold">
          {{ t('organizations.firstVisit.title') }}
        </legend>
        <p class="text-xs leading-[1.45] text-muted-foreground">
          {{ t('organizations.firstVisit.lead') }}
        </p>
      </div>
      <div
        v-for="visit in FIRST_VISITS"
        :key="visit"
        class="flex flex-col gap-3 rounded-control border px-3.5 py-3 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring"
        :class="[
          form.firstVisit === visit ? 'border-foreground' : 'border-border',
          firstVisitAllowed(visit, form) ? '' : 'opacity-55',
        ]"
      >
        <label
          class="flex items-start gap-2.5"
          :class="editable && firstVisitAllowed(visit, form) ? 'cursor-pointer' : 'cursor-default'"
        >
          <input
            v-model="form.firstVisit"
            type="radio"
            name="first-visit"
            class="mt-0.5 size-4 accent-foreground"
            :value="visit"
            :disabled="!editable || !firstVisitAllowed(visit, form)"
          />
          <span class="flex flex-col gap-0.5">
            <span class="text-[13px] leading-normal font-medium">
              {{ t(`organizations.firstVisit.options.${visit}.label`) }}
            </span>
            <span class="text-xs leading-[1.45] text-muted-foreground">
              {{
                firstVisitAllowed(visit, form)
                  ? t(`organizations.firstVisit.options.${visit}.lead`)
                  : t(`organizations.firstVisit.options.${visit}.needs`)
              }}
            </span>
          </span>
        </label>
        <div
          v-if="visit === 'team' && form.firstVisit === 'team'"
          class="flex flex-col gap-1.5 pl-6.5"
        >
          <div class="flex items-center gap-2.5">
            <label for="organization-name" class="shrink-0 text-xs text-muted-foreground">
              {{ t('organizations.firstVisit.named') }}
            </label>
            <Input
              id="organization-name"
              v-model="form.defaultOrganizationName"
              class="font-mono"
              :maxlength="ORGANIZATION_NAME_MAX_LENGTH"
              autocomplete="off"
              aria-describedby="organization-name-hint"
              :aria-invalid="invalid('defaultOrganizationName')"
            />
          </div>
          <p id="organization-name-hint" class="text-xs leading-[1.45] text-muted-foreground">
            {{ t('organizations.firstVisit.nameHint', { firstName: PLACEHOLDERS.firstName }) }}
          </p>
        </div>
      </div>
    </fieldset>

    <fieldset
      v-for="scope in ['organization', 'project'] as const"
      :key="scope"
      class="flex flex-col gap-4 rounded-card border border-border bg-card p-4.5"
      :disabled="!editable"
    >
      <div class="mb-1">
        <legend class="text-[13px] leading-normal font-semibold">
          {{ t(`organizations.${scope}.title`) }}
        </legend>
      </div>
      <FormField
        v-if="scope === 'project'"
        id="project-visibility"
        v-slot="{ describedby }"
        :label="t('organizations.project.visibility')"
        :hint="t('organizations.project.visibilityHint')"
      >
        <select
          id="project-visibility"
          v-model="form.projectVisibility"
          :class="fieldVariants()"
          :aria-describedby="describedby"
        >
          <option v-for="visibility in PROJECT_VISIBILITIES" :key="visibility" :value="visibility">
            {{ t(`organizations.project.visibilities.${visibility}`) }}
          </option>
        </select>
      </FormField>
      <FormField
        v-for="field in urlFields(scope)"
        :id="`organizations-${field.id}`"
        :key="field.id"
        v-slot="{ describedby }"
        :label="t(`organizations.urls.${field.hint}.label`)"
        :hint="t(`organizations.urls.${field.hint}.hint`, PLACEHOLDERS)"
      >
        <Input
          :id="`organizations-${field.id}`"
          v-model="form[field.id]"
          type="url"
          class="font-mono"
          autocomplete="off"
          spellcheck="false"
          :placeholder="t(`organizations.urls.${field.hint}.placeholder`, PLACEHOLDERS)"
          :aria-describedby="describedby"
          :aria-invalid="invalid(field.id)"
        />
      </FormField>
      <label class="flex cursor-pointer items-center gap-2.5">
        <Checkbox
          v-if="scope === 'organization'"
          v-model="form.invitationsGrantAccess"
          :disabled="!editable"
        />
        <Checkbox v-else v-model="form.projectInvitationsGrantAccess" :disabled="!editable" />
        <span class="text-[13px] leading-normal">{{ t('organizations.waitlist') }}</span>
      </label>
    </fieldset>

    <div class="flex flex-wrap items-center justify-end gap-3">
      <p
        v-if="status"
        :role="status.ok ? 'status' : 'alert'"
        class="mr-auto text-xs leading-[1.45]"
        :class="status.ok ? 'text-muted-foreground' : 'text-destructive'"
      >
        {{ status.text }}
      </p>
      <Button v-if="editable" type="submit" :disabled="pending">
        {{ t('organizations.save') }}
      </Button>
    </div>
  </form>
</template>
