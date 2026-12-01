# ADR-001 — Modular Monolith

## Status

Accepted.

## Decision

Pilo (formerly `pilo-platform`) starts as a modular monolith.

Business domains live in isolated Nx packages, while one NestJS application composes and deploys them.

## Why

This keeps:

- deployment simple;
- database operations simple;
- transactions local;
- operational overhead low;

while preserving domain boundaries and future extraction options.

## Consequence

Do not create a microservice merely because a domain package exists.

Extraction requires a measurable operational or organizational need.
