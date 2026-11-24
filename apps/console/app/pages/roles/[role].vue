<script setup lang="ts">
import { CONSOLE_ROUTES } from '~/console.constants';

// Changing a role: a sheet over its tab, for owners and admins (a read-only admin goes back to the
// roles). The owner role is never changed; an unknown role goes back to the roles too.
definePageMeta({ consoleRoute: 'role', deniedRedirect: CONSOLE_ROUTES.roles });

const { t } = useI18n();
const route = useRoute();
const { roles, catalog } = useRoles();
const role = computed(() => roles.value?.find((one) => one.id === route.params.role));
useHead({ title: () => role.value?.name ?? t('memberRoles.sheet.editTitle') });
useBreadcrumb(() => [{ label: t('memberRoles.title'), to: CONSOLE_ROUTES.roles }]);

watchEffect(() => {
  if (roles.value && (!role.value || isOwnerRole(role.value))) {
    void navigateTo(CONSOLE_ROUTES.roles, { replace: true });
  }
});
const leave = () =>
  navigateTo(role.value?.scope === 'project' ? CONSOLE_ROUTES.projectRoles : CONSOLE_ROUTES.roles);
</script>

<template>
  <RolesTab :scope="role?.scope ?? 'organization'" />
  <RoleSheet
    v-if="role && catalog && !isOwnerRole(role)"
    :key="role.id"
    :scope="role.scope"
    :catalog="catalog"
    :stored="role"
    @close="leave"
  />
</template>
