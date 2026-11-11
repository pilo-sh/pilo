<script setup lang="ts">
import { computed, onMounted, ref, useId } from 'vue'
import { useBlockContext, useLabels } from '@/components/trame/host/index.ts'
import { Ellipsis, Menu, PanelLeftClose, PanelLeftOpen, Plus, Search, Search as SearchMark } from '@lucide/vue'
import { Button } from '@/components/trame/ui/button'
import type { LinkValue, MoodName } from '@/components/trame/core/define.ts'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/trame/ui/sheet'
import type { Component } from 'vue'
import {
  Bell,
  BookOpen,
  Boxes,
  Building,
  Calendar,
  Camera,
  ChartColumn,
  CircleCheck,
  ClipboardList,
  Clock,
  CreditCard,
  Dumbbell,
  FileText,
  Folder,
  HardHat,
  Heart,
  House,
  Inbox,
  LayoutDashboard,
  ListChecks,
  Mail,
  MapPin,
  MessageSquare,
  Package,
  Receipt,
  Settings,
  ShoppingBag,
  Star,
  Store,
  Tag,
  Truck,
  User,
  Users,
  Wrench,
} from '@lucide/vue'
import { Circle } from '@lucide/vue'
import { useCurrent } from '@/components/trame/host/index.ts'
import { reactive, type PropType } from 'vue'
import { createReusableTemplate } from '@/components/trame/ui/lib/reuse'
import { useAction, useCan } from '@/components/trame/host/index.ts'
import { LogOut } from '@lucide/vue'

export interface AppShellSidebarProps {
  name: string
  logo?: string
  nav: {
    items: {
      label: string
      action?: string
      record?: Record<string, unknown>
      url?: string
      icon?: string
      badge?: string | number
      current?: boolean
      state?: 'current' | 'done' | 'todo'
    }[]
    group?: string
    icon?: string
  }[]
  me?: { name: string; role?: string; avatar?: string; action?: string }
  search?: { label: string; action: string }
  upgrade?: {
    title: string
    text: string
    action: { label: string; action?: string; record?: Record<string, unknown>; url?: string }
  }
  create?: { label: string; action?: string; record?: Record<string, unknown>; url?: string }
  options?: {
    collapsed?: boolean
    phoneBar?: boolean
    signedIn?: boolean
    signIn?: { label: string; action?: string; record?: Record<string, unknown>; url?: string }
    signOut?: { label: string; action?: string; record?: Record<string, unknown>; url?: string }
    mood?: MoodName
  }
}
export type Target = { action?: string; record?: Record<string, unknown>; url?: string }
export type SignOutView = {
  index: number
  link: LinkValue
  signIn?: LinkValue
  look: 'icon' | 'icon-label' | 'label'
  buttonClass?: string | (string | string[])[]
  as?: 'li' | 'div'
  asClass?: string
}

const LABELS = {
  'app.nav': ['Navigation', 'Navigation'],
  'app.expand': ['Déplier le menu', 'Expand the menu'],
  'app.collapse': ['Réduire le menu', 'Collapse the menu'],
  'app.more': ['Plus', 'More'],
  'app.moreTitle': ['Plus', 'More'],
  'app.moreText': ['Les autres pages et votre compte', 'The other pages and your account'],
} as const
const FOLDED = 'trame:app-shell:collapsed'
const ICON_BTN = 'relative inline-flex size-10 items-center justify-center rounded-control transition-colors hover:bg-muted focus-ring'
const ICON_PROPS = ['nav[].icon', 'nav[].items[].icon']
const ICONS: Record<string, Component> = {
  home: House,
  house: House,
  dashboard: LayoutDashboard,
  'layout-dashboard': LayoutDashboard,
  'shopping-bag': ShoppingBag,
  orders: ShoppingBag,
  package: Package,
  products: Package,
  users: Users,
  customers: Users,
  settings: Settings,
  'chart-column': ChartColumn,
  chart: ChartColumn,
  stats: ChartColumn,
  inbox: Inbox,
  'file-text': FileText,
  file: FileText,
  'credit-card': CreditCard,
  billing: CreditCard,
  tag: Tag,
  truck: Truck,
  shipping: Truck,
  heart: Heart,
  bell: Bell,
  calendar: Calendar,
  folder: Folder,
  star: Star,
  mail: Mail,
  'list-checks': ListChecks,
  store: Store,
  boxes: Boxes,
  receipt: Receipt,
  search: Search,
  sites: HardHat,
  'hard-hat': HardHat,
  building: Building,
  tasks: ListChecks,
  people: Users,
  person: User,
  user: User,
  report: FileText,
  clipboard: ClipboardList,
  'clipboard-list': ClipboardList,
  clock: Clock,
  message: MessageSquare,
  'message-square': MessageSquare,
  tools: Wrench,
  wrench: Wrench,
  camera: Camera,
  pin: MapPin,
  'map-pin': MapPin,
  card: CreditCard,
  book: BookOpen,
  'book-open': BookOpen,
  gym: Dumbbell,
  dumbbell: Dumbbell,
  check: CircleCheck,
  'circle-check': CircleCheck,
}

