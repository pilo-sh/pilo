<script setup lang="ts">
import { Plus } from '@lucide/vue';
import { Button } from '~/components/trame/ui/button';
import type { AdminRow, InstanceAdmin } from '~/console.types';

// The instance's admins: every role sees them; owners alone add or manage one (the host gives the
// other roles neither the add button nor the rows' links).
const { t, locale } = useI18n();
useHead({ title: () => t('admins.title') });
useBreadcrumb(() => [{ label: t('admins.title') }]);

const host = useBlockHost();
const { session } = useAdminSession();
const { admins, refresh } = useAdmins();
onMounted(() => void refresh());

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
function signedIn(admin: InstanceAdmin): string {
  if (!admin.lastSignedInAt) {
    return t('admins.neverSignedIn');
  }
  const at = new Date(admin.lastSignedInAt);
  return sameDay(at, new Date())
    ? t('admins.today', {
        time: new Intl.DateTimeFormat(locale.value, { timeStyle: 'short' }).format(at),
      })
    : new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium' }).format(at);
}
const rows = computed<AdminRow[]>(() =>
  (admins.value ?? []).map((admin) => ({
    id: admin.id,
    name: admin.name,
    email: admin.email,
    role: t(`roles.${admin.role}`),
    signedIn: signedIn(admin),
    you: admin.id === session.value?.admin.id,
  })),
);
const add = computed(() => host.href('adminNew'));
</script>

<template>
  <ConsolePageHeader :title="t('admins.title')" :lead="t('admins.lead')">
    <template v-if="add" #actions>
      <Button as-child>
        <NuxtLink :to="add"><Plus aria-hidden="true" />{{ t('admins.add') }}</NuxtLink>
      </Button>
    </template>
  </ConsolePageHeader>
  <AdminsTable v-if="admins" :rows="rows" />
</template>
