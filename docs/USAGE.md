# Platform — Usage, crédits et plans

> Statut : **proposition** (Issue #7), à valider avant implémentation. Complète `docs/DOMAIN_RULES.md` → Crédits d'usage.

## 1. Principe

**Platform fournit des mécanismes ; chaque instance définit ses politiques.**

Mécanismes de Platform (le code) : compteurs, sources d'usage, événements idempotents, dimensions, règles de tarif versionnées, allocations, réservations, règlement, ledger, plans, transitions de plan, politiques de réservation et de dépassement, agrégats.

Politiques d'une instance (la configuration, par l'API admin) : quels compteurs, quels taux, quelle unité, quels plans, quelle cadence, report ou non, upgrade immédiat ou différé, dette autorisée ou non. Le profil Pilo (§ 16) n'est qu'une configuration parmi d'autres.

Platform ne mesure rien : une source d'usage autorisée mesure la consommation et la remonte par l'API runtime. Platform ne connaît ni « build », ni « LLM », ni aucun concept du produit, et n'appelle jamais les systèmes du client.

Besoins couverts pour Pilo (`docs/platform-needs.md` → Credits, Workspaces) : consommation convertie en crédits et débitée, refus des nouvelles actions sans crédits (`INSUFFICIENT_CREDITS`), affichage consommé / total / renouvellement, plans et crédits mensuels comme données d'instance.

Hors périmètre : paiement, factures, prestataire de paiement, facturation du dépassement, application de quotas (§ 15).

## 2. Compteurs (meters)

Un compteur est une dimension technique déclarée par l'instance : `llm.input_tokens`, `sandbox.seconds`, `api.requests`…

```text
POST /v1/admin/usage/meters   { key, unit, description }
GET  /v1/admin/usage/meters
PATCH /v1/admin/usage/meters/{key}   { description, active }
```

- Un compteur n'implique pas de crédits : il peut servir uniquement au reporting (et plus tard à des quotas). La conversion en crédits est une règle de tarif facultative (§ 6).
- Un compteur utilisé ne peut pas être supprimé, seulement désactivé.
- Un événement sur un compteur inconnu ou désactivé est refusé (`UNKNOWN_METER`), pour ne jamais perdre de consommation en silence.

## 3. Sources d'usage

Une source est l'identité logique et stable d'un système autorisé à remonter de l'usage (par exemple `product-backend`).

```text
POST /v1/admin/usage/sources   { key, displayName }
GET  /v1/admin/usage/sources · PATCH /v1/admin/usage/sources/{key}   { displayName, active }
```

- L'authentification reste celle des clés API de l'instance (rotatives, révocables). Une clé peut être **liée à une source** : elle ne remonte alors que pour cette source. Une rotation de clé ne change pas la source, donc ne casse pas la déduplication.
- Le modèle de clés existant (`api-keys`) reçoit seulement une liaison facultative vers une source ; pas de second système d'identifiants.

## 4. Événements d'usage

```text
POST /v1/usage-events
{
  "source": "product-backend",
  "id": "task_123:llm",                 ← clé d'idempotence choisie par la source
  "organizationId": "org_…",
  "projectId": "prj_…",                 ← facultatif, pour le reporting
  "reservationId": "crs_…",             ← facultatif (§ 9)
  "occurredAt": "2026-10-05T10:00:00Z",
  "items": [
    { "meter": "llm.output_tokens", "quantity": 5420, "dimensions": { "provider": "p1", "model": "m1" } },
    { "meter": "sandbox.seconds", "quantity": 42.5 }
  ],
  "metadata": { … }                     ← facultatif, non interprété
}
→ 201 { id, credits, pricingVersion, available }
```

- Unicité sur `(source, id)`. Même clé et même contenu → 200 avec le résultat déjà enregistré ; contenu différent → 409 `USAGE_EVENT_CONFLICT`. La comparaison se fait sur une empreinte du contenu.
- Un événement est toujours enregistré : la consommation a déjà eu lieu (§ 10).

