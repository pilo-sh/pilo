# ADR-003 — Better Auth

## Status

Accepted.

## Decision

Better Auth owns authentication mechanisms and authentication persistence.

Platform owns business identity context, organizations, memberships, roles and authorization.

## Consequence

Business domains must not spread Better Auth-specific session/account models through their APIs.
