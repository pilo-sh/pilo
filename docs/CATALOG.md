# Platform — Catalogue : offres, prix, droits et allocations

> Statut : **proposition** (Issue #7, ADR-008), à valider avant implémentation. Ce que le client achète et obtient ; ce qu'il consomme est décrit dans `docs/USAGE.md`.

## 1. Principe

Le catalogue est une donnée de l'instance, créée par l'API admin. Quatre concepts indépendants (ADR-008) : **prix** (comment on paie), **droits** (à quoi on a droit), **allocations** (ce qu'on reçoit), **usage** (ce qu'on mesure, dans `USAGE.md`). Une offre peut n'en utiliser qu'une partie.

Les abonnements et les achats existent **sans paiement** : l'API admin les crée aujourd'hui ; un prestataire de paiement les créera plus tard, avec les mêmes objets et les mêmes use cases.

Une instance est la frontière d'un seul produit : pas de niveau `Product` pour l'instant. Les offres sont identifiées de façon à pouvoir être rangées sous un `Product` plus tard sans changer de sens.

## 2. Offres

```text
Offer
- id, key ("PRO"), name
- kind      plan | add_on
- active
```

```text
POST /v1/admin/catalog/offers     { key, kind, name, entitlements, allocations }
GET  /v1/admin/catalog/offers · PATCH /v1/admin/catalog/offers/{key} · DELETE (si jamais vendue)
```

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
EntitlementDefinition (dans l'offre)
- key       "members.max", "custom_domain", "projects.max"…
- type      boolean | limit | unlimited
- value     true | 20 | null
```

- Les clés sont libres et définies par l'instance.
- Droits effectifs d'une organisation = combinaison des droits de son plan actif et de ses add-ons actifs : un booléen vrai l'emporte, les limites s'additionnent (places supplémentaires), `unlimited` l'emporte sur une limite.

```text
GET /v1/organizations/{id}/entitlements      (session, tout membre ; ou clé seule)
→ { entitlements: { "members.max": 5, "custom_domain": true, "projects.max": 20 } }
```

- Platform **renvoie** les droits ; il ne les **applique** que sur les ressources qu'il possède, et seulement quand c'est configuré (par exemple `members.max` sur les membres d'organisation). Le backend du client applique les autres (pour Pilo : `projects.max`).
- Les clés que Platform sait appliquer sont documentées et reconnues par l'admin ; les autres sont simplement stockées et renvoyées.

## 5. Allocations

```text
AllocationDefinition (dans l'offre)
- unit         credits | <clé de compteur> ("api.requests")
- amount       10 000
- cadence      once | week | month | year
- expiration   end_of_period | never | after (durée)
```

- `credits` : ajoute des crédits consommables au solde de l'organisation (ledger, `USAGE.md`).
- `<compteur>` : une quantité incluse d'un compteur (« 100 000 appels inclus par mois »), sans passer par des crédits.
- Les deux partagent le mécanisme d'allocation (`USAGE.md` → Allocations), mais restent des comportements distincts : un solde de crédits consommable d'un côté, une quantité incluse d'un compteur de l'autre.
- La cadence des allocations est **indépendante** de la cadence de facturation : un prix annuel peut donner des crédits chaque mois.
- `once` : à l'abonnement ou à l'achat (pack de crédits acheté une fois).

## 6. Abonnements

```text
Subscription
- id, organization_id, offer_id, price_id
- status                    active | canceled | ended
- started_at, current_period_start, current_period_end   (cadence du prix)
- pending_change            { offer_id, price_id, effective_at } | null
- canceled_at, ends_at
```

```text
POST   /v1/admin/organizations/{id}/subscriptions   { offer, price, effective? }
PATCH  /v1/admin/subscriptions/{id}                 { offer?, price?, effective? }
DELETE /v1/admin/subscriptions/{id}                 { effective?: "IMMEDIATE" | "END_OF_PERIOD" }
GET    /v1/organizations/{id}/subscriptions         (session, billing.manage)
```

- La période de l'abonnement suit l'**intervalle du prix** ; les allocations suivent leur propre cadence.
- Une organisation sans abonnement de type plan reçoit le **plan par défaut** de l'instance (réglage), s'il est configuré.
- Renouvellement paresseux à la lecture, complété par un job périodique ; idempotent.

## 7. Achats uniques

```text
Purchase
- id, organization_id, offer_id, price_id
- status          completed | refunded
- purchased_at
```

```text
POST /v1/admin/organizations/{id}/purchases   { offer, price }
GET  /v1/organizations/{id}/purchases         (session, billing.manage)
```

- Un achat accorde ses droits **sans fin** et ses allocations `once` ; aucun abonnement n'est créé.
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
catalog_offers, catalog_prices, catalog_settings
subscriptions (+ changement programmé), purchases
```

Domaine `catalog`. Il publie les allocations accordées (abonnement, renouvellement, achat, transition) vers `usage` par un port branché dans `apps/api/src/bridges`, et répond aux droits effectifs. Les membres viennent de `organizations`.

## Profil Pilo (exemple)

```text
FREE   plan   0 EUR / mois                 allocation 500 crédits / mois, expire en fin de période
PRO    plan   29 EUR / mois                droits projects.max = 20, custom_domain ;
                                           allocation 10 000 crédits / mois, expire en fin de période
TEAM   plan   prix et droits à définir     allocation à définir
plan par défaut FREE ; upgrade IMMEDIATE ; downgrade NEXT_PERIOD
```

Montants indicatifs : les prix, droits et allocations réels sont une décision commerciale de Pilo.
