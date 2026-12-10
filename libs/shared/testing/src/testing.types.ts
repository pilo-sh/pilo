import type { PageRequest, Positioned } from '@pilo/pagination';
export interface TestPostgres {
  url: string;
  stop(): Promise<void>;
}

export interface TestMailpit {
  smtpHost: string;
  smtpPort: number;
  apiUrl: string;
}

export interface StartedTestMailpit extends TestMailpit {
  stop(): Promise<void>;
}

export interface ReceivedEmail {
  ID: string;
  Subject: string;
  To: { Address: string }[];
  From: { Address: string; Name: string };
}

// A list read page by page in its query, and what it must answer (pages.ts).
export interface PagedList<T> {
  read(request: PageRequest): Promise<Positioned<T>[]>;
  // What a cursor of the API 0.4.0 named an item by.
  idOf(item: T): string;
  // The ids of the whole list in its order, read by other means: at least four.
  expected: string[];
  // Removes an item from the list, as a caller could between two pages.
  remove(id: string): Promise<void>;
}
