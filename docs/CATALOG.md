# Platform — Catalogue : offres, prix, droits et allocations

> Statut : **validé** (ADR-008) ; étape A implémentée (Issue #38, domaine `catalog`). Ce que le client achète et obtient ; ce qu'il consomme est décrit dans `docs/USAGE.md`.

## 1. Principe

Le catalogue est une donnée de l'instance, créée par l'API admin. Quatre concepts indépendants (ADR-008) : **prix** (comment on paie), **droits** (à quoi on a droit), **allocations** (ce qu'on reçoit), **usage** (ce qu'on mesure, dans `USAGE.md`). Une offre peut n'en utiliser qu'une partie.

Les abonnements et les achats existent **sans paiement** : l'API admin les crée aujourd'hui ; un prestataire de paiement les créera plus tard, avec les mêmes objets et les mêmes use cases.

Une instance est la frontière d'un seul produit : pas de niveau `Product` pour l'instant. Les offres sont identifiées de façon à pouvoir être rangées sous un `Product` plus tard sans changer de sens.

## 2. Offres et révisions

```text
Offer
- id, key ("PRO"), name
- kind               plan | add_on
- current_revision   révision proposée aux nouveaux clients
- active

OfferRevision
- id, offer_id, number (1, 2, …)
- entitlements[]     droits accordés (§ 4)
- allocations[]      allocations accordées (§ 5)
- created_at
```

```text
POST  /v1/admin/catalog/offers                          { key, kind, name, entitlements, allocations }  → révision 1
GET   /v1/admin/catalog/offers · PATCH /v1/admin/catalog/offers/{key}   { name, active }
POST  /v1/admin/catalog/offers/{key}/revisions          { entitlements, allocations }  → révision n, courante
POST  /v1/admin/catalog/offers/{key}/revisions/{n}/migrate
      { fromRevisions: [1], effective: "IMMEDIATE" | "NEXT_PERIOD" }
DELETE /v1/admin/catalog/offers/{key}                   (si jamais vendue)
```

- Les droits et allocations d'une offre vivent dans une **révision immuable**. Les modifier crée une nouvelle révision, qui devient la révision courante pour les **nouveaux** abonnements et achats.
- Les abonnements et achats existants **gardent leur révision** : une modification du catalogue ne change jamais rétroactivement les droits des clients.
- Faire passer des clients existants à une nouvelle révision est une **migration explicite** (`migrate`), immédiate ou à la prochaine période, avec les mêmes règles que les transitions (§ 8 : différentiel d'allocation, pas de crédits fabriqués).
- `plan` : l'offre principale d'une organisation ; une organisation a au plus un abonnement de type plan actif.
- `add_on` : s'ajoute à un plan (pack de crédits, places supplémentaires, fonctionnalité à vie), par abonnement ou par achat unique, sans changer de plan.
- Une offre vendue ne peut pas être supprimée, seulement désactivée (plus proposée, abonnements existants conservés).

## 3. Prix

```text
Price
- id, offer_id
- type            recurring | one_time
- amount          entier en unités mineures (2900 = 29,00)
- currency        ISO 4217 (EUR)
- interval        month | year | null (one_time)
- interval_count  1 par défaut (3 + month = trimestriel)
- active
```

```text
POST  /v1/admin/catalog/offers/{key}/prices   { type, amount, currency, interval?, intervalCount? }
PATCH /v1/admin/catalog/prices/{id}           { active }
```

- Une même offre a plusieurs prix (29 €/mois et 290 €/an) sans être dupliquée.
- Un prix est immuable une fois utilisé (on en crée un nouveau, on désactive l'ancien) : un abonnement garde le prix auquel il a été pris.
- Montant et devise sont des données de catalogue, affichables par le front ; aucun paiement n'est implémenté.
- Un prix à 0 est valide (offre gratuite).

## 4. Droits (entitlements)

```text
EntitlementGrant (dans une révision d'offre)
- key       "members.max", "custom_domain", "projects.max"…
- type      boolean | limit
- mode      SET | INCREMENT
- value     true / false | entier | "unlimited"
```

- Les clés sont libres et définies par l'instance ; une clé garde le même type dans tout le catalogue (vérifié à la création d'une révision).
- `SET` fixe une valeur ; `INCREMENT` ajoute à une limite (`INCREMENT` n'existe pas pour un booléen). Exemple : PRO `members.max SET 5`, add-on « Places supplémentaires » `members.max INCREMENT 5`.

Calcul **déterministe** des droits effectifs d'une organisation, à partir de son plan actif et de ses add-ons actifs (abonnements et achats) :

1. Booléen : vrai si au moins un `SET true`, sinon faux.
2. Limite : la plus généreuse des valeurs `SET` (`unlimited` l'emporte), ou 0 sans `SET` ; puis on ajoute tous les `INCREMENT` (une limite `unlimited` le reste).
3. Une clé absente de toutes les offres n'est pas renvoyée.

```text
GET /v1/organizations/{id}/entitlements      (session, tout membre ; ou clé seule)
→ { entitlements: { "members.max": 10, "custom_domain": true, "projects.max": 20 } }
```

- Platform **renvoie** les droits ; il ne les **applique** que sur les ressources qu'il possède, et seulement quand c'est configuré (par exemple `members.max` sur les membres d'organisation). Le backend du client applique les autres (pour Pilo : `projects.max`).
- Les clés que Platform sait appliquer sont documentées et reconnues par l'admin ; les autres sont simplement stockées et renvoyées.
- D'autres modes (par exemple un minimum) pourront s'ajouter sans changer les révisions existantes.

## 5. Allocations

```text
AllocationDefinition (dans une révision d'offre)
- unit         credits | meter:<clé de compteur> ("meter:api.requests")
- amount       10 000
- cadence      once | week | month | year
- expiration   end_of_period | never | after (durée)        (crédits seulement)
```

Les deux unités partagent la **notion** d'allocation, pas le même mécanisme d'exécution (`docs/USAGE.md` → Allocations) :

- `credits` : des crédits **consommables** ajoutés au solde de l'organisation (allocations, réservations, règlement, ledger).
- `meter:<clé>` : une **quantité incluse** d'un compteur (« 100 000 appels inclus par mois »). Aucun solde ni ledger : l'état est **calculé** = quantité incluse − agrégat d'usage du compteur sur la période. Rien n'est bloqué tant que les quotas sont hors périmètre ; l'excédent servira plus tard au billing.
- La cadence des allocations est **indépendante** de la cadence de facturation : un prix annuel peut donner des crédits chaque mois.
- `once` : à l'abonnement ou à l'achat (pack de crédits acheté une fois).

## 6. Abonnements

```text
Subscription
- id, organization_id, offer_id, offer_revision_id, price_id
- status                    active | canceled | ended
- started_at, current_period_start, current_period_end   (cadence du prix)
- pending_change            { offer_id, offer_revision_id, price_id, effective_at } | null
- canceled_at, ends_at
```

```text
POST   /v1/admin/organizations/{id}/subscriptions   { offerKey, priceId, quantity? }
PATCH  /v1/admin/subscriptions/{id}                 { offerKey?, priceId?, quantity?, effective? }
POST   /v1/admin/subscriptions/{id}/cancel          { effective: "IMMEDIATE" | "END_OF_PERIOD" }
GET    /v1/admin/organizations/{id}/commerce        droits, abonnements, achats, allocations en cours
GET    /v1/organizations/{id}/subscriptions         (session, billing.manage)
GET    /v1/organizations/{id}/allocations           (session, billing.manage)
```

- `quantity` (1 par défaut, add-ons seulement) multiplie les `INCREMENT` et les allocations : un pack de 5 places souscrit 2 fois donne +10.
- La période de l'abonnement suit l'**intervalle du prix** ; les allocations suivent leur propre cadence, ancrée sur le début de l'abonnement.
- Une organisation sans abonnement de type plan reçoit le **plan par défaut** de l'instance (réglage), s'il est configuré.
- Renouvellement paresseux à la lecture, complété par un job périodique ; idempotent.

## 7. Achats uniques

```text
Purchase
- id, organization_id, offer_id, offer_revision_id, price_id
- status          completed | refunded
- purchased_at
```

```text
POST /v1/admin/organizations/{id}/purchases   { offerKey, priceId, quantity? }
POST /v1/admin/purchases/{id}/refund
GET  /v1/organizations/{id}/purchases         (session, billing.manage)
```

- Un achat accorde ses droits **sans fin** et ses allocations `once` (ses allocations récurrentes ne s'appliquent pas) ; aucun abonnement n'est créé.
- Une migration de révision `NEXT_PERIOD` ne concerne que les abonnements : un achat n'a pas de période et ne migre qu'avec `IMMEDIATE`.
- Un remboursement retire les droits ; les crédits déjà consommés restent consommés (le ledger représente la réalité).

## 8. Transitions de plan

```text
effective   IMMEDIATE | NEXT_PERIOD
Politiques d'instance : upgradePolicy, downgradePolicy (utilisées quand effective est absent)
```

- Upgrade ou downgrade se jugent sur l'allocation de crédits (ou, à défaut, le prix ramené au mois) ; l'instance choisit les politiques.
- **`IMMEDIATE`** : la période d'allocation en cours est **conservée** ; on accorde le **différentiel** = allocation de la nouvelle offre − allocation déjà accordée pour la période, s'il est positif. Exemple : 10 000 accordés, 8 000 consommés, passage à 25 000 → +15 000, reste 17 000 ; l'organisation a disposé de 25 000 sur la période.
- **`NEXT_PERIOD`** : le changement est programmé (`pending_change`, `effective_at` = fin de période) ; un nouveau changement remplace celui programmé.
- Propriété garantie : **changer de plan ne fabrique pas de crédits**. Le différentiel se calcule sur ce qui a déjà été accordé pour la période, donc un aller-retour ne rapporte rien.
- Les droits changent à `effective_at`. Aucun prorata financier : c'est l'affaire du billing.

## 9. Réglages et vocabulaire

```text
GET/PUT /v1/admin/catalog/settings   { defaultPlan, upgradePolicy, downgradePolicy }
```

- **Prix** = argent, ici. La conversion d'un usage en crédits s'appelle une **règle de tarif** (rating rule), dans `USAGE.md`. Les deux ne se mélangent pas.

## 10. Critères d'acceptation (ADR-008)

| Cas | Avec ce modèle |
| --- | --- |
| SaaS à 19 €/mois sans usage | offre `plan`, prix récurrent mensuel, droits ; aucun compteur, aucun solde |
| Offre à 199 € une fois | offre, prix `one_time`, achat ; aucun abonnement |
| PRO à 29 €/mois ou 290 €/an | une offre, deux prix |
| Pack de crédits, places, fonctionnalité à vie | offres `add_on` achetées ou souscrites à part, sans changer de plan |

## Persistance et domaine

```text
catalog_offers, catalog_offer_revisions, catalog_prices, catalog_settings
subscriptions (+ changement programmé), purchases
catalog_allocations      allocations accordées par période (abonnement, renouvellement, transition, achat)
```

Domaine `catalog`. Il enregistre les allocations accordées (abonnement, renouvellement, achat, transition) ; l'étape B les publiera vers `usage` par un port branché dans `apps/api/src/bridges`. Il répond aux droits effectifs. L'appartenance des personnes vient de `organizations`.

- Abonnements, achats et allocations sont propres à chaque organisation (RLS forcée). Les opérations admin qui traversent les organisations (retrouver l'organisation d'un abonnement, migration de révision, savoir si une offre a été vendue) passent par un contexte explicite `crossTenant`.
- Les changements d'une organisation sont sérialisés par un verrou sur l'organisation ; le renouvellement paresseux est idempotent.

## Étape A : périmètre et démonstration

Périmètre ferme de la première implémentation : offres et révisions, prix (données), droits et leur calcul, définitions d'allocations, abonnements et achats attribués par l'admin, transitions et migrations de révision. **Pas** de prestataire de paiement, de facturation, de dépassement en argent, ni de moteur de quotas. Les allocations de crédits ne deviennent des soldes qu'avec l'étape B (`usage`) ; l'étape A les décrit.

Scénarios qui doivent passer (tests d'intégration) :

```text
1. L'admin crée PRO (révision 1) : 29 €/mois et 290 €/an, projects.max = 20, custom_domain,
   10 000 crédits/mois. Il attribue PRO à org_X :
   → abonnement créé, droits effectifs calculés, allocation décrite, aucun paiement.

2. L'admin crée LIFETIME : 199 € une fois. Il l'attribue à org_Y :
   → achat, droits actifs, aucun abonnement.

3. L'admin crée l'add-on « Places supplémentaires » (members.max INCREMENT 5) et l'attribue
   à org_X : → members.max = plan + 5, sans changer de plan.

4. L'admin publie PRO révision 2 (20 000 crédits) : org_X garde la révision 1 ;
   une migration NEXT_PERIOD la fait passer à la révision 2 à la fin de sa période.
```

## Profil Pilo (exemple)

```text
FREE   plan   0 EUR / mois                 allocation 500 crédits / mois, expire en fin de période
PRO    plan   29 EUR / mois                droits projects.max = 20, custom_domain ;
                                           allocation 10 000 crédits / mois, expire en fin de période
TEAM   plan   prix et droits à définir     allocation à définir
plan par défaut FREE ; upgrade IMMEDIATE ; downgrade NEXT_PERIOD
```

Montants indicatifs : les prix, droits et allocations réels sont une décision commerciale de Pilo.
