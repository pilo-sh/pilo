import { RE2JS } from 're2js';

// A string field's pattern, in RE2 syntax (no backreference nor lookaround), evaluated in time
// linear in the value whatever the pattern: an admin's definition can never stall a write
// (ADR-014 § 1). A value is valid when the pattern finds a match in it; anchor it (`^…$`) to
// constrain the whole value.
export function compilePattern(pattern: string): RE2JS {
  return RE2JS.compile(pattern);
}

export function matchesPattern(pattern: string, value: string): boolean {
  return compilePattern(pattern).matcher(value).find();
}
