# Pilo — Usage et crédits

> Statut : **étapes B et C implémentées** (Issues #40 et #42, ADR-008) : compteurs, sources, événements, règles de tarif, allocations de crédits, ledger, agrégats, réservations et règlement. Ce que le client consomme ; ce qu'il achète et obtient (produits, prix, droits, allocations, abonnements) est décrit dans `docs/CATALOG.md`. Complète `docs/DOMAIN_RULES.md` → Crédits d'usage.

## 1. Principe

**Pilo fournit des mécanismes ; chaque instance définit ses politiques.**

Mécanismes de Pilo (le code) : compteurs, sources d'usage, événements idempotents, dimensions, règles de tarif versionnées, allocations, réservations, règlement, ledger, politiques de réservation et de dépassement, agrégats.

Politiques d'une instance (la configuration, par l'API admin) : quels compteurs, quels taux, quelle unité, dette autorisée ou non ; côté catalogue, quels produits, quelles allocations, quelle cadence. Le profil Pilo (§ 16) n'est qu'une configuration parmi d'autres.

L'usage est **facultatif** : un SaaS sans usage mesuré n'a ni compteur, ni solde, ni ledger (ADR-008).

Pilo ne mesure rien : une source d'usage autorisée mesure la consommation et la remonte par l'API runtime. Pilo ne connaît ni « build », ni « LLM », ni aucun concept du produit, et n'appelle jamais les systèmes du client.

Besoins couverts pour Pilo (`docs/platform-needs.md` → Credits, Workspaces) : consommation convertie en crédits et débitée, refus des nouvelles actions sans crédits (`INSUFFICIENT_CREDITS`), affichage consommé / total / renouvellement. Les plans et leurs crédits mensuels sont des produits du catalogue.

Hors périmètre : paiement, tarification de l'usage en argent et facturation du dépassement (billing), application de quotas (§ 15).

## 2. Compteurs (meters)

Un compteur est une dimension technique déclarée par l'instance : `llm.input_tokens`, `sandbox.seconds`, `api.requests`…

```text
POST /v1/admin/usage/meters   { key, unit, description }
GET  /v1/admin/usage/meters
PATCH /v1/admin/usage/meters/{key}   { description, active }
```

- Un compteur n'implique pas de crédits : il peut servir uniquement au reporting (et plus tard à des quotas). La conversion en crédits est une règle de tarif facultative (§ 6).
- Un compteur utilisé ne peut pas être supprimé, seulement désactivé.
- La liste admin donne l'activité de chaque compteur (#221), toutes organisations confondues : `activity.events` et `activity.quantity` sur les 30 derniers jours UTC (aujourd'hui compris), et `activity.lastEventDay`, le jour du dernier événement, même plus ancien (`null` si jamais utilisé). Elle est lue dans les agrégats quotidiens, par une politique RLS en lecture seule qui exige le drapeau cross-tenant.
- Un événement sur un compteur inconnu ou désactivé est refusé (`UNKNOWN_METER`), pour ne jamais perdre de consommation en silence.

## 3. Sources d'usage

Une source est l'identité logique et stable d'un système autorisé à remonter de l'usage (par exemple `product-backend`).

```text
POST /v1/admin/usage/sources   { key, displayName }
GET  /v1/admin/usage/sources · PATCH /v1/admin/usage/sources/{key}   { displayName, active }
PUT · DELETE /v1/admin/usage/sources/{key}/credentials/{apiKeyId}
```

```text
ApiKey (api-keys, rotative)  →  UsageSourceCredential  →  UsageSource (identité stable)
```

