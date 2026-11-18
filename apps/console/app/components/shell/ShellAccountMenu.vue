<script setup lang="ts">
import { Lock, Monitor } from '@lucide/vue';
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui';
import { CONSOLE_ACTIONS, THEME_PREFERENCES } from '~/console.constants';

// The signed-in admin's menu: who they are and their role, their password (once the console has
// that page), the colour scheme, and the sign-out.
defineProps<{ side?: 'right' | 'bottom' }>();
const { t } = useI18n();
const { session } = useAdminSession();
const host = useBlockHost();
const theme = useConsoleTheme();

const admin = computed(() => session.value?.admin);
const initials = computed(() =>
  (admin.value?.name ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join(''),
);
const password = computed(() => host.href('accountPassword'));

async function signOut() {
  await host.act?.(CONSOLE_ACTIONS.signOut);
}
</script>

<template>
  <DropdownMenuRoot v-if="admin">
    <DropdownMenuTrigger
      class="flex size-8 shrink-0 items-center justify-center rounded-full border border-border bg-muted text-xs font-medium text-foreground outline-none focus-ring"
      :aria-label="t('shell.account', { name: admin.name })"
    >
      {{ initials }}
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent
        :side="side ?? 'right'"
        align="end"
        :side-offset="6"
        class="z-50 w-65 rounded-card border border-border bg-popover py-1.5 shadow-dropdown"
      >
        <div class="flex flex-col gap-0.5 px-3 pt-1.5 pb-2">
          <span class="truncate text-[13px] font-semibold text-foreground">{{ admin.name }}</span>
          <span class="truncate text-xs text-muted-foreground">
            {{ admin.email }} · {{ t(`roles.${admin.role}`) }}
          </span>
        </div>
        <DropdownMenuSeparator class="my-1 h-px bg-border" />
        <DropdownMenuItem
          v-if="password"
          class="flex h-8 cursor-pointer items-center gap-2.5 pr-2 pl-3 text-[13px] text-foreground outline-none data-highlighted:bg-accent"
          @select="navigateTo(password)"
        >
          <Lock class="size-4" :stroke-width="1.8" aria-hidden="true" />
          {{ t('shell.password') }}
        </DropdownMenuItem>
        <div class="flex h-8 items-center gap-2.5 pr-2 pl-3 text-[13px] text-foreground">
          <Monitor class="size-4" :stroke-width="1.8" aria-hidden="true" />
          <span id="console-theme-label">{{ t('shell.theme.label') }}</span>
          <span class="flex-1" />
          <div
            role="radiogroup"
            aria-labelledby="console-theme-label"
            class="flex gap-0.5 rounded-field bg-muted p-0.5"
          >
            <button
              v-for="value in THEME_PREFERENCES"
              :key="value"
              type="button"
              role="radio"
              :aria-checked="theme.preference.value === value"
              class="rounded-control px-1.5 py-0.5 text-[11.5px] outline-none focus-ring"
              :class="
                theme.preference.value === value
                  ? 'bg-background text-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              "
              @click="theme.set(value)"
            >
              {{ t(`shell.theme.${value}`) }}
            </button>
          </div>
        </div>
        <DropdownMenuSeparator class="my-1 h-px bg-border" />
        <DropdownMenuItem
          class="flex h-8 cursor-pointer items-center pr-2 pl-3 text-[13px] text-foreground outline-none data-highlighted:bg-accent"
          @select="signOut"
        >
          {{ t('shell.signOut') }}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>
