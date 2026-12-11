---
name: pilo-webhooks
description: Receives Pilo's outbound events (webhooks) in an application's backend - verifying the Standard Webhooks signature with the Pilo SDKs (verifyWebhook in @pilo-sh/sdk, pilo.VerifyWebhook in github.com/pilo-sh/pilo-go) or by hand, deduplicating on the event id, the event types and their data, Pilo's retry schedule and resending deliveries. Use when writing or reviewing an endpoint that receives subscription, purchase, checkout, member or organization events from a Pilo instance.
---

# Receiving Pilo's webhooks

Pilo never writes into your systems: it sends **signed events** to the HTTPS endpoints an admin registers in the console (or through the Pilo MCP server). Each request is a `POST` with a JSON body:

```json
{
  "type": "member.removed",
  "timestamp": "2026-12-09T10:00:00.000Z",
  "data": {
    "organizationId": "org_…",
    "membershipId": "mem_…",
    "accountId": "usr_…",
    "roleId": "rol_…",
    "actorAccountId": "usr_…"
  }
}
```

## Rules

1. **Verify before anything else**, on the body **exactly as received** (raw bytes or text, before any JSON parsing or re-serialization). Refused: answer `400` and do nothing.
2. **The signing secret** (`whsec_…`) is shown once when the endpoint is created (or its secret rotated) in the console. Keep it in your backend's environment (`PILO_WEBHOOK_SECRET`), never in code, never logged.
3. **At least once, unordered**: deduplicate on the event id (`webhook-id`), and read the current state from the API rather than trusting the order of events.
4. **Answer fast**: any `2xx` within 10 seconds is a success. Store the event and process it in the background. Redirects are not followed.
5. `data` carries ids only, never personal data: read names and emails from the API when needed.

## Verify with the SDK

```ts
import { verifyWebhook } from '@pilo-sh/sdk';

export async function POST(request: Request): Promise<Response> {
  let event;
  try {
    event = await verifyWebhook({
      secret: process.env.PILO_WEBHOOK_SECRET!,
      headers: request.headers,
      body: await request.text(), // the raw body, not a parsed and re-stringified one
    });
  } catch {
    return new Response(null, { status: 400 });
  }
  if (await alreadyProcessed(event.id)) return new Response(null, { status: 204 });
  await enqueue(event); // event.id, event.type, event.timestamp, event.data
  return new Response(null, { status: 204 });
}
```

```go
func handle(w http.ResponseWriter, r *http.Request) {
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 1<<20))
	if err != nil {
		http.Error(w, "", http.StatusBadRequest)
		return
	}
	event, err := pilo.VerifyWebhook(os.Getenv("PILO_WEBHOOK_SECRET"), r.Header, body)
	if err != nil { // errors.Is(err, pilo.ErrWebhookVerification)
		http.Error(w, "", http.StatusBadRequest)
		return
	}
	// event.ID (deduplicate on it), event.Type, event.Timestamp, event.Data (json.RawMessage)
	w.WriteHeader(http.StatusNoContent)
}
```

In Express, mount the route with a raw body parser (`express.raw({ type: 'application/json' })`) so the bytes reach the verification unchanged.

## What the verification checks (Standard Webhooks)

If you cannot use the SDKs, any Standard Webhooks library works with the same secret. By hand:

1. Read the headers `webhook-id`, `webhook-timestamp` (Unix seconds) and `webhook-signature`. Any missing: refuse.
2. Refuse a timestamp more than 5 minutes away from now, either way (a captured request cannot be replayed later).
3. The key is the secret without its `whsec_` prefix, base64-decoded.
4. The signed content is `{webhook-id}.{webhook-timestamp}.{raw body}`; its signature is the base64 HMAC-SHA256 of it with the key.
5. `webhook-signature` is a space-separated list of `v1,<base64>` entries (several during a secret rotation): accept if **any** `v1` entry matches, comparing in **constant time**.

The TypeScript SDK's tolerance is `toleranceSeconds`, the Go SDK's `pilo.WithWebhookTolerance`; keep the default.

## Events

An endpoint receives only the types ticked for it (no wildcard; a type added to Pilo later is not sent until ticked).

| Type                                                     | When                                                                                                                      |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `subscription.started`                                   | a subscription was created (paid, granted by an admin, or a default product)                                              |
| `subscription.renewed`                                   | it entered a new period                                                                                                   |
| `subscription.changed`                                   | product, revision, price or quantity changed (`data.previous`)                                                            |
| `subscription.past_due`                                  | a paid renewal failed; the provider retries during the grace period                                                       |
| `subscription.canceled`                                  | canceled; runs until `endsAt`                                                                                             |
| `subscription.ended`                                     | it ended                                                                                                                  |
| `purchase.completed`, `purchase.refunded`                | a one-time purchase was paid or refunded                                                                                  |
| `checkout.expired`                                       | a checkout was not paid in time                                                                                           |
| `member.joined`, `member.role_changed`, `member.removed` | membership of an organization changed; on `member.removed`, revoke at once what you gave that member for the organization |
| `organization.deleted`                                   | an organization was deleted: no `member.removed` follows, treat it as the end of every member's access                    |

Refresh cached entitlements on `subscription.*` and `purchase.*`; resynchronize members with the directory (`pilo.directory.listMembers`, see the `pilo-organizations` skill).

## Retries and resending

- A failed attempt (no `2xx` within 10 s) is retried with increasing delays for about three days; an endpoint failing for five days in a row is disabled.
- Deliveries are kept 30 days. An admin reads them, with each attempt's HTTP status or error class, and resends one (same event id: your deduplication still holds) or every failed delivery of a period. Admin routes: `GET /v1/admin/webhooks/endpoints/{id}/deliveries`, `POST /v1/admin/webhooks/deliveries/{id}/resend`, `POST /v1/admin/webhooks/endpoints/{id}/resend-failed`. Resending is refused (`409`) while a delivery is still being tried, and for an endpoint turned off.
- The Pilo MCP server (docs/TOOLING.md) lists deliveries with their failure reasons and resends one when writes are allowed.

## Security

- No verification, no processing: never "log and continue" on a bad signature.
- Never log the secret, the signature headers or full bodies.
- Your endpoint is public: limit the body size, and process asynchronously.
- These are Pilo's events. The payment provider's own webhooks go to Pilo (`/v1/billing/webhooks/…`), never to your application.
