import {
  APPLICATION_NAME_MAX_LENGTH,
  APPLICATION_SLUG_PATTERN,
  RESERVED_APPLICATION_SLUGS,
} from './admins.constants.js';
import type { ApplicationState } from './admins.types.js';
import { AdminInvalidError, ApplicationSlugReservedError } from './errors.js';

// A new application of the instance (ADR-022 § 5). Its slug names it in the console's address, so
// it is never one of the console's own words.
export function newApplication(input: {
  id: string;
  slug: string;
  name: string;
  now: Date;
}): ApplicationState {
  const name = input.name.trim();
  if (!APPLICATION_SLUG_PATTERN.test(input.slug)) {
    throw new AdminInvalidError('Invalid application slug');
  }
  if (RESERVED_APPLICATION_SLUGS.has(input.slug)) {
    throw new ApplicationSlugReservedError();
  }
  if (name.length === 0 || name.length > APPLICATION_NAME_MAX_LENGTH) {
    throw new AdminInvalidError(
      `An application name has 1 to ${APPLICATION_NAME_MAX_LENGTH} characters`,
    );
  }
  return { id: input.id, slug: input.slug, name, createdAt: input.now };
}
