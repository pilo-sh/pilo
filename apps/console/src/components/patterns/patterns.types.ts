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
