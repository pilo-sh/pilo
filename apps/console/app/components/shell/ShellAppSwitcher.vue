<script setup lang="ts">
import { Check } from '@lucide/vue';
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui';

// The application switcher, the same self-hosted and on Cloud. A self-hosted instance serves one
// application: the menu lists it alone, checked. The API serves no application name yet, so the
// console's own name stands in.
const { t } = useI18n();
const name = computed(() => t('shell.name'));
const initial = computed(() => name.value.charAt(0).toUpperCase());
</script>

<template>
  <DropdownMenuRoot>
    <DropdownMenuTrigger
      class="flex size-9 shrink-0 items-center justify-center rounded-field bg-primary text-[13px] font-semibold text-primary-foreground outline-none focus-ring"
      :aria-label="t('shell.applications')"
    >
      {{ initial }}
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent
        side="right"
        align="start"
        :side-offset="6"
        class="z-50 w-65 rounded-card border border-border bg-popover px-1 py-1.5 shadow-dropdown"
      >
        <DropdownMenuLabel class="px-3 py-1 text-xs text-muted-foreground">
          {{ t('shell.applications') }}
        </DropdownMenuLabel>
        <DropdownMenuItem
          class="flex items-center gap-2.5 rounded-field bg-accent py-1.5 pr-2.5 pl-2 outline-none"
        >
          <span
            class="flex size-7 shrink-0 items-center justify-center rounded-control bg-primary text-xs font-medium text-primary-foreground"
          >
            {{ initial }}
          </span>
          <span class="flex min-w-0 flex-1 flex-col">
            <span class="truncate text-[13px] font-semibold text-foreground">{{ name }}</span>
            <span class="text-[11.5px] text-muted-foreground">{{ t('shell.thisInstance') }}</span>
          </span>
          <Check class="size-4 text-foreground" aria-hidden="true" />
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>
