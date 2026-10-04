# ADR-004 — Platform / Core Boundary

## Status

Accepted.

## Decision

Platform owns the SaaS business model.

Core owns generated applications and their lifecycle.

A Platform Project may store a `coreAppId` reference.

Platform may initialize a Core App as part of project provisioning, but Platform is not a generic Core proxy.

## Consequence

Core internals must not be copied into Platform for convenience.
