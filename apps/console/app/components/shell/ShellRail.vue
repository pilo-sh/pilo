<script setup lang="ts">
import { TooltipContent, TooltipPortal, TooltipRoot, TooltipTrigger } from 'reka-ui';
import type { NavSection } from '~/console.types';

// The console's first navigation level (56 px): the application switcher, the sections with
// their label under the icon, and the signed-in admin's account menu at the foot.
// With the submenu collapsed, a section with a submenu opens it as a popover instead of its page.
const props = defineProps<{ sections: NavSection[]; currentId?: string; menuOnClick?: boolean }>();
const emit = defineEmits<{ open: [section: NavSection, trigger: HTMLElement] }>();

function select(section: NavSection, event: MouseEvent) {
  if (props.menuOnClick && section.groups.length > 0) {
    event.preventDefault();
    emit('open', section, event.currentTarget as HTMLElement);
  }
}
const active = (section: NavSection) => section.id === props.currentId;
</script>

<template>
  <nav
    class="flex h-full w-14 shrink-0 flex-col items-center gap-0.5 bg-canvas py-3"
    :aria-label="$t('shell.sections')"
  >
    <ShellAppSwitcher />
    <div class="h-3" />
    <TooltipRoot v-for="section in sections" :key="section.id">
      <TooltipTrigger as-child>
        <NuxtLink
          :to="section.to"
          :aria-current="active(section) ? 'page' : undefined"
          class="group flex w-13 flex-col items-center gap-0.5 rounded-control py-1.25 outline-none focus-ring"
          @click="select(section, $event)"
        >
          <span
            class="flex h-6.5 w-9 items-center justify-center rounded-full transition-colors"
            :class="
              active(section)
                ? 'bg-accent text-foreground'
                : 'text-muted-foreground group-hover:bg-accent group-hover:text-foreground'
            "
          >
            <component :is="section.icon" class="size-4.5" :stroke-width="1.8" aria-hidden="true" />
          </span>
          <span
            class="max-w-full truncate px-0.5 text-[9.5px] leading-[1.45] tracking-[0.1px]"
            :class="active(section) ? 'font-medium text-foreground' : 'text-muted-foreground'"
          >
            {{ section.short }}
          </span>
        </NuxtLink>
      </TooltipTrigger>
      <TooltipPortal>
        <TooltipContent
          side="right"
          :side-offset="4"
          class="z-50 rounded-control bg-primary px-2 py-1 text-xs text-primary-foreground"
        >
          {{ section.label }}
        </TooltipContent>
      </TooltipPortal>
    </TooltipRoot>
    <div class="flex-1" />
    <ShellAccountMenu side="right" />
  </nav>
</template>
