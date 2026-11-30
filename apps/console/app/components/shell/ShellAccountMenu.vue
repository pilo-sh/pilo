<script setup lang="ts">
import { Monitor } from '@lucide/vue';
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui';
import { CONSOLE_ACTIONS, THEME_PREFERENCES } from '~/console.constants';

// The signed-in admin's row at the foot of the sidebar (avatar, email, role) and its menu: the
// colour scheme and the sign-out. Their password is in the settings menu.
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

async function signOut() {
  await host.act?.(CONSOLE_ACTIONS.signOut);
}
</script>

<template>
  <DropdownMenuRoot v-if="admin">
    <DropdownMenuTrigger
      class="flex w-full items-center gap-2.5 rounded-card py-1 pr-2 pl-1.5 text-left outline-none hover:bg-accent focus-ring"
      :aria-label="t('shell.account', { name: admin.name })"
    >
      <span
        class="flex size-7 shrink-0 items-center justify-center rounded-full border border-border bg-muted text-[11.5px] leading-[1.45] text-foreground"
        aria-hidden="true"
      >
        {{ initials }}
      </span>
      <span class="flex min-w-0 flex-1 flex-col text-xs">
        <span class="truncate leading-[1.4] font-medium text-foreground">{{ admin.email }}</span>
        <span class="truncate leading-[1.45] text-muted-foreground">
          {{ t(`roles.${admin.role}`) }}
        </span>
      </span>
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent
        side="top"
        align="start"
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