## 5. Dimensions

- Paires clé/valeur libres sur chaque ligne d'événement (`provider`, `model`, `region`…), sans signification pour Platform.
- Elles servent à choisir la règle de tarif (§ 6) et au reporting.
- Limites : 10 dimensions par ligne, clés et valeurs courtes, format vérifié.

## 6. Règles de tarif (rating)

Une règle convertit un compteur en crédits, éventuellement selon des dimensions :

```text
meter: llm.output_tokens                                 rate: 0.004   priority: 0
meter: llm.output_tokens   provider=p1                   rate: 0.006   priority: 0
meter: llm.output_tokens   provider=p1, model=m1         rate: 0.010   priority: 0
```

Résolution **déterministe** pour une ligne d'événement :

1. Une règle s'applique si son compteur correspond et si **toutes** ses dimensions correspondent à celles de la ligne.
2. Le plus grand nombre de dimensions l'emporte.
3. À égalité, la plus grande `priority` explicite l'emporte.
4. Encore égalité possible pour un même événement → la version de tarif est **invalide** et refusée à la publication (Platform vérifie toutes les paires de règles concurrentes).

Un compteur sans règle applicable vaut 0 crédit (compteur de reporting seulement).

## 7. Versions de tarif

```text
POST /v1/admin/usage/pricing-versions   { rules: [ … ] }   → version n, publiée et active
GET  /v1/admin/usage/pricing-versions
```

- Une version publiée est immuable ; la suivante s'applique aux événements reçus après sa publication.
- Chaque événement conserve la version utilisée et le détail des lignes valorisées : une consommation reste explicable même après un changement de tarif.

### Unités et arrondis

- Montants stockés en **micro-crédits** (entiers, 1 crédit = 1 000 000 micro-crédits) : pas de calcul flottant. L'API expose des crédits décimaux (6 décimales au plus).
- Taux en micro-crédits par unité ; coût d'une ligne = quantité × taux, arrondi au micro-crédit supérieur ; coût de l'événement = somme des lignes.
- Le nom de l'unité commerciale est un réglage d'instance (`unitName`).

## 8. Allocations (credit grants)

```text
CreditGrant
- id, organization_id
- source        plan | manual | promotion | purchase …
- amount, remaining
- granted_at, expires_at (null = n'expire pas)
- period_start  (allocations de plan)
```

```text
POST /v1/admin/organizations/{id}/credit-grants   { credits, source, reason, expiresAt? }
```

- Les crédits disponibles d'une organisation = Σ `remaining` des allocations non expirées − dette − montants réservés en cours.
- Une consommation puise d'abord dans les allocations qui **expirent le plus tôt** (sans expiration en dernier).
- Une allocation expirée écrit une entrée `expiry` au ledger pour son reste.

## 9. Réservations

Avant une opération coûteuse, l'appelant réserve un budget ; Platform répond atomiquement.

```text
POST /v1/organizations/{id}/credit-reservations
{ "amount": 500, "idempotencyKey": "op_123", "reference": "op_123", "expiresAt"?: "…" }
→ 201 { id, status: "PENDING", amount, expiresAt }   ou   402 INSUFFICIENT_CREDITS { available }

POST /v1/credit-reservations/{id}/settle     → SETTLED, le reste est libéré
POST /v1/credit-reservations/{id}/release    → RELEASED (opération annulée)
GET  /v1/credit-reservations/{id}
```

```text
CreditReservation
- id, organization_id, amount, consumed_amount
- status        PENDING | SETTLED | RELEASED | EXPIRED
- reference, idempotency_key, expires_at, created_at
```

