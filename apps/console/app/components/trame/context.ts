import { defineComponent, getCurrentInstance, h, inject, unref, type Component, type InjectionKey, type Ref } from 'vue'
import { currentOf } from './core/lib/current.ts'
import { moneyOf } from './core/lib/intl.ts'

export type { ActResult } from './core/contract.ts'
import type { ActResult } from './core/contract.ts'

export interface BlockHost {
  href(action: string, record?: Record<string, unknown>): string | null
  label(key: string, params?: Record<string, string | number>): string | undefined
  money(cents: number, currency?: string): string
  asset?(src: string): string
  Link?: Component
  navigate?(to: string): void
  language?: 'fr' | 'en'
  app?: { language?: string }
  act?: BlockContext['act']
  query?: BlockContext['query']
  go?: BlockContext['go']
  can?: BlockContext['can']
  cartCount?: Ref<number | null>
  cartDrawer?: Ref<boolean>
  cartOpen?: Ref<boolean>
  currentPath?: string | null | Ref<string | null | undefined>
}

export interface BlockContext {
  href(action: string, record?: Record<string, unknown>): string | null
  label(key: string, params?: Record<string, string | number>): string
  money(cents: number, currency?: string): string
  asset(src: string): string
  Link: Component
  navigate?(to: string): void
  language: 'fr' | 'en'

  act?(action: string, payload?: Record<string, unknown>): Promise<ActResult>
  query?(action: string, args?: Record<string, unknown>): Promise<any>
  go?(action: string, record?: Record<string, unknown>): Promise<void>
  can?(action: string): boolean
  cartCount?: Ref<number | null>
  cartDrawer?: Ref<boolean>
  cartOpen?: Ref<boolean>
  currentPath?: string | null | Ref<string | null | undefined>
}

export const BlockContextKey: InjectionKey<BlockHost> = Symbol('trame-block-context')

const LABELS: Record<string, [string, string]> = {
  'nav.menu': ['Menu', 'Menu'],
  'nav.close': ['Fermer', 'Close'],
  'nav.previous': ['Précédent', 'Previous'],
  'nav.next': ['Suivant', 'Next'],
  'nav.seeAll': ['Voir tout', 'See all'],
  'nav.more': ['Voir plus', 'See more'],
  'nav.less': ['Voir moins', 'See less'],
  'nav.back': ['Retour', 'Back'],
  'nav.search': ['Rechercher', 'Search'],
  'nav.skip': ['Aller au contenu', 'Skip to content'],
  'motion.pause': ['Mettre en pause', 'Pause'],
  'motion.play': ['Lire', 'Play'],
  'cart.add': ['Ajouter au panier', 'Add to cart'],
  'cart.remove': ['Retirer', 'Remove'],
  'cart.quantity': ['Quantité', 'Quantity'],
  'cart.subtotal': ['Sous-total', 'Subtotal'],
  'cart.shipping': ['Livraison', 'Shipping'],
  'cart.total': ['Total', 'Total'],
  'cart.empty': ['Votre panier est vide', 'Your cart is empty'],
  'price.from': ['À partir de', 'From'],
  'price.perMonth': ['/ mois', '/ month'],
  'price.perYear': ['/ an', '/ year'],
  'form.email': ['Adresse e-mail', 'Email address'],
  'form.password': ['Mot de passe', 'Password'],
  'form.submit': ['Envoyer', 'Submit'],
  'form.required': ['obligatoire', 'required'],
  'form.optional': ['facultatif', 'optional'],
  'list.empty': ['Rien pour le moment', 'Nothing yet'],
  'list.results': ['{count} résultats', '{count} results'],
  'list.others': ['autres', 'others'],
  'review.outOf': ['{rating} sur 5', '{rating} out of 5'],
  'copy.code': ['Copier le code', 'Copy code'],
  'copy.done': ['Copié', 'Copied'],
}

const fill = (text: string, params?: Record<string, string | number>) =>
  params ? text.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k] ?? `{${k}}`)) : text

