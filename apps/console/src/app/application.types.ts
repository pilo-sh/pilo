import type { AdminApplication } from '@/session/session.types';

// The application an address opens, and the page under it (its path, query and hash).
export interface OpenedApplication {
  application: AdminApplication;
  page: string;
}