- La source est une **identité de confiance** : elle définit l'espace d'idempotence `(source, id)`. Elle vient donc de l'authentification, jamais du payload.
- Une clé API ne remonte de l'usage qu'une fois **liée à une source** ; une clé non liée, ou un `source` différent dans le corps, reçoit 403 `USAGE_SOURCE_FORBIDDEN`. Une autre clé ne peut ni réserver les ids d'une source, ni provoquer des 409 sur ses vrais événements.
- Une clé est liée à **une source au plus**, imposé par la base (clé primaire sur `api_key_id` dans `usage_source_credentials`), pas seulement par l'application. Une source peut avoir plusieurs clés.
- Rotation : lier la nouvelle clé, basculer, révoquer l'ancienne. La source ne change pas, la déduplication non plus.
- `api-keys` reste générique : la liaison appartient à `usage`, qui vérifie l'existence de la clé par un port.

## 4. Événements d'usage

```text
POST /v1/usage-events
{
  "source": "product-backend",          ← déprécié : vient de la clé API ; vérifié s'il est envoyé
  "id": "task_123:llm",                 ← clé d'idempotence choisie par la source
  "organizationId": "org_…",
  "projectId": "prj_…",                 ← facultatif, pour le reporting
  "reservationId": "crs_…",             ← facultatif (§ 9)
  "occurredAt": "2026-10-05T10:00:00Z",
  "items": [
    { "meter": "llm.output_tokens", "quantity": 5420, "dimensions": { "provider": "p1", "model": "m1" } },
    { "meter": "sandbox.seconds", "quantity": 42.5 }
  ],
  "metadata": { … }                     ← facultatif, informatif, hors empreinte
}
→ 201 { id, credits, pricingVersion, items, available }
```

- `reservationId` : une réservation **en cours** de la même organisation et de la même source, sinon 422 `UNKNOWN_RESERVATION` ; une réservation réglée, libérée ou échue donne 409 `RESERVATION_CLOSED` (§ 9).
- Unicité sur `(source, id)`, toutes organisations confondues : un producteur émet des ids uniques dans tout l'espace de sa source (UUID, ULID, ou un id d'opération déjà unique). Piège à éviter : `orgA: event-42` puis `orgB: event-42` ; le second a un contenu différent, il est refusé.
- Même id et même contenu → 200 avec le résultat déjà enregistré ; contenu différent → 409 `USAGE_EVENT_CONFLICT`.
- Le contenu se compare sur une empreinte canonique (clés triées, sha256) des champs sémantiques : source, id, organisation, projet, `occurredAt` et les lignes (compteur, quantité, dimensions). Les dimensions y figurent puisqu'elles choisissent le tarif.
- `metadata` est informative, non interprétée et **exclue de l'empreinte**. En cas de renvoi d'un événement existant, la metadata originale est conservée (première écriture gagnante) : un renvoi ne modifie jamais l'événement.
- Un événement est toujours enregistré : la consommation a déjà eu lieu (§ 10).

## 5. Dimensions

- Paires clé/valeur libres sur chaque ligne d'événement (`provider`, `model`, `region`…), sans signification pour Pilo.
- Elles servent à choisir la règle de tarif (§ 6) et au reporting.
- Limites : 10 dimensions par ligne, clés et valeurs courtes, format vérifié.

## 6. Règles de tarif (rating rules)

« Règle de tarif » désigne la conversion d'un usage en crédits ; le **prix** (argent) appartient au catalogue. Une règle convertit un compteur en crédits, éventuellement selon des dimensions :

```text
meter: llm.output_tokens                                 rate: 0.004   priority: 0
meter: llm.output_tokens   provider=p1                   rate: 0.006   priority: 0
meter: llm.output_tokens   provider=p1, model=m1         rate: 0.010   priority: 0
```

Résolution **déterministe** pour une ligne d'événement :

