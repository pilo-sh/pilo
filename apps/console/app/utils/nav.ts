import type { NavAlert } from '~/console.types';

// The alert a menu entry carries for several pages: the most severe of theirs, a failure (red)
// over something to configure (amber).
export function mostSevereAlert(alerts: readonly (NavAlert | undefined)[]): NavAlert | undefined {
  return (
    alerts.find((alert) => alert?.tone === 'failing') ??
    alerts.find((alert) => alert?.tone === 'configure')
  );
}
