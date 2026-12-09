import { z } from 'zod';
import { CURSOR_MAX_LENGTH, PAGE_LIMITS } from './http.constants.js';

// Models of the runtime contract that several domains answer with: declared once, here, so that
// the contract names each of them once (`components.schemas`, #395).

// What a resource says of another one it points at (a member's role, an invitation's
// organization): its id and its display name.
export const namedRefSchema = z
  .object({ id: z.string(), name: z.string() })
  .meta({ id: 'NamedRef', description: 'A resource pointed at: its id and its display name.' });

// Who sent an invitation.
export const inviterSchema = z
  .object({
    accountId: z.string().meta({ example: 'usr_01jbz3k6w0q8m2v4t6y8a0c2e4' }),
    firstName: z.string().nullable(),
  })
  .meta({ id: 'Inviter' });

// Who asks for access.
export const requesterSchema = z
  .object({
    accountId: z.string().meta({ example: 'usr_01jbz3k6w0q8m2v4t6y8a0c2e4' }),
    email: z.string().nullable(),
    firstName: z.string().nullable(),
    avatarUrl: z.string().nullable(),
  })
  .meta({ id: 'Requester' });

// A period: from `start` (included) to `end` (excluded).
export const periodSchema = z
  .object({ start: z.iso.datetime(), end: z.iso.datetime() })
  .meta({ id: 'Period' });

// Pagination of the runtime API's lists (docs/API.md → Pagination).
export const pageQueryShape = {
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(PAGE_LIMITS.max)
    .optional()
    .meta({
      description: `Items per page, from 1 to ${PAGE_LIMITS.max}. Default ${PAGE_LIMITS.default}.`,
      example: 50,
    }),
  cursor: z.string().min(1).max(CURSOR_MAX_LENGTH).optional().meta({
    description: '`pageInfo.nextCursor` of the previous page; absent for the first page.',
  }),
};
// Other query parameters are ignored, as they were before these lists were paginated.
export const pageQuerySchema = z.object(pageQueryShape);

export const pageInfoSchema = z
  .object({
    nextCursor: z.string().nullable().meta({
      description: 'Pass as `cursor` for the next page; null on the last page.',
    }),
  })
  .meta({ id: 'PageInfo' });
