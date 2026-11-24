<script setup lang="ts">
import { CONSOLE_ROUTES } from '~/console.constants';
import type { RoleScope } from '~/console.types';

// Creating a role: a sheet over its tab, for owners and admins (a read-only admin goes back to the
// roles). `?scope=project` makes a project role.
definePageMeta({ consoleRoute: 'roleNew', deniedRedirect: CONSOLE_ROUTES.roles });

const { t } = useI18n();
const route = useRoute();
const scope: RoleScope = route.query.scope === 'project' ? 'project' : 'organization';
const back = scope === 'project' ? CONSOLE_ROUTES.projectRoles! : CONSOLE_ROUTES.roles!;
useHead({ title: () => t('memberRoles.sheet.newTitle') });
useBreadcrumb(() => [{ label: t('memberRoles.title'), to: CONSOLE_ROUTES.roles }]);

const { catalog } = useRoles();
const leave = () => navigateTo(back);
</script>

<template>
  <RolesTab :scope="scope" />
  <RoleSheet v-if="catalog" :scope="scope" :catalog="catalog" @close="leave" />
</template>
