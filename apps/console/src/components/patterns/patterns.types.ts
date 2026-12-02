import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

// A tone for a status: what the badge's colour says.
export type StatusTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral' | 'brand';

// A column of a DataTable: its header, and how a row fills its cell.
export interface DataColumn<Row> {
  id: string;
  header: ReactNode;
  cell: (row: Row) => ReactNode;
  className?: string;
  // Right-aligned figures (amounts, counts).
  numeric?: boolean;
}

// What a list shows when it has nothing: a title, a sentence, and the action that fills it.
export interface EmptyContent {
  title: string;
  description?: string;
  action?: ReactNode;
  // With an icon, the list's empty state is the shared EmptyState (icon tile, title, line, action).
  icon?: LucideIcon;
}

// A page's tab, linked to its own route.
export interface PageTab {
  to: string;
  label: string;
  end?: boolean;
  // A figure after the label, muted: how many things the tab holds.
  count?: number;
  // Names the tab for PageTabs' `active`, when the address alone can't say which one is open.
  id?: string;
}

// One point of a trend chart: when its bucket starts, and its value.
export interface TrendPoint {
  at: string;
  value: number;
}

// A stock reads as a line (MRR, active subscriptions); a flow as bars (revenue, new ones).
export type TrendKind = 'line' | 'bar';

// One line of a details column: a label over its value, optionally copyable.
export interface DetailItem {
  id: string;
  label: string;
  value: ReactNode;
  // The text the copy button puts on the clipboard (an id), when there is one.
  copy?: string;
}

// How wide a page runs: wide for lists and dashboards, narrow for settings and forms.
export type PageWidth = 'wide' | 'narrow';

// How large a logo or avatar tile is drawn: in a row (sm), a card (md), a page header (lg).
export type MarkSize = 'sm' | 'md' | 'lg';

// A soft colour an avatar's initials sit on: its fill and its ink.
export interface AvatarTone {
  bg: string;
  fg: string;
}
