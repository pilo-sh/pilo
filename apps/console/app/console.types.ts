export type ConsoleLocale = 'en' | 'fr';

// What a health check found: unknown until it answered.
export type CheckState = 'unknown' | 'operational' | 'down';

export interface InstanceHealth {
  api: CheckState;
  database: CheckState;
  checkedAt: Date | null;
}
