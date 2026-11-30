<script setup lang="ts">
import { useMediaQuery } from '@vueuse/core';
import { TooltipProvider } from 'reka-ui';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '~/components/trame/ui/sheet';
import { DESKTOP_MEDIA_QUERY } from '~/console.constants';

// The signed-in console's shell: the sidebar, and the page in an inset panel under its top bar.
// Below 1024 px, the sidebar moves into a 280 px drawer opened from the top bar.
const { t } = useI18n();
const route = useRoute();
const desktop = useMediaQuery(DESKTOP_MEDIA_QUERY);
const drawerOpen = ref(false);

watch([() => route.path, desktop], () => {
  drawerOpen.value = false;
});
</script>

<template>
  <TooltipProvider :delay-duration="300">
    <div class="flex h-dvh bg-canvas text-foreground">
      <ShellSidebar v-if="desktop" />

      <div class="flex min-w-0 flex-1 lg:py-2 lg:pr-2">
        <div
          class="flex min-w-0 flex-1 flex-col overflow-hidden bg-background lg:rounded-panel lg:border lg:border-border"
        >
          <ShellTopBar :mobile="!desktop" @open-menu="drawerOpen = true" />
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

    <Sheet v-model:open="drawerOpen">
      <SheetContent
        side="left"
        :show-close-button="false"
        class="w-70 max-w-[85vw] gap-0 border-border bg-canvas p-0 sm:max-w-70"
      >
        <SheetTitle class="sr-only">{{ t('shell.menu') }}</SheetTitle>
        <SheetDescription class="sr-only">{{ t('shell.menuDescription') }}</SheetDescription>
        <ShellSidebar drawer />
      </SheetContent>
    </Sheet>
  </TooltipProvider>
</template>