1. Une règle s'applique si son compteur correspond et si **toutes** ses dimensions correspondent à celles de la ligne.
2. Le plus grand nombre de dimensions l'emporte.
3. À égalité, la plus grande `priority` explicite l'emporte.
4. Encore égalité possible pour un même événement → la version de tarif est **invalide** et refusée à la publication (Pilo vérifie toutes les paires de règles concurrentes).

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
- **Limite technique de Pilo**, pas une règle métier : tout montant et tout résultat de calcul sur des montants (coût d'une ligne et d'un événement, solde après une allocation, dette, totaux de consommation) tient dans un entier sûr de micro-crédits, soit environ 9 milliards de crédits ; une quantité d'une ligne d'événement tient dans la même enveloppe (environ 9 milliards d'unités). Au-delà : 422 `CREDIT_LIMIT_EXCEEDED`. Le catalogue garde son domaine numérique générique ; c'est `usage` qui vérifie les **résultats**, pas seulement chaque entrée. Les colonnes sont déjà en `bigint` ; passer les montants en entiers 64 bits de bout en bout lèvera cette limite sans changer le modèle.

## 8. Allocations

Le catalogue définit deux sortes d'allocations (`docs/CATALOG.md` → Allocations). Elles partagent la notion, pas le mécanisme :

### Crédits : allocations consommables (grants)

```text
CreditGrant
- id, organization_id
- origin        catalog (+ id de l'allocation du catalogue) | manual (+ motif)
- amount, remaining
- granted_at, expires_at (null = n'expire pas)
- period_start  (allocations récurrentes)
```

```text
POST /v1/admin/organizations/{id}/credit-grants   { credits, reason, expiresAt? }
```

- Importées depuis le catalogue (abonnement, renouvellement, achat, transition, migration) ou créées par un geste manuel.
- Import **tiré** : à chaque mouvement ou lecture, `usage` lit les allocations de l'organisation par un port (le catalogue applique d'abord son renouvellement paresseux et ses produits par défaut) et importe celles qu'il n'a pas encore, dans l'ordre des périodes. L'import est idempotent par id d'allocation : le catalogue n'a pas à connaître `usage`, et aucune allocation ne se perd si un mouvement échoue.
- Crédits disponibles = Σ `remaining` des allocations non expirées − dette − réservé en cours.
- Une consommation puise d'abord dans les allocations qui **expirent le plus tôt** (sans expiration en dernier). Une allocation expirée écrit une entrée `expiry` au ledger pour son reste.

### Compteurs : quantités incluses, calculées

- Une allocation `meter:<clé>` n'est **pas** un solde : pas de grant, pas de réservation, pas de ledger.
- Son état est **calculé** à la lecture : quantité incluse (définitions actives du catalogue pour la période) − agrégat d'usage du compteur sur la période (§ 15).
- Rien n'est bloqué tant que les quotas sont hors périmètre ; l'excédent servira plus tard au billing.

## 9. Réservations

Avant une opération coûteuse, l'appelant réserve un budget ; Pilo répond atomiquement. Pilo n'estime rien : l'appelant dit combien réserver.

```text
POST /v1/organizations/{organizationId}/credit-reservations
{ "amount": 500, "idempotencyKey": "op_123", "reference"?: "build 42", "expiresAt"?: "…" }
→ 201 { id, status: "PENDING", amount, consumed, held, expiresAt, … }
  200 (même clé, même contenu) · 409 RESERVATION_CONFLICT · 402 INSUFFICIENT_CREDITS { details.available }

GET  /v1/organizations/{organizationId}/credit-reservations/{reservationId}
POST /v1/organizations/{organizationId}/credit-reservations/{reservationId}/settle    → SETTLED
POST /v1/organizations/{organizationId}/credit-reservations/{reservationId}/release   → RELEASED
```

```text
CreditReservation (crs_)
- id, organization_id, source_key, idempotency_key, payload_hash, reference
- amount, consumed        (micro-crédits)
- status                  PENDING | SETTLED | RELEASED | EXPIRED
- expires_at, created_at, closed_at
```

Une réservation est une **autorisation**, pas un mouvement comptable :

```text
Réservation   combien on autorise à engager
Événement     ce qui a réellement été consommé (la vérité)
Règlement     rapproche les deux et libère le reste
```

Invariants :

