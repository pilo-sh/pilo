<script setup lang="ts">
import { useLocalStorage, useMediaQuery } from '@vueuse/core';
import {
  DialogContent,
  DialogDescription,
  DialogPortal,
  DialogRoot,
  DialogTitle,
  TooltipProvider,
} from 'reka-ui';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '~/components/trame/ui/sheet';
import { DESKTOP_MEDIA_QUERY, NAV_COLLAPSED_STORAGE_KEY } from '~/console.constants';
import type { NavSection } from '~/console.types';

// The signed-in console's shell: the rail, the current section's submenu, and the page in an inset
// panel under its top bar. The submenu collapses (remembered per admin in this browser); collapsed,
// a rail section opens it as a popover. Below 1024 px, rail and submenu move into a sheet.
const { t } = useI18n();
const route = useRoute();
const { session } = useAdminSession();
const { sections, current } = useConsoleNav();
// The menu's counts come from the lists: the admins' is loaded once for every page.
const { admins, refresh: refreshAdmins } = useAdmins();
onMounted(() => {
  if (!admins.value) {
    void refreshAdmins();
  }
});
const desktop = useMediaQuery(DESKTOP_MEDIA_QUERY);

const collapsed = useLocalStorage(
  () => `${NAV_COLLAPSED_STORAGE_KEY}:${session.value?.admin.id ?? ''}`,
  false,
);
const hasMenu = computed(() => (current.value?.groups.length ?? 0) > 0);
const column = computed(() => (hasMenu.value && !collapsed.value ? current.value : undefined));

// The submenu as a popover beside the rail, while collapsed.
const popover = ref<NavSection>();
let popoverTrigger: HTMLElement | undefined;
function openPopover(section: NavSection, trigger: HTMLElement) {
  popoverTrigger = trigger;
  popover.value = popover.value?.id === section.id ? undefined : section;
}
function returnFocus(event: Event) {
  event.preventDefault();
  popoverTrigger?.focus();
}

// The menu sheet on a narrow screen: it opens on the current section; a rail section with a
// submenu shows that submenu in the sheet.
const sheetOpen = ref(false);
const sheetSection = ref<NavSection>();
function openSheet() {
  sheetSection.value = current.value;
  sheetOpen.value = true;
}

watch(
  () => route.path,
  () => {
    popover.value = undefined;
    sheetOpen.value = false;
  },
);
watch(desktop, () => {
  popover.value = undefined;
  sheetOpen.value = false;
});
</script>

<template>
  <TooltipProvider :delay-duration="300">
    <div class="flex h-dvh bg-canvas text-foreground">
      <template v-if="desktop">
        <ShellRail
          :sections="sections"
          :current-id="current?.id"
          :menu-on-click="collapsed"
          @open="openPopover"
        />
        <ShellNav v-if="column" :section="column" dismiss="collapse" @dismiss="collapsed = true" />
      </template>

      <div class="flex min-w-0 flex-1 lg:py-2 lg:pr-2">
        <div
          class="flex min-w-0 flex-1 flex-col overflow-hidden bg-background lg:rounded-panel lg:border lg:border-border"
        >
          <ShellTopBar
            :root="desktop ? t('shell.name') : current?.label"
            :expandable="collapsed && hasMenu"
            :mobile="!desktop"
            @expand="collapsed = false"
            @open-menu="openSheet"
          />
          <main class="flex-1 overflow-y-auto">
            <div
              class="mx-auto flex w-full max-w-270 flex-col gap-5.5 px-4 pt-5 pb-16 lg:px-6 lg:pt-7"
            >
              <slot />
            </div>
          </main>
        </div>
      </div>
    </div>

    <DialogRoot
      :open="popover !== undefined"
      :modal="false"
      @update:open="(open: boolean) => !open && (popover = undefined)"
    >
      <DialogPortal>
        <DialogContent
          v-if="popover"
          class="fixed top-2 bottom-2 left-15.5 z-40 overflow-hidden rounded-panel border border-border shadow-[8px_0_24px_-8px_rgb(0_0_0/0.12)] outline-none"
          @close-auto-focus="returnFocus"
        >
          <DialogTitle class="sr-only">{{ popover.label }}</DialogTitle>
          <DialogDescription class="sr-only">{{ t('shell.sectionMenu') }}</DialogDescription>
          <ShellNav :section="popover" dismiss="close" @dismiss="popover = undefined" />
        </DialogContent>
      </DialogPortal>
    </DialogRoot>

    <Sheet v-model:open="sheetOpen">
      <SheetContent
        side="left"
        :show-close-button="false"
        class="max-w-[85vw] flex-row gap-0 border-border bg-canvas p-0 sm:max-w-78"
        :class="sheetSection && sheetSection.groups.length > 0 ? 'w-78' : 'w-auto'"
      >
        <SheetTitle class="sr-only">{{ t('shell.menu') }}</SheetTitle>
        <SheetDescription class="sr-only">{{ t('shell.sectionMenu') }}</SheetDescription>
        <ShellRail
          :sections="sections"
          :current-id="sheetSection?.id ?? current?.id"
          menu-on-click
          @open="(section) => (sheetSection = section)"
        />
        <ShellNav
          v-if="sheetSection && sheetSection.groups.length > 0"
          :section="sheetSection"
          dismiss="close"
          class="min-w-0 flex-1"
          @dismiss="sheetOpen = false"
        />
      </SheetContent>
    </Sheet>
  </TooltipProvider>
</template>
