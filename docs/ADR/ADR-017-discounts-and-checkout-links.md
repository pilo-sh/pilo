# ADR-017 — Discounts, promotion codes and checkout links

## Status

Accepted with Issues #184 and #185. Builds on ADR-009 (billing) and ADR-016 (Stripe in the process, one-key setup). Amends the metric definitions of #181 (MRR after discounts).

## Context

Platform sells catalog prices through the SaaS's own Stripe account. The catalog is the only commercial reality: a price mapping is refused when the provider's price differs from the catalog's (ADR-009 § 3), and a checkout freezes its amount, currency, revision and price.

Two common needs have no answer today:

- **Discounts.** A SaaS wants a launch code, a partner discount or a « 3 months at -50 % » offer. Stripe has coupons and promotion codes, but a code entered on Stripe's page would change the amount behind Platform's back: Platform would freeze one amount and Stripe would charge another.
- **Checkout links.** A SaaS wants to send one link, in an email or on a partner page, that leads to buying a given price, possibly with a code already applied. Platform has no page of its own: the SaaS's app hosts every screen, and a checkout is always created by a signed-in member of an organization (`billing.manage`).

## Decision

### 1. Discounts belong to billing, and Platform is their authority

- A **discount** is billing data, managed through the admin API: a name, then
  - its value: a percentage (1 to 100), or a fixed amount in one currency;
  - its duration: `ONCE`, `REPEATING` for N months, or `FOREVER`;
  - optionally, the offers it applies to (none means every offer);
  - optionally, a redemption limit and an expiry date;
  - active or archived. An archived discount takes no new redemption; subscriptions that already have it keep it until its duration ends.
- **What can change after creation.** The value (percentage, or amount and currency) and the duration never change: the Stripe coupon is immutable, and subscriptions already carry them. The name, the limit, the expiry and the offers stay editable, because Platform enforces them itself and the offers only decide who may start with the discount. A discount that was redeemed is archived, never deleted.
- A **promotion code** is what a buyer types: a code unique in the instance, compared without case, pointing to one discount, with its own optional limit and expiry. A discount may have several codes (one per partner, for example). The code's text never changes; its limit and expiry stay editable, and it can be archived.
- **Platform validates the code** when the checkout is created: active, not expired, under its limits, allowed for the offer, in the price's currency for a fixed amount. A refused code is `422 PROMOTION_CODE_INVALID` with the reason in `details.reason`, and no checkout is created.
- **The checkout freezes the discount** with the rest of the sale: discount, code, and the discounted amount of the first payment. Fulfilment checks the provider's amount against it, as today.
- **Limits count payments, with pending checkouts reserved.** A code at its limit refuses new checkouts while its pending ones may still be paid; an expired or failed checkout frees its place. A redemption is recorded when the checkout is paid.

### 2. Stripe applies the discount; it never chooses it

- The Stripe adapter turns a discount into a **coupon it creates itself** in the configuration's account, marked as Platform's in its metadata, once per discount and configuration, and remembered like a price mapping. The admin creates nothing in Stripe.
- The Checkout Session carries that coupon. Stripe's own promotion-code field stays off, so a code typed on Stripe's page cannot exist. Coupons the SaaS made in Stripe are never applied by Platform.
- A coupon's duration is the discount's. For a subscription, Stripe applies it to the following invoices, and the provider stays the authority on what each renewal charged.
- **New permission:** the restricted key needs **write on Coupons**. The one-key setup checks it with the others (`PROVIDER_CREDENTIALS_INSUFFICIENT`, `coupons`).

### 3. Subscriptions keep their discount until it ends

- A subscription records its discount and the date it ends (none for `FOREVER`).
- A plan change keeps the discount for its remaining duration, as Stripe does. Platform does not check the offer restriction again: the restriction decides who may start with a discount, not what they may change to.
- Adding or removing a discount on an existing subscription from the admin is out of scope for v1.
- One-time purchases use the discount once, whatever its duration.

### 4. Checkout links are records, not pages

- A **checkout link** is created by an admin for one catalog price, with:
  - a default quantity;
  - optionally a promotion code applied in advance;
  - optionally its own success and cancel addresses, which replace the instance templates;
  - optionally an expiry, and active or archived.
- It is addressed by a random **token**. The token is not a secret: whoever has the link may see the offer and its price, as on a pricing page.
- The SaaS's app reads a link with its API key (`GET /v1/checkout-links/{token}`): offer, price, market, discount preview, and whether it is still usable. It shows its own page, signs the visitor in or up, picks the organization, then creates the checkout with the token in place of a price (`POST /v1/organizations/{id}/checkouts { checkoutLink }`). Every rule of a checkout applies: `billing.manage`, payable price, provider, code limits.
- **Where the link points** is a billing setting, `checkoutLinkUrlTemplate`, next to the other return address templates, for example `https://app.example.com/buy/{token}`. The console uses it to show a copyable link. Without it, the console shows the token only.
- A market comes from the price, which already belongs to one; routing by market (#58) does not change links.

## Options considered

| Option | For | Against |
| --- | --- | --- |
| Discounts in Platform, coupons created by the adapter (chosen) | one authority on the amount; limits and restrictions that know the catalog; nothing to create by hand in Stripe | Platform keeps a coupon mapping; one more permission |
| Stripe promotion codes on Stripe's page | nothing to build | Stripe changes the amount after Platform froze it; no offer restriction from the catalog; a second commercial reality |
| Coupons created by the admin in Stripe and mapped, like prices | mirrors price mappings | manual work in two places for every discount; mismatches to detect |
| Checkout links hosted by Platform | one link works without the SaaS's app | Platform would host pages and sign-in for the SaaS's users; against the API-only model |

## Consequences

- Billing gains discounts, promotion codes, redemptions, coupon mappings and checkout links, with versioned migrations. Checkouts and subscriptions gain the frozen discount.
- New admin routes for discounts, codes and links. The checkout route takes an optional `promotionCode`, or a `checkoutLink` in place of `priceId`. A link's read uses the runtime API key.
- The required permission table (BILLING.md § 7) and the console's labels gain `coupons` (write).
- **MRR counts what is billed after the discount** (#181), until the discount ends. A `FOREVER` discount lowers MRR for as long as the subscription lasts.
- The console gains Discounts and Checkout links screens (designs to come).
- Not decided here: discounts on usage-based prices, stacking several discounts (one per checkout in v1), and referral programmes.
