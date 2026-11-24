<script setup lang="ts">
import { Plus } from '@lucide/vue';
import { Button } from '~/components/trame/ui/button';
import { API_KEY_SCOPES_SHOWN, HOUR_MS, MINUTE_MS } from '~/console.constants';
import type { ApiKeyRow, InstanceApiKey } from '~/console.types';

// The instance's API keys, newest first: every role sees them; owners and admins create and revoke
// them (the host gives a read-only admin neither New key nor Revoke). The API keys page shows it,
// and so does the page creating one, under its sheet.
const { t, locale } = useI18n();

const host = useBlockHost();
const { session } = useAdminSession();
const { apiKeys, refresh } = useApiKeys();
onMounted(() => void refresh());

const day = (at: Date) =>
  new Intl.DateTimeFormat(locale.value, {
    day: 'numeric',
    month: 'short',
    ...(at.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }),
  }).format(at);

// Minutes or hours ago within the day, the date before.
function lastUsed(key: InstanceApiKey, now: Date): string | undefined {
  if (!key.lastUsedAt) {
    return undefined;
  }
  const at = new Date(key.lastUsedAt);
  const ago = now.getTime() - at.getTime();
  const relative = new Intl.RelativeTimeFormat(locale.value, { numeric: 'auto', style: 'short' });
  if (ago < HOUR_MS) {
    return relative.format(-Math.max(1, Math.round(ago / MINUTE_MS)), 'minute');
  }
  return at.toDateString() === now.toDateString()
    ? relative.format(-Math.round(ago / HOUR_MS), 'hour')
    : day(at);
}

// Until when an active key runs, or since when a revoked one stopped.
function since(key: InstanceApiKey, state: ApiKeyRow['state']): string | undefined {
  if (state === 'revoked' && key.revokedAt) {
    return day(new Date(key.revokedAt));
  }
  return state === 'active' && key.expiresAt
    ? t('apiKeys.until', { date: day(new Date(key.expiresAt)) })
    : undefined;
}

const rows = computed<ApiKeyRow[]>(() => {
  const now = new Date();
  return (apiKeys.value ?? []).map((key) => {
    const state = apiKeyState(key, now);
    return {
      id: key.id,
      name: key.name,
      prefix: key.prefix,
      scopes: key.scopes.slice(0, API_KEY_SCOPES_SHOWN),
      more: Math.max(0, key.scopes.length - API_KEY_SCOPES_SHOWN),
      lastUsed: lastUsed(key, now),
      state,
      since: since(key, state),
    };
  });
});

const add = computed(() => host.href('apiKeyNew'));
// Revoking is not a page: the role decides, as for the host's links.
// Revoking is not a page: the role decides, as it does for the host's links.
const revocable = computed(() => roleAllows(session.value?.admin.role, 'apiKeyRevoke'));
const revoking = ref<ApiKeyRow>();
</script>

<template>
  <ConsolePageHeader :title="t('apiKeys.title')" :lead="t('apiKeys.lead')">
    <template v-if="add" #actions>
      <Button as-child>
        <NuxtLink :to="add"><Plus aria-hidden="true" />{{ t('apiKeys.add') }}</NuxtLink>
      </Button>
    </template>
  </ConsolePageHeader>
  <template v-if="apiKeys">
    <ApiKeysTable
      v-if="rows.length"
      :rows="rows"
      :revocable="revocable"
      @revoke="(row) => (revoking = row)"
    />
    <p
      v-else
      class="rounded-card border border-dashed border-border px-4 py-8 text-center text-[13px] text-muted-foreground"
    >
      {{ t('apiKeys.empty') }}
    </p>
    <p class="text-xs leading-[1.45] text-muted-foreground">{{ t('apiKeys.note') }}</p>
  </template>
  <ApiKeyRevokeDialog v-if="revoking" :row="revoking" @close="revoking = undefined" />
</template>
