import { generateId } from '@pilo/ids';
import { ACTIVITY_ID_PREFIX, ACTIVITY_TYPES_BY_CATEGORY } from './organizations.constants.js';
import type {
  ActivityCategory,
  ActivityEntry,
  ActivityType,
  ReportedEvent,
} from './organizations.types.js';

// The category that records a type, or null when the activity does not keep it (e.g. an
// expired checkout, which no organization saw).
export function activityCategoryOf(type: string): ActivityCategory | null {
  for (const [category, types] of Object.entries(ACTIVITY_TYPES_BY_CATEGORY)) {
    if ((types as readonly string[]).includes(type)) {
      return category as ActivityCategory;
    }
  }
  return null;
}

// The activity entry of a reported event, or null when it is not kept or names no organization.
export function activityEntryOf(event: ReportedEvent): ActivityEntry | null {
  const category = activityCategoryOf(event.type);
  const organizationId = event.data['organizationId'];
  if (category === null || typeof organizationId !== 'string') {
    return null;
  }
  return {
    id: generateId(ACTIVITY_ID_PREFIX, event.occurredAt.getTime()),
    organizationId,
    category,
    type: event.type as ActivityType,
    data: event.data,
    occurredAt: event.occurredAt,
  };
}
