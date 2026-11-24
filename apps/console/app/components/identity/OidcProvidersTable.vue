<script setup lang="ts">
import { ChevronRight } from '@lucide/vue';
import type { OAuthProvider } from '~/console.types';

// The instance's own OpenID Connect providers (Okta, Auth0, Keycloak…): as many as it adds, each
// under its own id. For owners and admins, a provider's name opens its sheet.
const props = defineProps<{ providers: OAuthProvider[] }>();
const { t } = useI18n();
const host = useBlockHost();

const rows = computed(() =>
  props.providers
    .filter((one) => one.type === 'oidc')
    .map((provider) => ({
      provider,
      to: host.href('signInProvider', { provider: provider.provider }),
    })),
);
</script>

<template>
  <section class="flex flex-col gap-3" aria-labelledby="oidc-providers-title">
    <div class="flex flex-col gap-1">
      <h2 id="oidc-providers-title" class="text-base leading-[1.4] font-semibold">
        {{ t('identity.oidc.title') }}
      </h2>
      <p class="text-xs leading-[1.45] text-muted-foreground">{{ t('identity.oidc.lead') }}</p>
    </div>
    <div
      v-if="rows.length"
      class="focus-ring overflow-x-auto rounded-card border border-border bg-card"
      tabindex="0"
      role="region"
      :aria-label="t('identity.oidc.title')"
    >
      <table class="w-full min-w-170 text-left text-[13px] leading-normal">
        <thead class="bg-muted text-xs leading-[1.4] font-medium text-muted-foreground">
          <tr class="h-9.5 border-b border-border">
            <th scope="col" class="w-45 pr-3 pl-4 font-medium">{{ t('identity.oidc.name') }}</th>
            <th scope="col" class="w-36 pr-3 font-medium">{{ t('identity.oidc.id') }}</th>
            <th scope="col" class="pr-3 font-medium">{{ t('identity.oidc.discovery') }}</th>
            <th scope="col" class="w-28 pr-4 font-medium">{{ t('identity.oidc.status') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="row in rows"
            :key="row.provider.provider"
            class="h-13 border-b border-border last:border-0"
          >
            <td class="pr-3 pl-4 font-semibold">
              <NuxtLink
                v-if="row.to"
                :to="row.to"
                class="focus-ring inline-flex items-center gap-1 rounded-sm hover:underline"
              >
                {{ row.provider.displayName }}
                <ChevronRight class="size-3.5 text-muted-foreground" aria-hidden="true" />
              </NuxtLink>
              <template v-else>{{ row.provider.displayName }}</template>
            </td>
            <td class="pr-3 font-mono text-xs">{{ row.provider.provider }}</td>
            <td class="max-w-0 truncate pr-3 font-mono text-xs text-muted-foreground">
              {{ row.provider.options.discoveryUrl }}
            </td>
            <td class="pr-4">
              <StatusPill
                :tone="row.provider.enabled ? 'success' : 'neutral'"
                :label="
                  t(row.provider.enabled ? 'identity.methods.enabled' : 'identity.methods.disabled')
                "
              />
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p
      v-else
      class="rounded-card border border-dashed border-border px-4 py-6 text-center text-[13px] text-muted-foreground"
    >
      {{ t('identity.oidc.empty') }}
    </p>
  </section>
</template>