- Création idempotente par `idempotencyKey` ; `settle` et `release` sont idempotents.
- Les événements qui portent `reservationId` consomment d'abord sur la réservation (`consumed_amount`).
- Durée de vie : `expiresAt` fourni par l'appelant, sinon une valeur par défaut configurable, toujours bornée par un maximum configurable. Une réservation expirée libère son reste (traitement paresseux à la lecture, et job périodique).
- Authentification : clé API (un système réserve pour une organisation) ; la personne n'a pas besoin d'être identifiée.

## 10. Règlement (settlement)

Deux politiques distinctes, configurées par l'instance :

```text
Politique de réservation   combien peut-on engager ?
  DENY_OVER_AVAILABLE      réservation ≤ crédits disponibles
  ALLOW_DEBT(limit)        réservation ≤ crédits disponibles + dette autorisée restante

Politique de dépassement   que faire si la consommation réelle dépasse la réservation
                           (ou s'il n'y a pas de réservation) ?
  RECORD_DEBT              toujours enregistrer, l'excédent devient une dette
```

- **Une consommation déjà arrivée est toujours enregistrée**, même au-delà de la dette autorisée : le ledger représente la réalité. Les limites servent à refuser les **prochaines** réservations, jamais à effacer une consommation.
- La dette est remboursée en priorité par la prochaine allocation.
- D'autres politiques (facturation du dépassement) viendront avec le billing, sans changer ce modèle.

## 11. Ledger

```text
credit_ledger
- id, organization_id
- kind          grant | consumption | expiry | reservation | release | adjustment | debt
- amount (micro-crédits, signé), grant_id, usage_event_id, reservation_id
- created_at
```

- Append-only : rien n'est modifié ni supprimé ; une correction est une entrée `adjustment`.
- Chaque mouvement de solde (débit, allocation, réservation, libération, expiration) écrit sa ligne dans la même transaction, sous verrou du compte de l'organisation.

## 12. Plans et allocations de plan

```text
POST /v1/admin/plans
{
  "key": "PRO",
  "name": "Pro",
  "allowance": { "credits": 25000, "interval": "month", "rollover": false },
  "limits": {}
}
GET /v1/admin/plans · PATCH /v1/admin/plans/{key} · DELETE (si inutilisé)
GET/PUT /v1/admin/subscriptions/settings   { defaultPlan, upgradePolicy, downgradePolicy }
```

- La **cadence des crédits** (`allowance.interval` : `week`, `month`, `year`) est indépendante de la future cadence de facturation (billing). Un plan facturé à l'année peut donner des crédits chaque mois.
- Chaque période d'allocation crée une allocation de source `plan` qui expire en fin de période si `rollover` est faux.
- Une organisation sans abonnement prend le plan par défaut à sa première lecture.
- `limits` est réservé aux futurs entitlements ; rien n'y est appliqué pour l'instant.
- Le renouvellement est paresseux (à la lecture ou au débit après la fin de période), idempotent (une allocation de plan par organisation et par période), complété par un job périodique.

## 13. Transitions de plan

```text
PUT /v1/admin/organizations/{id}/plan   { plan, effective?: "IMMEDIATE" | "NEXT_PERIOD" }
```

- `effective` absent → politique de l'instance (`upgradePolicy` si la nouvelle allocation est plus grande, `downgradePolicy` sinon).
- **`IMMEDIATE`** : la période en cours est **conservée** ; on ajoute une allocation du **différentiel** = allocation de plan de la nouvelle offre − allocation de plan déjà accordée pour la période (si positif). Exemple : période à 10 000, 8 000 consommés, passage à 25 000 → +15 000, reste 17 000 ; sur la période, l'organisation a bien disposé de 25 000.
- **`NEXT_PERIOD`** : le changement est programmé (`effective_at` = fin de période) ; la période en cours ne change pas. Un nouveau changement remplace celui programmé.
- Propriété garantie : **changer de plan ne fabrique pas de crédits**. Un aller-retour 10 000 → 25 000 → 10 000 → 25 000 dans la même période n'accorde jamais plus de 25 000 au total, parce que le différentiel se calcule sur ce qui a déjà été accordé pour la période.
- Aucun prorata financier : c'est l'affaire du billing.

