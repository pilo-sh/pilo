# ADR-006 — pg-boss

## Status

Accepted.

## Decision

Platform initially uses pg-boss for background jobs.

## Why

Platform already depends on PostgreSQL and does not currently require separate queue infrastructure.

## Consequence

Do not introduce Redis/BullMQ/Kafka/RabbitMQ until a measured workload or reliability requirement justifies it.
