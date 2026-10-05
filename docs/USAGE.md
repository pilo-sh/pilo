# Platform — Usage, crédits et plans

> Statut : **proposition** (Issue #7), à valider avant implémentation. Complète `docs/DOMAIN_RULES.md` → Crédits d'usage.

## Besoin

Ce que le backend du client attend (pour Pilo, `docs/platform-needs.md` → Credits, Workspaces) :

1. Chaque tâche du produit remonte ce qu'elle a consommé (appels et tokens LLM, secondes de sandbox…). Platform le convertit en crédits et débite l'organisation.
2. Avant une action coûteuse : « cette organisation a-t-elle encore des crédits ? », sinon `INSUFFICIENT_CREDITS`.
3. Le menu de l'organisation affiche les crédits utilisés / total et la date de renouvellement.
4. Les plans (Pilo : `FREE`, `PRO`, `TEAM`) et leurs crédits mensuels sont des données de l'instance.

Hors périmètre pour l'instant : paiement, factures, Stripe, dépassement facturé, essais gratuits (domaine `billing`, plus tard).

## Principes

- Platform ne mesure rien : le système du client mesure la consommation technique et la remonte par l'API runtime, avec une clé API. Platform n'appelle jamais ce système.
- Le nom de l'unité (« Acme Token »), les compteurs techniques, les taux de conversion et les plans sont de la configuration d'instance, jamais du code.
- Tout mouvement de crédits est écrit dans un **ledger** append-only : le solde est toujours explicable.
- Chaque consommation garde la **grille tarifaire** utilisée pour la calculer.
- Remonter deux fois le même événement ne débite qu'une fois (idempotence).

## Concepts

```text
Compteur (meter)        dimension technique déclarée par l'instance : llm.input_tokens, sandbox.seconds…
Grille (rate card)      crédits par unité de chaque compteur ; versionnée, une seule active
Événement d'usage       quantités par compteur remontées par le client, pour une organisation
Plan                    crédits mensuels (+ limites futures), donnée d'instance
Abonnement              plan d'une organisation et sa période en cours
Allocation (grant)      crédits ajoutés à une organisation, avec une éventuelle date d'expiration
Ledger                  allocations, consommations et ajustements, append-only
```

### Unités et arrondis

- Les montants sont stockés en **micro-crédits** (entiers, 1 crédit = 1 000 000 micro-crédits) : pas de calcul flottant. L'API expose des crédits décimaux (6 décimales au plus).
- Un taux est un entier de micro-crédits par unité (par exemple 2 000 micro-crédits, soit 0,002 crédit, par token d'entrée).
- Coût d'un événement = Σ (quantité × taux), arrondi **au micro-crédit supérieur**.

## Compteurs et grilles (admin)

```text
POST   /v1/admin/usage/meters             { key: "llm.input_tokens", unit: "token", description }
GET    /v1/admin/usage/meters
POST   /v1/admin/usage/rate-cards         { rates: { "llm.input_tokens": 0.002, … } }  → version n, active
GET    /v1/admin/usage/rate-cards
GET    /v1/admin/usage/settings  · PUT    { unitName: "Acme Token" }
```

- Une grille publiée est immuable ; en publier une nouvelle l'active pour les événements suivants. Les événements passés gardent leur version.
- Un compteur utilisé ne peut pas être supprimé (désactivable).
- Un événement avec un compteur inconnu est refusé (`UNKNOWN_METER`), pour ne jamais perdre de consommation en silence.

## Événements d'usage (runtime)

```text
POST /v1/usage-events
{
  "id": "evt_core_task_123",            ← clé d'idempotence choisie par le client
  "organizationId": "org_…",
  "projectId": "prj_…",                 ← facultatif, pour le reporting
  "occurredAt": "2026-10-05T10:00:00Z",
  "quantities": { "llm.input_tokens": 1200, "llm.output_tokens": 300, "sandbox.seconds": 42.5 },
  "metadata": { "taskId": "…" }         ← facultatif
}
→ 201 { id, credits, rateCardVersion, balance }
```

- Authentifié par une clé API, sans session (c'est un système qui parle, pas une personne). Pour Pilo : Core reçoit sa propre clé API, ou le BFF relaie ; Platform accepte les deux.
- Même `id` et même contenu → 200 avec le résultat déjà enregistré ; même `id` et contenu différent → 409 `USAGE_EVENT_CONFLICT`.
- Le travail est déjà fait quand l'événement arrive : **il est toujours accepté**, même si le solde devient insuffisant (voir Dépassement).

## Plans et abonnements (admin)

```text
POST   /v1/admin/plans                    { key: "PRO", name: "Pro", monthlyCredits: 1000, limits: {} }
GET    /v1/admin/plans · PATCH /v1/admin/plans/{key} · DELETE (si inutilisé)
PUT    /v1/admin/organizations/{id}/plan  { plan: "PRO" }
POST   /v1/admin/organizations/{id}/credit-grants  { credits: 500, reason: "early access", expiresAt? }
GET    /v1/admin/billing/settings · PUT   { defaultPlan: "FREE" }
```

- Une organisation sans abonnement prend le **plan par défaut** de l'instance à sa première lecture.
- `limits` est un objet libre réservé aux futurs entitlements (nombre de projets, de membres…) ; rien n'est appliqué tant qu'un besoin n'est pas décrit.
- Le changement de plan passe par l'API admin pour l'instant ; il passera plus tard par le billing (paiement), avec les mêmes use cases.

## Périodes et allocations

- La période est **mensuelle, ancrée sur la date d'abonnement** (abonnée le 12 → renouvelée chaque 12).
- À chaque période, l'allocation du plan est ajoutée et **expire à la fin de la période** (pas de report).
- Le renouvellement est **paresseux** : à la première lecture ou au premier débit après la fin de période, Platform clôt la période et crée la suivante. Idempotent (une allocation par organisation et par période). Un job pg-boss pourra le faire en avance plus tard, sans changer le modèle.
- Changer de plan **démarre une nouvelle période immédiatement** : l'allocation restante de l'ancien plan expire, celle du nouveau est ajoutée.
- Les allocations manuelles (crédits offerts, early access) s'ajoutent, avec ou sans expiration.
- Une consommation puise d'abord dans les allocations qui **expirent le plus tôt**.

## Dépassement

- Si une consommation dépasse le solde, elle est quand même enregistrée : le reste devient une **dette** de l'organisation, payée en priorité par la prochaine allocation.
- C'est la vérification (ci-dessous) qui empêche de lancer de nouvelles actions, pas le débit.
- Aucun dépassement n'est facturé : c'est une décision commerciale future (`billing`).

## Lecture et vérification (runtime)

```text
GET  /v1/organizations/{id}/credits            (session, tout membre)
→ { unitName, balance, plan: { key, name }, period: { start, end }, allowance, used, debt }

POST /v1/organizations/{id}/credit-checks      (session ou clé seule)
→ 204 si balance > 0, sinon 402 INSUFFICIENT_CREDITS { balance }
```

- `used` = crédits consommés sur la période en cours ; `allowance` = allocation du plan ; `balance` = somme des allocations non expirées restantes, moins la dette.
- La vérification est rapide (une lecture de solde) : appelée avant chaque build, changement ou plan.
- Seuil configurable plus tard (par exemple une estimation du coût de l'action) ; au départ : solde strictement positif.

## Reporting

```text
GET /v1/organizations/{id}/usage?from&to&groupBy=day|meter|project   (session, billing.manage)
GET /v1/admin/organizations/{id}/ledger                               (admin)
```

## Persistance

```text
usage_meters              key, unit, description, active
usage_rate_cards          version, rates jsonb (micro-crédits par unité), published_at
usage_events              id (clé client), organization_id, project_id, occurred_at, quantities,
                          rate_card_version, cost, payload_hash, created_at
plans                     key, name, monthly_credits, limits jsonb
subscriptions             organization_id, plan_key, period_start, period_end
credit_grants             id, organization_id, source (plan|manual|…), amount, remaining,
                          period_start, expires_at
credit_ledger             id, organization_id, kind (grant|consumption|expiry|adjustment),
                          amount, grant_id, usage_event_id, created_at
credit_accounts           organization_id, debt   ← verrouillé (FOR UPDATE) pendant un débit
```

- Les tables par organisation ont la RLS forcée, comme le reste.
- Un débit se fait dans une transaction : verrou du compte, renouvellement éventuel, imputation sur les allocations, écriture du ledger.

## Domaines

- `subscriptions` : plans, abonnements, périodes, plan par défaut.
- `usage` : compteurs, grilles, événements, allocations, ledger, solde, vérification.
- `usage` obtient le plan et la période en cours de `subscriptions` par un port, branché dans `apps/api/src/bridges` ; l'appartenance de la personne vient de `organizations`.

## Décisions à valider

1. **Dépassement** : accepter l'événement et créer une dette (proposé), plutôt que refuser un usage déjà consommé.
2. **Changement de plan** : nouvelle période immédiate (proposé), plutôt qu'un prorata.
3. **Crédits mensuels non utilisés** : expirent à la fin de la période (proposé), pas de report.
4. **Émetteur des événements** : Core avec sa propre clé API (proposé, moins de saut réseau) ou le BFF en relais ; l'API supporte les deux.
5. **Vérification** : solde strictement positif au départ (proposé), estimation de coût plus tard.

## Configuration Pilo (exemple, à fixer par Pilo)

```text
Compteurs : llm.calls, llm.input_tokens, llm.output_tokens, sandbox.seconds, wall.seconds
Grille    : valeurs à définir par Pilo (coût réel + marge) ; aucune valeur dans le code
Plans     : FREE, PRO, TEAM avec leurs crédits mensuels ; plan par défaut FREE
```
