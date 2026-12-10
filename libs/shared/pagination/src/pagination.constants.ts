// Queries a use case runs at most to fill one page when it leaves rows out after the query: past
// that, the page is answered as it is (shorter, with its cursor) and the caller carries on.
export const PAGE_FILL_ROUNDS = 10;

// An instant as a page key carries it: UTC, to the microsecond PostgreSQL keeps.
export const INSTANT_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;
export const DAY_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