const iconFor = (name?: string) => (name && ICONS[name]) || Circle
const makeHref = (ctx: ReturnType<typeof useBlockContext>) => (t: Target) => t.url ?? (t.action ? ctx.href(t.action, t.record) : null)
const phonePad = (o?: { phoneBar?: boolean; signedIn?: boolean }) =>
  o?.phoneBar && o.signedIn !== false ? 'pb-[calc(4rem+env(safe-area-inset-bottom))] lg:pb-0' : ''
const isCurrent = (i: { current?: boolean; state?: string }) => !!i.current || i.state === 'current'
const useShellCurrent = () => {
  const { is } = useCurrent()
  type Item = Target & { current?: boolean; state?: string }
  const cur = (i: Item): boolean | undefined => (i.current === true || i.state === 'current' ? true : is(i))
  const curAttrs = (i: Item): { 'aria-current'?: 'page' } => {
    const c = cur(i)
    return c === undefined ? {} : { 'aria-current': c ? 'page' : undefined }
  }
  return { cur, curAttrs }
}
const initial = (s: string) => s.trim().slice(0, 1).toUpperCase()
const closeOnLink = (e: Event) => {
  if ((e.target as HTMLElement).closest('a')) (e.currentTarget as HTMLDetailsElement).open = false
}
const rowClass = (current?: boolean) => [
  'focus-ring flex min-h-10 min-w-0 items-center gap-3 rounded-control px-3 text-sm transition-colors',
  current ? 'bg-muted font-medium text-foreground' : 'text-foreground-secondary hover:bg-muted hover:text-foreground',
]
const itemClass = (i: { current?: boolean; state?: string }) => rowClass(isCurrent(i))
const keptFolded = (): boolean | null => {
  try {
    const v = window.localStorage.getItem(FOLDED)
    return v === '1' ? true : v === '0' ? false : null
  } catch {
    return null
  }
}
const keepFolded = (folded: boolean) => {
  try {
    window.localStorage.setItem(FOLDED, folded ? '1' : '0')
  } catch {
    /* not kept */
  }
}
const useSignOutCan = () => useCan()
const useSignOut = (options: () => { signOut?: LinkValue; signIn?: LinkValue } | undefined, count: number) => {
  const ctx = useBlockContext()
  return Array.from({ length: count }, () =>
    reactive(
      useAction(
        () => options()?.signOut?.action,
        () => options()?.signOut?.record ?? {},
        () => {
          const signIn = options()?.signIn
          if (signIn?.action && ctx.go) void ctx.go(signIn.action, signIn.record)
        },
      ),
    ),
  )
}
const props = defineProps<AppShellSidebarProps>()
const ctx = useBlockContext()
const t = useLabels(LABELS)
const uid = useId()
const { cur, curAttrs } = useShellCurrent()
const { cur: phoneBarCur, curAttrs: phoneBarCurAttrs } = useShellCurrent()
const can = useSignOutCan()
const leave = useSignOut(() => props.options, 4)

const hrefOf = makeHref(ctx)

const signedIn = computed(() => props.options?.signedIn !== false)
const home = computed(() => ctx.href('home'))
const collapsed = ref(!!props.options?.collapsed)
onMounted(() => {
  const kept = true ? keptFolded() : null
  if (kept !== null) collapsed.value = kept
})
function toggle() {
  collapsed.value = !collapsed.value
  keepFolded(collapsed.value)
}
const phoneBarHrefOf = makeHref(ctx)

const all = computed(() => props.nav.flatMap((g) => g.items))
const bar = computed(() => all.value.slice(0, 4))
const rest = computed(() => all.value.slice(4))
const more = computed(() => rest.value.length > 0 || !!props.me || !!props.search || !!props.options?.signOut)
const open = ref(false)
const close = (e: Event) => {
  if ((e.target as HTMLElement).closest('a')) open.value = false
}

