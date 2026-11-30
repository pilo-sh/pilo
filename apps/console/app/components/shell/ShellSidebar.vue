<script setup lang="ts">
import { ArrowLeft } from '@lucide/vue';
import type { NavAlert } from '~/console.types';

// The console's navigation (240 px; the drawer's width on a narrow screen): the main menu, where
// only the section of the current page is open, or on a settings page the settings menu in its
// place. The signed-in admin's row closes it.
defineProps<{ drawer?: boolean }>();
const { t } = useI18n();
const { entries, settingsGroups, current, matches } = useConsoleNav();
const inSettings = computed(() => current.value?.settings === true);
const home = computed(() => entries.value[0]?.to);
const open = (id: string) => current.value?.id === id;

const alertTone = (alert: NavAlert) => (alert.tone === 'failing' ? 'bg-destructive' : 'bg-warning');
</script>

<template>
  <div
    class="flex h-full shrink-0 flex-col gap-3.5 overflow-y-auto bg-canvas p-3"
    :class="drawer ? 'w-full' : 'w-60'"
  >
    <nav v-if="inSettings" class="flex flex-col" :aria-label="t('nav.entries.settings')">
      <NuxtLink
        v-if="home"
        :to="home"
        class="flex h-7.5 items-center gap-2.5 rounded-card pr-2 pl-2.5 text-[13px] leading-[19.5px] outline-none focus-ring text-foreground hover:bg-accent"
        :aria-label="t('shell.leaveSettings')"
      >
        <ArrowLeft class="size-3.75 shrink-0" :stroke-width="1.8" aria-hidden="true" />
        <span class="truncate">{{ t('nav.entries.settings') }}</span>
      </NuxtLink>
      <div v-for="group in settingsGroups" :key="group.id" class="flex flex-col gap-0.5 pt-3">
        <p class="pb-1 pl-2.5 text-xs leading-[1.45] text-muted-foreground">{{ group.label }}</p>
        <NuxtLink
          v-for="page in group.items"
          :key="page.id"
          :to="page.to"
          :aria-current="matches(page.to) ? 'page' : undefined"
          class="flex h-7.5 items-center gap-2.5 rounded-card pr-2 pl-2.5 text-[13px] leading-[19.5px] outline-none focus-ring"
          :class="
            matches(page.to)
              ? 'bg-muted text-foreground'
              : 'text-foreground-secondary hover:bg-accent hover:text-foreground'
          "
        >
          <component
            :is="page.icon"
            v-if="page.icon"
            class="size-3.75 shrink-0"
            :stroke-width="1.8"
            aria-hidden="true"
          />
          <span class="min-w-0 flex-1 truncate">{{ page.label }}</span>
          <span
            v-if="page.attention"
            class="size-1.75 shrink-0 rounded-full"
            :class="alertTone(page.attention)"
          >
            <span class="sr-only">{{ page.attention.label }}</span>
          </span>
        </NuxtLink>
      </div>
    </nav>

    <nav v-else class="flex flex-col gap-0.5" :aria-label="t('shell.menu')">
      <template v-for="entry in entries" :key="entry.id">
        <NuxtLink
          :to="entry.to"
          :aria-current="!entry.section && open(entry.id) ? 'page' : undefined"
          class="flex h-7.5 items-center gap-2.5 rounded-card pr-2 pl-2.5 text-[13px] leading-[19.5px] outline-none focus-ring"
          :class="
            open(entry.id)
              ? entry.section
                ? 'text-foreground hover:bg-accent'
                : 'bg-muted text-foreground'
              : 'text-foreground-secondary hover:bg-accent hover:text-foreground'
          "
        >
          <component
            :is="entry.icon"
            class="size-3.75 shrink-0"
            :stroke-width="1.8"
            aria-hidden="true"
          />
          <span class="min-w-0 flex-1 truncate">{{ entry.label }}</span>
          <span
            v-if="entry.attention && !(entry.section && open(entry.id))"
            class="size-1.75 shrink-0 rounded-full"
            :class="alertTone(entry.attention)"
          >
            <span class="sr-only">{{ entry.attention.label }}</span>
          </span>
        </NuxtLink>
        <div v-if="entry.section && open(entry.id)" class="pt-0.5 pb-1 pl-4.25">
          <div class="flex flex-col border-l border-border pl-2.5">
            <NuxtLink
              v-for="page in entry.pages"
              :key="page.id"
              :to="page.to"
              :aria-current="matches(page.to) ? 'page' : undefined"
              class="relative flex h-7 items-center gap-2.5 rounded-card px-2 text-[13px] leading-[19.5px] outline-none focus-ring"
              :class="
                matches(page.to)
                  ? 'text-foreground'
                  : 'text-foreground-secondary hover:bg-accent hover:text-foreground'
              "
            >
              <span
                v-if="matches(page.to)"
                class="absolute top-1.5 -left-2.5 h-4 w-px bg-foreground"
                aria-hidden="true"
              />
              <span class="min-w-0 flex-1 truncate">{{ page.label }}</span>
              <span
                v-if="page.attention"
                class="size-1.75 shrink-0 rounded-full"
                :class="alertTone(page.attention)"
              >
                <span class="sr-only">{{ page.attention.label }}</span>
              </span>
            </NuxtLink>
          </div>
        </div>
      </template>
    </nav>

    <div class="flex-1" />
    <ShellAccountMenu />
  </div>
</template>
