<script setup lang="ts">
import { Box } from '@lucide/vue';

// The frame of the console's public pages (sign-in, first run): the console's mark above a
// 400 px card holding the page's title, its lead and its form.
defineProps<{ title: string; lead: string }>();
const { t } = useI18n();
</script>

<template>
  <main class="flex min-h-dvh flex-col items-center justify-center gap-5 bg-canvas px-4 py-10">
    <div class="flex items-center gap-2">
      <span
        class="flex size-6 items-center justify-center rounded-control bg-primary text-primary-foreground"
      >
        <Box class="size-3.5" :stroke-width="1.8" aria-hidden="true" />
      </span>
      <span class="text-[13px] leading-normal font-semibold">{{ t('shell.name') }}</span>
    </div>
    <section
      class="flex w-full max-w-100 flex-col gap-4.5 rounded-card border border-border bg-card p-7"
      aria-labelledby="auth-title"
    >
      <div class="flex flex-col gap-1.5 break-words">
        <h1 id="auth-title" class="text-base leading-[1.4] font-semibold tracking-[-0.01em]">
          {{ title }}
        </h1>
        <p class="text-[13px] leading-normal text-muted-foreground">{{ lead }}</p>
      </div>
      <slot />
    </section>
  </main>
</template>
