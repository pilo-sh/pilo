import {
  Building2,
  ChartNoAxesColumn,
  CreditCard,
  Folder,
  KeyRound,
  KeySquare,
  Bell,
  Lock,
  LogIn,
  Mail,
  PanelsTopLeft,
  Shield,
  ScrollText,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  UserCog,
  UserRound,
  Users,
  Wallet,
  Webhook,
} from 'lucide-react';
import type { NavEntry, NavGroup } from './nav.types';

// The main menu, in order (navigation v2: a 240 px sidebar, no collapse). Words come from
// nav.entries.* and nav.items.*.
export const MAIN_NAV: readonly NavEntry[] = [
  { id: 'overview', icon: PanelsTopLeft, route: 'overview' },
  // Customers are the organizations, what buys (as Stripe and Polar); users are the accounts,
  // the people who sign in.
  { id: 'customers', icon: Building2, route: 'customerOrganizations' },
  { id: 'users', icon: Users, route: 'accounts' },
  {
    id: 'sales',
    icon: Wallet,
    items: [
      { id: 'salesSubscriptions', route: 'salesSubscriptions' },
      { id: 'salesPurchases', route: 'salesPurchases' },
      { id: 'salesCheckouts', route: 'salesCheckouts' },
    ],
  },
  {
    id: 'products',
    icon: ShoppingBag,
    items: [
      { id: 'products', route: 'products' },
      { id: 'groups', route: 'groups' },
      { id: 'markets', route: 'markets' },
      { id: 'discounts', route: 'discounts' },
      { id: 'checkoutLinks', route: 'checkoutLinks' },
      { id: 'meters', route: 'meters' },
      { id: 'sources', route: 'sources' },
      { id: 'pricing', route: 'pricing' },
    ],
  },
  // Optional features for the application's audience: neither is a step of signing up.
  {
    id: 'growth',
    icon: Sparkles,
    items: [
      { id: 'earlyAccess', route: 'earlyAccessRequests' },
      { id: 'contact', route: 'contactMessages' },
    ],
  },
];

// The settings menu: it replaces the main one on a settings page.
export const SETTINGS_NAV: readonly NavGroup[] = [
  {
    id: 'instance',
    items: [
      // Cloud mode, where this group is the application's: what identifies it, deleting it (Polar's
      // organization settings).
      { id: 'general', route: 'applicationSettings', icon: SlidersHorizontal, cloudOnly: true },
      { id: 'signIn', route: 'signInSettings', icon: LogIn },
      { id: 'roles', route: 'roles', icon: Shield },
      { id: 'organizations', route: 'organizationSettings', icon: Folder },
      { id: 'emails', route: 'emailSettings', icon: Mail },
      { id: 'apiKeys', route: 'apiKeys', icon: KeyRound },
      { id: 'webhooks', route: 'webhooks', icon: Webhook },
    ],
  },
  {
    id: 'commerce',
    items: [
      { id: 'catalogSettings', route: 'catalogSettings', icon: ShoppingBag },
      { id: 'usageSettings', route: 'usageSettings', icon: ChartNoAxesColumn },
      { id: 'payments', route: 'paymentSettings', icon: CreditCard },
    ],
  },
  // Admin keys and the audit log are the owners' and admins' (ADR-024): read-only admins hold
  // neither scope.
  {
    id: 'access',
    items: [
      { id: 'admins', route: 'admins', icon: UserCog },
      { id: 'adminKeys', route: 'adminKeys', icon: KeySquare, ability: 'write' },
      { id: 'auditLog', route: 'auditLog', icon: ScrollText, ability: 'write' },
    ],
  },
  // Cloud mode: the workspace the application belongs to, its team (Polar's members).
  {
    id: 'workspace',
    items: [
      { id: 'team', route: 'workspaceTeam', icon: Users, cloudOnly: true },
      { id: 'workspaceGeneral', route: 'workspaceSettings', icon: Building2, cloudOnly: true },
    ],
  },
  // The person's own account: the platform's in cloud mode, a self-hosted admin's password.
  {
    id: 'account',
    items: [
      { id: 'profile', route: 'account', icon: UserRound, cloudOnly: true },
      { id: 'security', route: 'accountSecurity', icon: Lock, cloudOnly: true },
      { id: 'password', route: 'accountPassword', icon: Lock },
      { id: 'notifications', route: 'accountNotifications', icon: Bell },
    ],
  },
];

// The colour scheme the admin chose, kept in this browser (read before the first paint by
// index.html).
export const THEME_STORAGE_KEY = 'console_theme';
