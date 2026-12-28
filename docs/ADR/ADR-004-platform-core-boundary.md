# ADR-004 — Platform / Core Boundary

## Status

Superseded by ADR-007: Platform no longer calls Core. The Acme BFF creates and deletes Core apps; a Platform project only stores a generic external reference.

## Decision

Platform owns the SaaS business model.

Core owns generated applications and their lifecycle.

A Platform Project may store a `coreAppId` reference.

Platform may initialize a Core App as part of project provisioning, but Platform is not a generic Core proxy.

## Consequence

Core internals must not be copied into Platform for convenience.