const MockLink = defineComponent({
  name: 'MockLink',
  props: { to: { type: String, default: null } },
  setup(props, { slots, attrs }) {
    return () => h('a', { ...attrs, href: props.to ?? undefined }, slots.default?.())
  },
})

export function mockBlockContext(language: 'fr' | 'en' = 'fr', overrides: Partial<BlockContext> = {}): BlockContext {
  const i = language === 'fr' ? 0 : 1
  return {
    href: (action, record) => `#${action}${record && 'id' in record ? `/${String(record.id)}` : ''}`,
    label: (key, params) => fill(LABELS[key]?.[i] ?? key, params),
    money: (cents, currency = 'EUR') =>
      new Intl.NumberFormat(language === 'fr' ? 'fr-FR' : 'en-US', { style: 'currency', currency }).format(cents / 100),
    asset: (src) => src,
    Link: MockLink,
    language,
    ...overrides,
  }
}

const HostLink = defineComponent({
  name: 'HostLink',
  props: { to: { type: String, default: null } },
  setup(props, { slots, attrs }) {
    const components = getCurrentInstance()?.appContext.components ?? {}
    const router = (components.NuxtLink ?? components.RouterLink) as Component | undefined
    return () => {
      const to = props.to
      const outside = !to || /^([a-z][a-z0-9+.-]*:|\/\/|#)/i.test(to)
      return router && !outside ? h(router, { ...attrs, to }, slots) : h('a', { ...attrs, href: to ?? undefined }, slots.default?.())
    }
  },
})

const filled = new WeakMap<object, BlockContext>()

export function fromHost(host: BlockHost): BlockContext {
  const known = filled.get(host)
  if (known) return known
  const language: 'fr' | 'en' = host.language ?? (host.app?.language?.toLowerCase().startsWith('en') ? 'en' : 'fr')
  const i = language === 'fr' ? 0 : 1
  const ctx: BlockContext = {
    href: (action, record) => host.href(action, record),
    label: (key, params) => {
      const word = host.label(key, params)
      if (typeof word === 'string' && word !== '' && word !== key) return fill(word, params)
      return fill(LABELS[key]?.[i] ?? key, params)
    },
    money: (cents, currency) => moneyOf((c, cur) => host.money(c, cur), cents, currency),
    asset: host.asset ? (src) => host.asset!(src) : (src) => src,
    Link: host.Link ?? HostLink,
    navigate: host.navigate,
    language,
    act: host.act,
    query: host.query,
    go: host.go,
    can: host.can,
    cartCount: host.cartCount,
    cartDrawer: host.cartDrawer,
    cartOpen: host.cartOpen,
    currentPath: host.currentPath,
  }
  filled.set(host, ctx)
  return ctx
}

export function useBlockContext(): BlockContext {
  return fromHost(inject(BlockContextKey, null) ?? mockBlockContext())
}

export type LabelDefaults = Record<string, readonly [string, string]>

export function useLabels(defaults: LabelDefaults = {}) {
  const ctx = useBlockContext()
  const i = ctx.language === 'fr' ? 0 : 1
  return (key: string, params?: Record<string, string | number>): string => {
    const host = ctx.label(key, params)
    if (host !== key) return host
    const own = defaults[key]?.[i]
    return own ? fill(own, params) : key
  }
}

export function useNumberLocale(): string {
  return useBlockContext().language === 'fr' ? 'fr-FR' : 'en-US'
}

type Target = { action?: string; record?: Record<string, unknown>; url?: string }

export function useCurrent() {
  const ctx = useBlockContext()
  const hrefOf = (t: Target) => t.url ?? (t.action ? ctx.href(t.action, t.record) : null)
  const is = (link: Target & { current?: boolean }, href?: string | null): boolean | undefined =>
    currentOf(link.current, href === undefined ? hrefOf(link) : href, unref(ctx.currentPath))
  const attrs = (link: Target & { current?: boolean }, href?: string | null): { 'aria-current'?: 'page' } => {
    const c = is(link, href)
    return c === undefined ? {} : { 'aria-current': c ? 'page' : undefined }
  }
  return { is, attrs }
}