## 14. Lecture et vérification

```text
GET /v1/organizations/{id}/credits      (session, tout membre)
→ { unitName, available, reserved, debt, plan: { key, name },
    period: { start, end }, allowance, used, scheduledChange }
```

- `used` = crédits consommés sur la période ; `allowance` = allocation de plan accordée pour la période.
- Il n'y a pas de vérification par lecture du solde (sujette aux courses entre requêtes) : l'autorisation d'une opération passe par une **réservation** (§ 9).

## 15. Agrégats

- Platform agrège la consommation par organisation, compteur, jour et projet, pour la comptabilité et le reporting :

```text
GET /v1/organizations/{id}/usage?from&to&groupBy=day|meter|project   (session, billing.manage)
GET /v1/admin/organizations/{id}/ledger                               (admin)
```

- **L'application de quotas est hors périmètre** : pas de moteur de quotas, pas de politique d'entitlements sur l'usage, pas de facturation du dépassement, tant qu'un besoin réel n'est pas décrit. Les agrégats permettront de les ajouter sans changer le modèle.

## Persistance

```text
usage_meters, usage_sources, usage_pricing_versions (règles jsonb)
usage_events (source, id, organization_id, project_id, reservation_id, occurred_at,
              items valorisés, pricing_version, cost, payload_hash)
usage_daily_aggregates
plans, subscriptions (plan, période, changement programmé), subscription_settings
credit_accounts (organization_id, debt)        ← verrouillé pendant chaque mouvement
credit_grants, credit_reservations, credit_ledger
```

Les tables par organisation ont la RLS forcée, comme le reste.

## Domaines

- `subscriptions` : plans, abonnements, périodes, transitions, plan par défaut.
- `usage` : compteurs, sources, événements, tarifs, allocations, réservations, règlement, ledger, agrégats.
- `usage` obtient le plan et la période de `subscriptions` par un port branché dans `apps/api/src/bridges` ; l'appartenance de la personne vient de `organizations` ; la liaison clé API → source vient de `api-keys`.

## 16. Profil Pilo

Configuration de l'instance Pilo, pas du code :

```text
unitName        Acme Token
meters          llm.calls, llm.input_tokens, llm.output_tokens, sandbox.seconds, wall.seconds
                (dimensions provider, model)
pricing         taux à définir par Pilo (coût réel + marge)
source          acme-core : la source d'usage qui fait foi
plans           FREE, PRO, TEAM ; plan par défaut FREE
allowance       mensuelle, sans report (rollover = false)
upgrade         IMMEDIATE, différentiel, période inchangée
downgrade       NEXT_PERIOD
reservation     ALLOW_DEBT, limite de dette configurable
overage         RECORD_DEBT
```

Déroulé d'une opération :

```text
BFF  ── réserve un budget estimé pour l'opération ──▶ Platform   (402 INSUFFICIENT_CREDITS ou reservationId)
BFF  ── reservationId ──▶ Core
Core ── événements d'usage (source acme-core, reservationId) ──▶ Platform
BFF ou Core ── settle à la fin de l'opération ──▶ Platform
```

Les budgets estimés par type d'opération (« un build ≈ 500 crédits ») restent du côté de Pilo : Platform ne les connaît pas.

## Décisions à valider

1. Découpage mécanismes / politiques et le profil Pilo ci-dessus.
2. Réservations obligatoires pour autoriser une opération (plus de vérification `balance > 0`).
3. Consommation réelle toujours enregistrée ; les limites ne bloquent que les prochaines réservations.
4. Différentiel d'upgrade calculé sur l'allocation déjà accordée pour la période.
5. Ordre de livraison proposé : (a) compteurs, sources, tarifs, événements, allocations, ledger, plans et périodes ; (b) réservations et règlement ; (c) transitions programmées et agrégats.
