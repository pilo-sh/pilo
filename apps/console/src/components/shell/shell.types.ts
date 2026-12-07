import type { LucideIcon } from 'lucide-react';
import type { RouteName } from '@/app/routes.types';

// The console's colour scheme: the system's, or one the admin chose (the account menu).
export type ThemePreference = 'system' | 'light' | 'dark';

// A page as the search palette lists it: its words, its section and where it leads.
export interface SearchPage {
  id: string;
  label: string;
  section: string;
  route: RouteName;
  icon?: LucideIcon;
}

// A group of the palette's pages, under its heading.
export interface SearchPageGroup {
  heading: string;
  pages: SearchPage[];
}