const [DefineSignOut, SignOut] = createReusableTemplate<SignOutView>({
  props: {
    index: Number,
    link: Object as PropType<LinkValue>,
    signIn: Object as PropType<LinkValue>,
    look: String as PropType<SignOutView['look']>,
    buttonClass: [String, Array] as PropType<SignOutView['buttonClass']>,
    as: String as PropType<SignOutView['as']>,
    asClass: String,
  },
})
</script>

<template>
  <section :class="options?.mood && `mood-${options?.mood}`" class="min-h-[calc(100svh-var(--app-shell-top,0px))] text-foreground">
    <DefineSignOut v-slot="{ index, link, signIn, look, buttonClass, as, asClass }">
      <component :is="as ?? 'div'" v-if="!!link.url || (!!link.action && can(link.action))" :class="as ? asClass : 'contents'">
        <component :is="ctx.Link" v-if="link.url" :to="link.url" :class="buttonClass" :aria-label="look === 'icon' ? link.label : undefined">
          <LogOut v-if="look !== 'label'" class="size-4 shrink-0" aria-hidden="true" /><template v-if="look !== 'icon'">{{ link.label }}</template>
        </component>
        <form
          v-else
          method="post"
          :action="(link.action ? ctx.href(link.action, link.record) : undefined) ?? undefined"
          class="contents"
          @submit="leave[index]!.onSubmit"
        >
          <button
            type="submit"
            :class="buttonClass"
            :aria-label="look === 'icon' ? link.label : undefined"
            :disabled="leave[index]!.pending"
            :aria-busy="leave[index]!.pending || undefined"
          >
            <LogOut v-if="look !== 'label'" class="size-4 shrink-0" aria-hidden="true" /><template v-if="look !== 'icon'">{{ link.label }}</template>
          </button>
          <span v-if="leave[index]!.error" role="alert" :class="look === 'icon' ? 'sr-only' : 'block px-3 py-1 text-xs break-words text-destructive'">{{
            leave[index]!.error
          }}</span>
        </form>
      </component>
    </DefineSignOut>
    <div class="min-h-[calc(100svh-var(--app-shell-top,0px))] bg-background">
      <a
        :href="`#${`${uid}-main`}`"
        class="focus-ring sr-only rounded-control bg-background px-3 py-2 text-sm focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50"
        >{{ ctx.label('nav.skip') }}</a
      >
      <header class="sticky top-[var(--app-shell-top,0px)] z-30 border-b border-border-soft bg-background lg:hidden">
        <div class="flex h-14 items-center gap-3 px-4">
          <component :is="home ? ctx.Link : 'span'" :to="home ?? undefined" class="focus-ring min-w-0 flex-1 rounded-control">
            <img v-if="logo" :src="ctx.asset(logo)" :alt="name" class="h-6 w-auto max-w-40 object-contain" />
            <span v-else class="text-display-sm block truncate" :title="name">{{ name }}</span>
          </component>
          <Button v-if="signedIn && create && hrefOf(create)" as-child size="sm" class="shrink-0">
            <component :is="ctx.Link" :to="hrefOf(create)" :title="create.label"
              ><Plus aria-hidden="true" /><span class="max-[22rem]:sr-only">{{ create.label }}</span></component
            >
          </Button>
          <component
            :is="ctx.Link"
            v-if="!signedIn && options?.signIn && hrefOf(options.signIn)"
            :to="hrefOf(options.signIn)"
            class="focus-ring rounded-control text-sm font-medium underline underline-offset-4"
            >{{ options.signIn.label }}</component
          >
          <details v-else-if="signedIn && !options?.phoneBar" class="shrink-0" @click="closeOnLink">
            <summary :class="ICON_BTN" class="[&::-webkit-details-marker]:hidden list-none cursor-pointer" :aria-label="ctx.label('nav.menu')">
              <Menu class="size-5" aria-hidden="true" />
            </summary>
            <div
              class="absolute inset-x-0 top-full max-h-[calc(100svh-3.5rem-var(--app-shell-top,0px))] overflow-y-auto border-b border-border-soft bg-background px-4 py-4 shadow-dropdown"
            >
              <component
                :is="ctx.Link"
                v-if="search"
                :to="ctx.href(search.action)"
                class="focus-ring mb-3 flex min-h-11 items-center gap-2 rounded-control border border-border bg-muted px-3 text-sm text-muted-foreground"
                ><SearchMark class="size-4 shrink-0" aria-hidden="true" />{{ search.label }}</component
              >
              <nav :aria-label="t('app.nav')">
                <div v-for="(g, gi) in nav" :key="gi" class="mb-3">
                  <p v-if="g.group" class="text-eyebrow px-3 pb-1 text-muted-foreground">{{ g.group }}</p>
                  <ul class="grid gap-0.5">
                    <li v-for="it in g.items" :key="it.label">
                      <component :is="hrefOf(it) ? ctx.Link : 'span'" :to="hrefOf(it) ?? undefined" v-bind="curAttrs(it)" :class="rowClass(cur(it))">
                        <component :is="iconFor(it.icon)" v-if="it.icon" class="size-4 shrink-0" aria-hidden="true" />
                        <span class="min-w-0 flex-1 break-words">{{ it.label }}</span>
                        <span v-if="it.badge != null" class="shrink-0 rounded-pill bg-muted px-2 text-xs text-muted-foreground">{{ it.badge }}</span>
                      </component>
                    </li>
                  </ul>
                </div>
              </nav>
              <div v-if="me" class="mt-2 flex items-center gap-3 border-t border-border-soft pt-4">
                <span class="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-pill bg-brand-soft text-sm font-medium text-brand-text">
                  <img v-if="me.avatar" :src="ctx.asset(me.avatar)" alt="" class="size-full object-cover" /><span v-else aria-hidden="true">{{
                    initial(me.name)
                  }}</span>
                </span>
                <span class="min-w-0 flex-1 text-sm"
                  ><span class="block truncate font-medium" :title="me.name">{{ me.name }}</span
                  ><span v-if="me.role" class="block truncate text-muted-foreground" :title="me.role">{{ me.role }}</span></span
                >
                <SignOut :index="0" v-if="options?.signOut" :link="options.signOut" :sign-in="options.signIn" look="icon" :button-class="ICON_BTN" />
              </div>
            </div>
          </details>
        </div>
      </header>
      <div class="lg:flex">
        <aside
          class="hidden shrink-0 lg:sticky lg:top-[var(--app-shell-top,0px)] lg:flex lg:h-[calc(100svh-var(--app-shell-top,0px))] lg:flex-col"
          :class="['border-r border-border-soft bg-background', collapsed ? 'lg:w-[4.5rem]' : 'lg:w-64']"
        >
          <div class="flex min-h-0 flex-1 flex-col">
            <div class="flex items-center gap-2 p-4" :class="collapsed && 'lg:flex-col lg:px-2'">
              <component
                :is="home ? ctx.Link : 'span'"
                :to="home ?? undefined"
                class="focus-ring min-w-0 flex-1 rounded-control"
                :class="collapsed && 'lg:flex-none'"
              >
                <img v-if="logo" :src="ctx.asset(logo)" :alt="name" class="h-7 w-auto max-w-40 object-contain" :class="collapsed && 'lg:hidden'" />
                <span v-else class="text-display-sm block truncate" :class="collapsed && 'lg:hidden'" :title="name">{{ name }}</span>
                <span v-if="collapsed" class="hidden size-9 items-center justify-center rounded-control bg-brand-soft text-sm font-medium text-brand-text lg:flex"
                  ><span aria-hidden="true">{{ initial(name) }}</span><span class="sr-only">{{ name }}</span></span
                >
              </component>
              <button
                v-if="signedIn && true"
                type="button"
                :class="ICON_BTN"
                class="shrink-0"
                :aria-expanded="!collapsed"
                :aria-label="collapsed ? t('app.expand') : t('app.collapse')"
                @click="toggle"
              >
                <component :is="collapsed ? PanelLeftOpen : PanelLeftClose" class="size-5" aria-hidden="true" />
              </button>
            </div>

            <template v-if="signedIn">
              <div v-if="create && hrefOf(create)" class="shrink-0 px-3 pb-3">
                <Button as-child class="w-full" :class="collapsed && 'lg:px-0'">
                  <component :is="ctx.Link" :to="hrefOf(create)" :title="create.label"
                    ><Plus aria-hidden="true" /><span :class="collapsed ? 'lg:sr-only' : ''">{{ create.label }}</span></component
                  >
                </Button>
              </div>
              <div class="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
                <component
                  :is="ctx.Link"
                  v-if="search"
                  :to="ctx.href(search.action)"
                  class="focus-ring mb-3 flex min-h-10 items-center gap-2 rounded-control border border-border bg-muted px-3 text-sm text-muted-foreground"
                  :title="search.label"
                  ><SearchMark class="size-4 shrink-0" aria-hidden="true" /><span :class="collapsed ? 'lg:sr-only' : ''" class="truncate">{{
                    search.label
                  }}</span></component
                >

                <nav :aria-label="t('app.nav')">
                  <div v-for="(g, gi) in nav" :key="gi" class="mb-3">
                    <p v-if="g.group" class="text-eyebrow px-3 pb-1 text-muted-foreground" :class="collapsed ? 'lg:sr-only' : ''">{{ g.group }}</p>
                    <ul class="grid gap-0.5">
                      <li v-for="it in g.items" :key="it.label">
                        <component
                          :is="hrefOf(it) ? ctx.Link : 'span'"
                          :to="hrefOf(it) ?? undefined"
                          v-bind="curAttrs(it)"
                          :title="it.label"
                          :class="rowClass(cur(it))"
                        >
                          <component :is="iconFor(it.icon)" class="size-4 shrink-0" aria-hidden="true" />
                          <span class="min-w-0 flex-1 truncate" :class="collapsed ? 'lg:sr-only' : ''">{{ it.label }}</span>
                          <span
                            v-if="it.badge != null"
                            class="shrink-0 rounded-pill bg-muted px-2 text-xs text-muted-foreground"
                            :class="collapsed ? 'lg:sr-only' : ''"
                            >{{ it.badge }}</span
                          >
                        </component>
                      </li>
                    </ul>
                  </div>
                </nav>
              </div>

              <div v-if="upgrade && !collapsed" class="mx-3 mb-3 rounded-card border border-border bg-brand-soft p-4 text-sm">
                <p class="font-medium break-words">{{ upgrade.title }}</p>
                <p class="mt-1 text-muted-foreground">{{ upgrade.text }}</p>
                <Button v-if="hrefOf(upgrade.action)" as-child size="sm" class="mt-3"
                  ><component :is="ctx.Link" :to="hrefOf(upgrade.action)">{{ upgrade.action.label }}</component></Button
                >
              </div>
              <div v-if="me" class="flex items-center gap-3 border-t border-border-soft p-3" :class="collapsed && 'lg:justify-center'">
                <span class="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-pill bg-brand-soft text-sm font-medium text-brand-text">
                  <img v-if="me.avatar" :src="ctx.asset(me.avatar)" alt="" class="size-full object-cover" /><span v-else aria-hidden="true">{{
                    initial(me.name)
                  }}</span>
                </span>
                <span class="min-w-0 flex-1 text-sm" :class="collapsed ? 'lg:sr-only' : ''"
                  ><component
                    :is="me.action ? ctx.Link : 'span'"
                    :to="me.action ? ctx.href(me.action) : undefined"
                    class="focus-ring block truncate rounded-control font-medium"
                    :title="me.name"
                    >{{ me.name }}</component
                  ><span v-if="me.role" class="block truncate text-muted-foreground" :title="me.role">{{ me.role }}</span></span
                >
                <SignOut
                  :index="1"
                  v-if="options?.signOut && !collapsed"
                  :link="options.signOut"
                  :sign-in="options.signIn"
                  look="icon"
                  :button-class="[ICON_BTN, 'shrink-0']"
                />
              </div>
            </template>
            <p v-else-if="options?.signIn && hrefOf(options.signIn)" class="p-4">
              <Button as-child class="w-full"
                ><component :is="ctx.Link" :to="hrefOf(options.signIn)">{{ options.signIn.label }}</component></Button
              >
            </p>
          </div>
        </aside>
        <main :id="`${uid}-main`" tabindex="-1" class="min-w-0 flex-1" :class="phonePad(options)">
          <div><slot /></div>
        </main>
      </div>
      <template v-if="options?.phoneBar">
        <nav
          v-if="signedIn && all.length"
          :aria-label="t('app.nav')"
          class="fixed inset-x-0 bottom-0 z-40 border-t border-border-soft bg-background pb-[env(safe-area-inset-bottom)] lg:hidden"
        >
          <ul class="m-0 grid list-none p-0" :style="{ gridTemplateColumns: `repeat(${bar.length + (more ? 1 : 0)}, minmax(0, 1fr))` }">
            <li v-for="it in bar" :key="it.label" class="min-w-0">
              <component
                :is="phoneBarHrefOf(it) ? ctx.Link : 'span'"
                :to="phoneBarHrefOf(it) ?? undefined"
                v-bind="phoneBarCurAttrs(it)"
                class="focus-ring relative flex h-16 flex-col items-center justify-center gap-0.5 px-1 text-[0.6875rem] leading-tight"
                :class="phoneBarCur(it) ? 'font-semibold text-foreground' : 'text-muted-foreground hover:text-foreground'"
              >
                <span class="inline-flex h-7 w-12 items-center justify-center rounded-pill" :class="phoneBarCur(it) && 'bg-brand-soft text-brand-text'">
                  <component :is="iconFor(it.icon)" class="size-5" aria-hidden="true" />
                </span>
                <span class="max-w-full truncate">{{ it.label }}</span>
                <span
                  v-if="it.badge != null"
                  class="absolute left-1/2 top-1.5 ms-2 min-w-4 rounded-pill bg-foreground px-1 text-center text-[0.625rem] leading-4 text-background"
                  >{{ it.badge }}</span
                >
              </component>
            </li>
            <li v-if="more" class="min-w-0">
              <button
                type="button"
                class="focus-ring flex h-16 w-full flex-col items-center justify-center gap-0.5 px-1 text-[0.6875rem] leading-tight text-muted-foreground hover:text-foreground"
                aria-haspopup="dialog"
                :aria-expanded="open"
                @click="open = true"
              >
                <span class="inline-flex h-7 w-12 items-center justify-center"><Ellipsis class="size-5" aria-hidden="true" /></span>
                <span>{{ t('app.more') }}</span>
              </button>
            </li>
          </ul>
          <Sheet v-if="more" v-model:open="open">
            <SheetContent side="bottom" class="max-h-[85svh] overflow-y-auto rounded-t-panel px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-5">
              <SheetTitle class="text-base">{{ t('app.moreTitle') }}</SheetTitle>
              <SheetDescription class="sr-only">{{ t('app.moreText') }}</SheetDescription>
              <div class="flex flex-col gap-4" @click="close">
                <component
                  :is="ctx.Link"
                  v-if="search"
                  :to="ctx.href(search.action)"
                  class="focus-ring flex min-h-11 items-center gap-2 rounded-control border border-border bg-muted px-3 text-sm text-muted-foreground"
                  ><SearchMark class="size-4 shrink-0" aria-hidden="true" />{{ search.label }}</component
                >
                <ul v-if="rest.length" class="m-0 grid list-none gap-0.5 p-0">
                  <li v-for="it in rest" :key="it.label">
                    <component
                      :is="phoneBarHrefOf(it) ? ctx.Link : 'span'"
                      :to="phoneBarHrefOf(it) ?? undefined"
                      v-bind="phoneBarCurAttrs(it)"
                      :class="rowClass(phoneBarCur(it))"
                      class="min-h-12 text-base"
                    >
                      <component :is="iconFor(it.icon)" class="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                      <span class="min-w-0 flex-1 break-words">{{ it.label }}</span>
                      <span v-if="it.badge != null" class="shrink-0 rounded-pill bg-muted px-2 text-xs text-muted-foreground">{{ it.badge }}</span>
                    </component>
                  </li>
                </ul>
                <div v-if="me" class="flex items-center gap-3 rounded-card border border-border-soft p-3">
                  <span
                    class="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-pill bg-brand-soft text-sm font-medium text-brand-text"
                  >
                    <img v-if="me.avatar" :src="ctx.asset(me.avatar)" alt="" class="size-full object-cover" /><span v-else aria-hidden="true">{{
                      initial(me.name)
                    }}</span>
                  </span>
                  <span class="min-w-0 flex-1 text-sm leading-tight">
                    <component
                      :is="me.action ? ctx.Link : 'span'"
                      :to="me.action ? ctx.href(me.action) : undefined"
                      class="focus-ring block truncate rounded-control font-medium"
                      >{{ me.name }}</component
                    >
                    <span v-if="me.role" class="block truncate text-muted-foreground">{{ me.role }}</span>
                  </span>
                  <SignOut
                    :index="2"
                    v-if="options?.signOut"
                    :link="options.signOut"
                    :sign-in="options.signIn"
                    look="icon"
                    :button-class="[ICON_BTN, 'shrink-0']"
                  />
                </div>
                <SignOut
                  :index="3"
                  v-else-if="options?.signOut"
                  :link="options.signOut"
                  :sign-in="options.signIn"
                  look="icon-label"
                  :button-class="itemClass({})"
                />
              </div>
            </SheetContent>
          </Sheet>
        </nav>
      </template>
    </div>
  </section>
</template>
