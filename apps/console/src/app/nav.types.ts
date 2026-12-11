import type { ConsoleAbility } from '@/lib/roles.types';
import type { LucideIcon } from 'lucide-react';
import type { RouteName } from './routes.types';

// A page of the menu: its message key (nav.items.*) and its route.
export interface NavItem {
  id: string;
  route: RouteName;
  icon?: LucideIcon;
  // A page of the platform's, shown in cloud mode only.
  cloudOnly?: boolean;
  // A page only some roles may read (the API refuses the others): shown to those only.
  ability?: ConsoleAbility;
}

// An entry of the main menu: a page, or a section whose pages open under it.
export interface NavEntry {
  id: string;
  icon: LucideIcon;
  route?: RouteName;
  items?: readonly NavItem[];
}

// A group of the settings menu (nav.groups.*).
export interface NavGroup {
  id: string;
  items: readonly NavItem[];
}

// Where a page sits in the menu, for the breadcrumb: its section, then its page (message keys).
export interface NavTrail {
  section?: string;
  page?: string;
}