1. Une réservation n'écrit rien dans le ledger ; sa libération et son expiration non plus.
2. Une réservation en cours réduit la capacité réservable de ce qu'elle retient **encore** : `retenu = max(montant − consommé, 0)` tant qu'elle est `PENDING` et non échue. L'usage déjà enregistré est déduit des crédits par le ledger : il n'est jamais retenu une seconde fois.
3. Une réservation ne modifie jamais le reste des grants et ne possède aucun grant.
4. L'expiration d'un grant (ou une future révocation) n'annule jamais une réservation déjà accordée : l'autorisation tient, le règlement peut alors produire une dette.
5. Le règlement garde l'usage réel, même si les crédits ont changé depuis la réservation. Il est **final** : une réservation réglée, libérée ou échue n'accepte plus de nouvel événement (409 `RESERVATION_CLOSED`) ; le renvoi d'un événement déjà enregistré reste idempotent ; la source rapporte une consommation tardive sans `reservationId`, elle n'est donc jamais perdue.
6. Un dépassement devient une dette, au fil des événements.
7. `reserve` est idempotent par `(source, idempotencyKey)` (même contenu → même réservation) ; `settle` et `release` sont idempotents ; régler une réservation libérée ou échue, ou libérer une réservation réglée, donne 409 `RESERVATION_CLOSED`.
8. Toutes les mutations comptables d'une organisation (réservations, événements, octrois, expirations, et la future révocation) passent sous le même verrou : deux appels concurrents ne réservent jamais les mêmes crédits.

- **Capacité réservable**, définition canonique unique :

```text
retenu      = Σ max(montant − consommé, 0)     réservations PENDING non échues
disponible  = Σ reste des grants utilisables − dette      (net : la dette n'existe que sans crédit utilisable)
capacité    = disponible − retenu + (ALLOW_DEBT ? limite de dette : 0)
```

  La dette n'est soustraite qu'une fois, dans `disponible`. Exemples : 100 crédits, A réserve 80 et consomme 30 sans régler : 70 disponibles, A retient 50, capacité 20 ; A consomme 90 : 10 disponibles, A retient 0, capacité 10.
- Une réservation appartient à la **source** de la clé API qui l'a créée : seule cette source la lit, la règle, la libère ou lui rattache des événements ; les autres reçoivent 404. Les clés d'idempotence sont uniques dans tout l'espace de la source, comme les ids d'événements.
- Les événements portant `reservationId` consomment comme les autres (grants qui expirent en premier, puis dette) et augmentent le `consumed` de la réservation. Le contrôle du statut et le règlement passent sous le même verrou : pas de course entre un événement et un `settle`.
- Durée de vie : `expiresAt` fourni par l'appelant, sinon la durée par défaut de l'instance ; au-delà du maximum de l'instance, 400. `reservation.expiresAt` (l'autorisation n'est plus utilisable) est indépendant de `grant.expiresAt` (ces crédits ne sont plus disponibles).
- Expiration paresseuse, comme le renouvellement : sans job, une réservation échue ne retient plus rien dès la prochaine interaction de l'organisation, passe `EXPIRED` et n'écrit rien au ledger.
- Authentification : clé API liée à une source ; la personne n'a pas besoin d'être identifiée.

## 10. Règlement (settlement)

Deux politiques distinctes :

```text
Politique de réservation   combien peut-on engager ?          (réglage d'instance)
  DENY_OVER_AVAILABLE      réservation ≤ capacité réservable (défaut)
  ALLOW_DEBT(limit)        la capacité inclut la limite de dette

Politique de dépassement   que faire si la consommation réelle dépasse la réservation
                           (ou s'il n'y a pas de réservation) ?
  RECORD_DEBT              toujours enregistrer, l'excédent devient une dette (seule politique)
```

```text
PUT /v1/admin/usage/settings
{ "reservationPolicy": "ALLOW_DEBT", "debtLimit": 200,
  "reservationDefaultTtlSeconds": 3600, "reservationMaxTtlSeconds": 86400 }
```

