// What another reader of the outbox asks for (#544): the events of these types after a cursor,
// written before `until`, oldest first.
export interface WebhookEventFeedQuery {
  cursor: { occurredAt: Date; eventId: string };
  types: readonly string[];
  until: Date;
  limit: number;
}

export interface RecordedWebhookEvent {
  id: string;
  type: string;
  data: Record<string, unknown>;
  occurredAt: Date;
}