- `settle` ne prend pas de montant : le consommé est la somme des événements rattachés. Réservé 500, consommé 327 : 327 au ledger, 173 libérés. Réservé 500, consommé 620 : 620 au ledger, le surplus en dette si les crédits manquent.
- **Une consommation déjà arrivée est toujours enregistrée**, même au-delà de la dette autorisée : le ledger représente la réalité. Les limites servent à refuser les **prochaines** réservations, jamais à effacer une consommation.
- La dette est remboursée en priorité par la prochaine allocation.
- D'autres politiques (facturation du dépassement) viendront avec le billing, sans changer ce modèle.

## 11. Ledger

```text
credit_ledger
- id, organization_id
- kind          grant | consumption | expiry | adjustment
- amount (micro-crédits, signé), grant_id, usage_event_id
- created_at
```

- Append-only : rien n'est modifié ni supprimé ; une correction est une entrée `adjustment`.
- Une consommation écrit son coût complet ; la part non couverte est la dette du compte. Invariant : Σ `remaining` des allocations − dette = Σ ledger.
- Chaque mouvement de solde (débit, allocation, expiration) écrit sa ligne dans la même transaction, sous verrou de l'organisation. Les réservations ne sont pas des mouvements de solde (§ 9).

## 12. Renouvellement des allocations

- Les allocations de crédits récurrentes suivent la **cadence de leur définition** dans le catalogue, indépendante de la cadence de facturation ; les quantités incluses de compteurs se calculent sur la même période.
- Renouvellement **paresseux mais déterministe** : chaque interaction pertinente (`GET /v1/organizations/{organizationId}/credits`, crédits côté admin, événement d'usage, octroi manuel) fait avancer les périodes du catalogue, puis importe exactement une fois les allocations manquantes. Le solde est donc toujours juste quand on le lit par l'API ; aucun cron n'est nécessaire à sa correction.
- Pilo ne garantit pas qu'une allocation soit matérialisée **à l'instant** du changement de période sans interaction. Un écran, un export ou un futur webhook qui lirait la base sans passer par les cas d'usage verrait l'état de la dernière interaction. Un job périodique pourra rendre l'état proactif ; il n'est pas nécessaire à la correction.
- L'expiration (`end_of_period`, `never`, durée) vient de la définition ; les gestes manuels choisissent la leur.

## 13. Transitions et allocations

Les transitions de plan et migrations de révision sont décidées par le catalogue (`docs/CATALOG.md` → Transitions, Révisions). Côté usage, une transition ou migration `IMMEDIATE` se traduit par une allocation de **différentiel** (nouvelle allocation − allocation déjà accordée pour la période, si positif), jamais par une remise à zéro : changer de plan ne fabrique pas de crédits.

## 14. Lecture et vérification

```text
GET /v1/organizations/{organizationId}/credits          (session, tout membre)
GET /v1/organizations/{organizationId}/credit-balance   (clé API liée à une source, sans session)
→ { unitName, available, reserved, nextExpiry: { at, amount } | null, debt,
    period: { start, end }, allowance, used,
    included: [ { meter, amount, used, remaining } ] }
```

- `reserved` = ce que retiennent les réservations en cours ; `available` ne les déduit pas.
- `nextExpiry` = la prochaine date où des octrois avec des crédits restants expirent, et ce qu'ils retirent (#215) ; `null` quand rien n'expire.
- `period`, `allowance` = période et allocation de crédits récurrente en cours ; `used` = crédits consommés sur cette période ; `included` = quantités incluses des compteurs. Le plan et son changement programmé se lisent dans le catalogue.
- `credit-balance` (#490) donne la même vue à une tâche de fond de l'application, sans personne connectée : la clé API doit être liée à une source active (`USAGE_SOURCE_FORBIDDEN` sinon), comme pour remonter de l'usage ou réserver. Elle fait avancer les périodes comme toute lecture (§ 12).
- Il n'y a pas de vérification par lecture du solde (sujette aux courses entre requêtes) : l'autorisation d'une opération passe par une **réservation** (§ 9).

## 15. Agrégats

- Pilo agrège la consommation par organisation, compteur, jour et projet, pour la comptabilité et le reporting :

```text
GET /v1/organizations/{organizationId}/usage?from&to&groupBy=day|meter|project   (session, billing.manage)
GET /v1/admin/organizations/{id}/ledger                               (admin)
```

- Le rapport couvre chaque jour UTC touché par `[from, to)`, 366 jours au plus. `groupBy=project` regroupe sous une clé vide les événements sans projet.
- **L'application de quotas est hors périmètre** : pas de moteur de quotas, pas de politique d'entitlements sur l'usage, pas de facturation du dépassement, tant qu'un besoin réel n'est pas décrit. Les agrégats permettront de les ajouter sans changer le modèle.

## Révocation d'un grant (différée)

Un achat remboursé (un pack de crédits, par exemple) pose la réversibilité d'un grant. Ce n'est pas du ressort de l'étape C (réservations et règlement) : la décision est posée ici, l'implémentation viendra avec le billing.

- `usage` devra offrir une primitive générique `RevokeGrant(grantId, amount?)`. Elle ne supprime jamais le grant ni les consommations : elle ajoute des mouvements compensatoires au ledger (`adjustment`). Elle retire d'abord le reste du grant, et le surplus devient une dette.
- Propriété visée : une révocation complète ramène l'état comptable à ce qu'il aurait été sans ce grant, sans effacer l'historique. Seule exception : l'ordre de consommation déjà joué n'est pas rejoué ; des crédits d'autres grants expirés entre-temps ne sont pas recréés.

```text
grant pack              +5000
consommation            -3000      (événements intacts)
révocation complète     -5000      (adjustment)
→ restant 0, dette 3000, Σ ledger = -3000 : l'invariant tient

consommation (dette)     -800
grant pack              +5000      (rembourse la dette : disponible 4200)
révocation complète     -5000
→ restant 0, dette 800 : l'état d'avant l'achat
```

- La **politique** appartient au domaine commercial (billing), jamais à une règle implicite de `usage` : `FULL` (tout le grant ; la part consommée redevient dette), `REMAINING` (le reste seulement ; la consommation passée est productte), `NONE` (geste commercial, crédits conservés). Le comportement comptablement symétrique est `FULL`.
- La traçabilité existe déjà : achat → allocation du catalogue (`purchaseId`) → grant (`origin = catalog`, `allocationId` unique). Le reste d'un pack précis se lit sur son grant, même mêlé à d'autres. Les réservations ne possèdent aucun grant (§ 9) : elles n'empêchent pas cette primitive, et une révocation n'annule pas une réservation déjà accordée.
- Flux cible : remboursement chez le prestataire → billing (politique) → achat `refunded` dans le catalogue → `usage` révoque le grant importé.
- D'ici là, un remboursement coupe les droits de l'achat, mais les crédits du pack déjà importés restent utilisables.

## Débit et sérialisation

- **Non-objectif V1** : la V1 sérialise les mutations comptables d'une organisation (verrou consultatif par organisation, côté catalogue puis côté crédits). Les organisations différentes avancent en parallèle. Le débit par organisation doit être mesuré avant de déclarer l'ingestion adaptée aux workloads à haute fréquence ; aucun seuil n'est contractuel.
- Mesure à la demande, jamais en CI : `pnpm bench:usage` (`BENCHMARK_POOL_MAX` pour la taille du pool). Elle démarre l'API en processus sur le PostgreSQL jetable des tests d'intégration, avec un forfait par défaut et une règle de tarif, et envoie les événements en concurrence.
- Premiers chiffres (poste de développement, PostgreSQL en conteneur, client et API dans le même processus) :

```text
organisations × événements    débit        p95
1 × 10                        50-65 /s     150-190 ms
1 × 50                        ~90 /s       ~550 ms
1 × 100                       ~90 /s       ~1,1 s
10 × 10                       ~145 /s      ~670 ms
```

- Lecture : une organisation plafonne vers 90 événements/s (environ 11 ms par événement sous verrou : import des allocations du catalogue, débit, ledger, agrégat). Dix organisations dépassent ce plafond, donc le verrou n'est pas global. Elles restent bornées par le processus unique : porter le pool de 10 à 20 connexions ne change rien.
- Pistes si un client en a besoin, sans changer le modèle : éviter le passage par le verrou du catalogue quand les allocations de la période sont déjà importées, un endpoint par lots, plusieurs répliques d'API.

## Persistance

```text
usage_meters, usage_sources, usage_pricing_versions (règles jsonb)
usage_events (source, id, organization_id, project_id, reservation_id, occurred_at,
              items valorisés, pricing_version, cost, payload_hash)
usage_daily_aggregates
usage_accounts (organization_id, debt)          ← verrouillé pendant chaque mouvement
credit_grants, credit_reservations, credit_ledger
```

Les tables par organisation ont la RLS forcée, comme le reste.

## Domaines

- `catalog` (`docs/CATALOG.md`) : produits, prix, droits, définitions d'allocations, abonnements, achats, transitions.
- `usage` : compteurs, sources, événements, règles de tarif, allocations, réservations, règlement, ledger, agrégats.
- `usage` lit les allocations du catalogue par un port (`ALLOCATION_SOURCE`) branché dans `apps/api/src/bridges` sur le cas d'usage public `ListOrganizationAllocations` ; l'appartenance de la personne vient de `organizations` ; l'existence des clés API liées aux sources vient de `api-keys`.

## 16. Profil Pilo

Configuration de l'instance Pilo, pas du code (produits et allocations : `docs/CATALOG.md` → Profil Pilo) :

```text
unitName        Acme Token
meters          llm.calls, llm.input_tokens, llm.output_tokens, sandbox.seconds, wall.seconds,
                image.generated (dimensions provider, model)
rating rules    taux à définir par Pilo (coût réel + marge)
source          acme-core : la source d'usage qui fait foi
allocations     crédits mensuels par produit, expirent en fin de période (sans report)
reservation     ALLOW_DEBT, limite de dette configurable
overage         RECORD_DEBT
```

Déroulé d'une opération :

```text
BFF  ── réserve un budget estimé pour l'opération ──▶ Pilo   (402 INSUFFICIENT_CREDITS ou reservationId)
BFF  ── reservationId ──▶ Core
Core ── événements d'usage (source acme-core, reservationId) ──▶ Pilo
BFF ou Core ── settle à la fin de l'opération ──▶ Pilo
```

Les budgets estimés par type d'opération (« un build ≈ 500 crédits ») restent du côté de Pilo : Pilo ne les connaît pas.

## Décisions

1. Découpage catalogue / usage et mécanismes / politiques (ADR-008), et le profil Pilo.
2. Réservations obligatoires pour autoriser une opération (plus de vérification `balance > 0`).
3. Consommation réelle toujours enregistrée ; les limites ne bloquent que les prochaines réservations.
4. Différentiel d'allocation calculé sur ce qui a déjà été accordé pour la période.
5. Ordre de livraison : (A, livré) catalogue minimal (produits, prix, droits, allocations, abonnements et achats attribués par l'admin) ; (B, livré) usage (compteurs, sources, événements, règles de tarif, allocations, ledger) ; (C, livré) réservations et règlement ; (D) billing et prestataires de paiement, seulement quand un client en a besoin.
6. Allocations de crédits tirées du catalogue par `usage` (import idempotent par id d'allocation), plutôt que poussées par le catalogue.
7. La source d'un événement vient de la clé API authentifiée (une clé, une source au plus) ; le champ `source` du corps est déprécié et sera retiré dans un nettoyage d'API distinct, jamais au passage d'une fonctionnalité.
8. Révocation d'un grant (achat remboursé) différée au billing : primitive `RevokeGrant` par mouvements compensatoires, politique `FULL` / `REMAINING` / `NONE` fournie par le domaine commercial.
9. Une réservation est une autorisation hors ledger, attachée à une source et non à des grants ; le règlement s'appuie sur les événements rattachés, jamais sur un montant déclaré.
