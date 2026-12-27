# Pilo — Billing : paiement des produits

> Statut : **conception validée** (Issue #44, ADR-009) ; **D1 implémentée** (Issue #46) : configuration du prestataire, réglages, correspondances de prix vérifiées, inbox de webhooks ; **D2 implémentée** (Issue #48) : checkout unique jusqu'à l'achat et aux crédits ; **D3 implémentée** (Issue #51) : abonnements payés, renouvellements confirmés, échecs et grâce, annulation ; **D4 implémentée** (Issue #55) : changements de produit, de prix ou de quantité ; **D5 implémentée** (Issue #57) : portail client du prestataire ; **publication du catalogue et gestion de la taxe** (Issue #437, ADR-023). Ce que l'organisation possède est décrit dans `docs/CATALOG.md`, ce qu'elle consomme dans `docs/USAGE.md`. Ce document décrit comment elle paie.

**Billing est une capacité de chaque instance Pilo. L'instance choisit et configure son propre prestataire de paiement. Pilo, ni comme logiciel ni comme offre hébergée, n'est jamais intermédiaire financier entre le SaaS et ses clients (ADR-009, ADR-016).**

```text
Opérateur                 déploie l'instance : le développeur lui-même, ou l'offre hébergée de Pilo
        │
        ▼
Instance Pilo             Catalog · Usage · Billing : exécute le billing du SaaS
        │
        ▼
Prestataire du SaaS       son compte marchand, son contrat, ses paiements, remboursements, factures, fiscalité
```

- Le SaaS possède son contrat avec le prestataire, son compte marchand, ses paiements, ses remboursements, ses factures et, selon le prestataire, sa fiscalité. Pilo fournit le logiciel qui les orchestre, pas un service de paiement centralisé.
- Pilo branche son compte Stripe sur son instance ; un autre client peut brancher son compte Paddle sur la sienne. Les paiements ne transitent jamais par Pilo ni par l'opérateur de l'instance : ils vont du client final au compte du SaaS chez son prestataire.
- Les webhooks arrivent sur l'instance du SaaS (`https://api.<instance>…/v1/billing/webhooks/stripe/<clé>`), jamais sur un service central de Pilo.

## 1. Principe

```text
Prestataire (Stripe…)    exécute les paiements
        │ webhooks vérifiés
        ▼
Billing                  la relation financière : comptes, checkouts, abonnements payés, paiements, remboursements
        │ cas d'usage publics, après un état financier confirmé
        ▼
Catalog                  ce que l'organisation possède : abonnements, achats, droits, allocations
        │ allocations
        ▼
Usage                    ce qu'elle consomme : crédits, ledger
```

- **Billing est un domaine à part entière**, même petit. Le prestataire parle de `checkout_session`, `invoice`, `payment_intent`, retries, refunds, disputes ; le catalogue n'en connaît rien.
- **Un abonnement chez le prestataire n'est pas un abonnement du catalogue** : ils sont liés, pas confondus.
- **Le prestataire ne crée jamais de droits.** Le catalogue ne change qu'après un état financier confirmé, par ses cas d'usage publics.
- **Le catalogue reste la source de vérité commerciale** (produits, prix, droits) ; billing garde les correspondances avec le prestataire.
- Pilo fournit les mécanismes ; chaque instance choisit ses politiques (échec de paiement, annulation, URLs de retour).

## 2. Modes de prestataire

```text
PAYMENT_PROCESSOR     le SaaS est le vendeur légal ; le prestataire traite les paiements
                      (Stripe classique, y compris avec ses outils de taxe et de facturation)
MERCHANT_OF_RECORD    le prestataire est le vendeur légal ; il porte taxes, factures et conformité
                      (Paddle, Lemon Squeezy…)
```

- **Le prestataire est un choix de l'instance** (`provider = stripe`, `paddle`…) parmi les adapters que Pilo fournit. Le mode découle de la configuration : `MERCHANT_OF_RECORD` quand sa gestion de la taxe fait du prestataire le vendeur (§ 5.13, ADR-023), `PAYMENT_PROCESSOR` sinon. « TVA calculée par Stripe » (`provider_tax`) ne fait pas de Stripe un merchant of record.
- Premier adapter : **Stripe**, choisi par Pilo : `PAYMENT_PROCESSOR` par défaut, `MERCHANT_OF_RECORD` avec Stripe Managed Payments. Le modèle ne prétend pas que les deux sont équivalents.

## 3. Objets du domaine

```text
ProviderConfiguration      (le compte du SaaS chez son prestataire)
- id (bpc_), key           clé choisie par le SaaS : adresse la configuration dans l'URL de ses webhooks
- provider                 stripe | … (adapters fournis par Pilo)
- active                   pour les nouveaux paiements ; une seule à la fois
- mode                     PAYMENT_PROCESSOR, ou MERCHANT_OF_RECORD selon taxHandling
- taxHandling              none | provider_tax | merchant_of_record (none par défaut, § 5.13)
- priceTaxBehavior         exclusive | inclusive ; null avec none
- credentials              secret API, secret de signature des webhooks : jamais renvoyés ; chiffrés dans Pilo
                           avec ENCRYPTION_KEY (ADR-016)

BillingSettings            (politiques de l'instance)
- checkout URLs            successUrlTemplate, cancelUrlTemplate, portalReturnUrlTemplate
- checkoutLinkUrlTemplate  où pointe un lien de paiement dans l'app du SaaS ; contient {token}
- gracePeriodDays          jours de grâce après un renouvellement échoué ; ensuite l'abonnement payé se termine
- refundPolicy             FULL_REFUND_REFUNDS_PURCHASE | RECORD_ONLY
- cancellationTiming       END_OF_PERIOD | IMMEDIATE      (par défaut END_OF_PERIOD)
- oneTimePurchaseInvoices  un achat unique payé reçoit une facture du prestataire, listée par le portail client
                           (false par défaut : Stripe facture ces factures au tarif Invoicing). Exige invoiceIssuer.
                           Jamais en merchant_of_record : le prestataire est le vendeur et émet les siennes (#509)
- invoiceIssuer            le vendeur imprimé en pied de ces factures, une ligne chacun : legalName, address,
                           taxId (imprimé tel quel, avec son libellé), legalNotice (SIREN, capital, mentions…) ;
                           Stripe y imprime aussi le nom et l'adresse publics du compte

BillingCustomer            (un client final du SaaS : une par organisation qui a payé ou commencé à payer)
- id (bcu_), organization_id, provider_configuration_id, external_customer_id, email de facturation
- unique (organization_id, provider_configuration_id)

PriceMapping               catalog_price_id, provider_configuration_id, external_price_id
                           origin (CREATED par Pilo | MANUAL par l'admin), tax_behavior du prix du prestataire
                           unique (catalog_price_id, provider_configuration_id)

ProviderProduct            catalog_product_id, provider_configuration_id, external_product_id
                           les produits que Pilo a créés chez le prestataire, et eux seuls (§ 5.12)

ProductTaxCode             provider, catalog_product_id | null (le défaut de l'application), tax_code

Checkout                   id (chk_), organization_id, catalog_price_id, quantity, mode (payment | subscription),
                           external_session_id, status (OPEN | COMPLETED | EXPIRED), created_by (account)

BillingSubscription        id (bsb_), checkout_id (unique), provider_configuration_id, external_subscription_id,
                           catalog_subscription_id, status (ACTIVE | PAST_DUE | ENDED),
                           current_period_start, current_period_end (dernière période payée), cancel_at_period_end,
                           end_reason (USER_CANCELLED | PAYMENT_FAILURE | PROVIDER_CANCELLED), ended_at

BillingScheduledAction     id (bsa_), billing_subscription_id, type (PAYMENT_GRACE_EXPIRED), execute_at,
                           status (PENDING | DONE | CANCELLED), deduplication_key (unique)

Payment                    id (pay_), billing_customer_id, external_payment_id, amount, currency,
                           status (SUCCEEDED | FAILED | REFUNDED | PARTIALLY_REFUNDED),
                           checkout_id | billing_subscription_id, catalog_purchase_id

WebhookEvent               provider, external_event_id (unique), type, received_at, processed_at,
                           status (RECEIVED | PROCESSED | IGNORED | FAILED), attempts, last_error
```

- Deux sortes de comptes, jamais confondues : la **configuration de l'instance** (le compte du SaaS chez son prestataire) et le **client de facturation** (un client final du SaaS).
- **Active ≠ opérationnelle.** « Active » désigne la configuration des **nouveaux** paiements. Une configuration que le SaaS a quittée reste **opérationnelle** pour ses obligations existantes : renouvellements, échecs, annulations, remboursements et retries de webhooks de ses clients, pendant des mois. Elle n'est jamais inutilisable du seul fait de ne plus être active ; un retrait explicite (plus aucune obligation) viendra quand le besoin se présentera.
- Aucun identifiant du prestataire sur `Organization`, `Price` ou `Subscription` du catalogue : les correspondances vivent dans billing. Un autre adapter pourra associer le même prix autrement.
- Clients et correspondances sont rattachés à une **configuration**, pas à un nom de prestataire : passer d'un compte Stripe A à un compte B, ou à Paddle, garde l'historique sans migration pénible.
- Les identifiants non secrets (compte, client, prix chez le prestataire) restent en clair ; seuls les secrets sont chiffrés.

## 4. Correspondance des prix

```text
PUT    /v1/admin/billing/prices/{catalogPriceId}   { externalPriceId }
DELETE /v1/admin/billing/prices/{catalogPriceId}
GET    /v1/admin/billing/prices
```

- L'admin associe un prix du catalogue à un prix déjà créé chez le prestataire, pour la configuration active. L'adapter **vérifie** chez le prestataire : type (récurrent / unique), devise, montant, intervalle, nombre d'intervalles, prix actif. Au moindre écart (catalogue 29 EUR/mois, prestataire 39 USD/an), refus. Le catalogue reste la déclaration commerciale du SaaS : la correspondance ne crée jamais une seconde réalité.
- Un prix sans correspondance ne peut pas être payé (`PRICE_NOT_PAYABLE`) ; il reste attribuable par l'admin.
- Ou bien Pilo **publie** le prix du catalogue : il crée lui-même le produit et le prix chez le prestataire, puis enregistre la correspondance par la même vérification (§ 5.12). Chaque correspondance dit qui a fait le prix du prestataire (`origin` : `CREATED` par Pilo, `MANUAL` par l'admin) et ce que ce prix dit de la taxe (`taxBehavior`).
- Avec une gestion de la taxe (§ 5.13), le prix du prestataire doit aussi porter le comportement de taxe de la configuration, sinon `422 PRICE_TAX_BEHAVIOR_MISMATCH` (`details.expected`, `details.actual`).

## 5. Parcours

### 5.1 Achat unique (pack de crédits) — D2

```text
BFF ── POST /v1/organizations/{organizationId}/checkouts { priceId, quantity?, promotionCode? } ──▶ Billing     (session, billing.manage)
          vérifie le prix du catalogue, le produit, sa révision, la correspondance, le groupe
          crée BillingCheckout PENDING (instantané de la vente), puis la session chez le prestataire
     ◀── { id, url } ── le front redirige                     [aucun droit ici, ni au retour]
Prestataire ── webhook ──▶ inbox ──▶ worker
          relit la session exacte chez le prestataire de CETTE configuration
          vérifie montant et devise contre l'instantané ; converge vers PENDING | PAID | FAILED | EXPIRED
          seule la transition vers PAID agit :
          BillingPurchase (une fois) ──▶ achat du catalogue (révision de l'instantané) ──▶ allocation
Usage ── import paresseux à la prochaine interaction ──▶ +5 000 crédits
```

Invariants :

1. **Aucun droit depuis le navigateur** : ni la réponse du checkout ni l'URL de retour n'accordent quoi que ce soit ; seul un paiement confirmé chez le prestataire, traité par le worker, crée l'achat.
2. **Un checkout terminé n'est pas un checkout payé** : la session relue doit être payée (un moyen de paiement asynchrone peut terminer la session avant le paiement).
3. **L'intention commerciale ne vient jamais du client** : le navigateur donne un prix du catalogue (et une quantité) ; Pilo résout le produit, la révision, la correspondance et le montant. Jamais de prix du prestataire, de montant ni de crédits envoyés par le client.
4. **Instantané de la vente** : le checkout retient prix et révision du catalogue, montant, devise, configuration et prix du prestataire. Un prix modifié entre le checkout et le paiement ne change pas ce qui a été vendu.
5. **Deux niveaux d'idempotence** : le webhook (configuration, événement) ; le métier, avec un `BillingCheckout` unique par (configuration, session du prestataire) et un `BillingPurchase` unique par checkout, par (configuration, paiement du prestataire) et par achat du catalogue. Plusieurs événements sur un même paiement créent au plus un achat ; deux checkouts réellement payés sont deux achats.
6. **Achat du catalogue idempotent** par une référence (l'id du `BillingPurchase`) : un crash entre l'achat et son enregistrement côté billing ne crée pas de second achat au rejeu.
7. **Pas de transaction imbriquée** : billing enregistre le paiement dans sa transaction, la valide, puis appelle le catalogue (qui a la sienne), puis enregistre l'id de l'achat. Jamais une seconde connexion sous un verrou.
8. **Le checkout utilise la configuration active** ; ses événements sont traités avec la configuration qui l'a créé, active ou non.
9. Un montant ou une devise relus différents de l'instantané : rien n'est accordé, l'événement passe `FAILED` dans l'inbox pour l'admin.

- Les URLs de retour viennent des modèles de l'instance (`{checkoutId}` remplacé), jamais du client : pas de redirection ouverte. Sans modèles configurés, pas de checkout.
- La page de retour peut lire `GET /v1/organizations/{organizationId}/checkouts/{checkoutId}` pour afficher « paiement en cours » jusqu'à `PAID`.
- La liste Ventes des checkouts (`GET /v1/admin/sales/checkouts`) montre chaque checkout de l'instance, du plus récent au plus ancien. Elle comprend ceux qui n'ont jamais été payés et que le catalogue ne voit pas : `PENDING` (encore payable), `FAILED` (session non ouverte), `EXPIRED`. Elle donne les comptes par statut pour la même recherche d'organisations, l'organisation (nom, e-mail du propriétaire), la session et le paiement du prestataire, mais jamais l'URL de paiement. Chaque checkout porte l'intervalle de facturation figé avec la vente (`interval`, `intervalCount` ; null pour un achat unique). Les filtres `from` / `to` et l'export CSV (`GET /v1/admin/sales/checkouts/export`, jamais l'URL de paiement) sont ceux des listes du catalogue (docs/CATALOG.md).
- Le client du prestataire (`BillingCustomer`) est créé au premier checkout de l'organisation, puis réutilisé.
- Un prix unique ouvre un checkout `payment`, un prix récurrent un checkout `subscription` (§ 5.2). Un prix sans correspondance (`PRICE_NOT_MAPPED`), non vendable (`NOT_SELLABLE`) ou dont le groupe `SINGLE` est déjà occupé (`GROUP_ALREADY_ACTIVE`) est refusé avant tout appel au prestataire.
- Les noms d'événements du prestataire ne sortent pas de l'adapter : il les traduit en types Pilo (`CHECKOUT_UPDATED`, `CHECKOUT_PAYMENT_FAILED`, `SUBSCRIPTION_UPDATED`), stockés dans l'inbox ; les gestionnaires du worker sont indexés sur ces types.
- Le worker enregistre l'achat dans le catalogue par un module minimal (`CatalogWorkerModule`) et un bridge de `apps/worker` : il n'embarque pas tout le catalogue.

### 5.2 Souscription — D3

Deux objets distincts : l'abonnement de **billing** (la relation financière) et celui du **catalogue** (le droit commercial effectif). **Billing est l'horloge** des abonnements payés : le catalogue n'applique que les périodes que billing confirme.

```text
POST /v1/organizations/{organizationId}/checkouts { priceId: <prix récurrent> }   → checkout mode subscription
paiement en attente, retour navigateur   → rien : aucun abonnement, aucun droit
paiement confirmé (relu chez le prestataire)
                                         → BillingSubscription ACTIVE, période du prestataire
                                         → abonnement du catalogue géré par billing (management BILLING)
renouvellement payé (relu)               → billing avance sa période → le catalogue avance la sienne, une fois
période ouverte, pas encore encaissée    → rien ne bouge (Stripe ouvre la période avec une facture en brouillon,
                                           puis la finalise et la prélève : currentPeriodPaid, protocole v1)
```

- **Abonnement du catalogue géré par billing** (`management: BILLING`, changement additif ; `AUTONOMOUS` pour les autres) : il reçoit les allocations de sa période payée à mesure que le temps passe, mais sa période n'avance que lorsque billing confirme la suivante, jamais parce que sa date est arrivée. Pas de crédits du mois suivant sans paiement, pas deux horloges concurrentes. Les abonnements attribués par l'admin et gratuits gardent leur renouvellement paresseux autonome.
- Chaque effet est idempotent par référence opaque (l'id de l'abonnement de billing) : démarrer, avancer jusqu'à une fin de période, terminer. Un événement rejoué ou reçu dans le désordre converge vers le même état.
- L'admin ne modifie ni n'annule un abonnement géré par billing (`409 SUBSCRIPTION_BILLING_MANAGED`) : tout passe par le prestataire d'abord (§ 5.4, § 5.5).
- Produit d'un groupe `SINGLE` : si l'organisation a le produit par défaut du groupe (non géré), le paiement le **remplace** ; si elle a déjà un produit payé du groupe, le checkout est refusé (`GROUP_ALREADY_ACTIVE`) : on passe par un changement (§ 5.5).

### 5.3 Échec de paiement — D3

```text
renouvellement échoué (relu)   → BillingSubscription PAST_DUE ; le catalogue reste inchangé (grâce)
                               → action planifiée PAYMENT_GRACE_EXPIRED à fin de période payée + gracePeriodDays
paiement récupéré avant        → ACTIVE, la période avance ; l'action devient CANCELLED (sans effet si elle se réveille)
grâce expirée                  → relire le prestataire : récupéré ou terminé entre-temps ? sinon
                               → lui demander de terminer l'abonnement → sa réponse confirmée
                               → BillingSubscription ENDED (PAYMENT_FAILURE) → l'abonnement du catalogue se termine
                               → le catalogue choisit seul son repli (produit par défaut du groupe)
```

- Un premier échec ne retire rien : le prestataire réessaie (recouvrement) ; les droits restent.
- Pendant la grâce, aucune allocation de la période impayée n'est accordée (l'abonnement géré n'avance pas).
- **L'action planifiée est la vérité métier** ; le job pg-boss différé (`startAfter`, `singletonKey`) ne fait que la réveiller. Une action déjà `DONE` ou `CANCELLED` ne fait rien : un job en retard, rejoué ou arrivé après une récupération est sans effet. Une seule action par période échouée (clé de déduplication).
- Billing ne décide pas d'un repli : il termine l'abonnement, et les règles du groupe du catalogue (produit par défaut) décident de la suite. Il n'y a donc pas de politique `CANCEL` / `DOWNGRADE_TO_DEFAULT` : elles auraient le même effet.
- `SUSPEND` (droits coupés, abonnement conservé) attend qu'un SaaS en ait besoin : il soulève trop de questions (droits, allocations, add-ons, paiement tardif) pour un état du catalogue créé seulement pour résoudre un problème de billing.

### 5.4 Annulation — D3

```text
POST /v1/organizations/{organizationId}/billing/subscriptions/{subscriptionId}/cancel { atPeriodEnd? }   → 202
POST /v1/organizations/{organizationId}/billing/subscriptions/{subscriptionId}/resume                   → 202
```

- **Reprise (#520)** : une résiliation en fin de période se défait tant que la période court. Même chemin, prestataire d'abord (`cancel_at_period_end: false`), puis le worker relit ; `400` si l'abonnement n'est pas en fin programmée ou s'il est terminé. La reprise depuis le portail suit la convergence. Dans les deux cas, `subscription.resumed` part. Le journal de revenus garde l'entrée `SUBSCRIPTION_CANCELED` de la demande : le compteur « annulations » des analytics compte les demandes, pas les départs (le churn reste `SUBSCRIPTION_ENDED`).

- Demandée par un membre ayant `billing.manage` (ou depuis le portail du prestataire, D5). Billing la demande **d'abord** au prestataire, à la fin de la période payée par défaut (`cancellationTiming`, ou `atPeriodEnd` explicite), puis le worker relit son état.
- `202` : acceptée, pas encore effective. Les droits restent jusqu'à ce que le prestataire confirme la fin ; alors billing passe `ENDED` (`USER_CANCELLED`) et le catalogue termine son abonnement.
- Jamais l'inverse : le catalogue ne change pas tant que le prestataire n'a pas confirmé. Une fin décidée chez le prestataire (tableau de bord) suit le même chemin (`PROVIDER_CANCELLED`).
- Le motif de fin (`USER_CANCELLED`, `PAYMENT_FAILURE`, `PROVIDER_CANCELLED`) sert l'audit ; il ne change pas ce que fait le catalogue.

### 5.5 Changement de produit, de prix ou de quantité — D4

```text
POST /v1/organizations/{organizationId}/billing/subscriptions/{subscriptionId}/change { priceId, quantity?, effective? }   → 202
```

Même principe que l'annulation : **le prestataire d'abord, le catalogue suit ce que le prestataire facture**.

```text
1. billing.manage ; abonnement ACTIVE et sans fin demandée        sinon 422 CHANGE_NOT_ALLOWED (PAST_DUE, ENDING)
2. le catalogue dit si et comment (PrepareBillingChange)          même produit ou produit du même groupe SINGLE, vendable,
                                                                  différente du plan actuel ; montée ou descente ;
                                                                  moment par défaut : upgradeTiming / downgradeTiming
3. prix associé dans la configuration de l'abonnement             sinon PRICE_NOT_MAPPED
4. billing note le changement demandé (révision vendue, prix, quantité, moment), le demande au prestataire,
   puis planifie une synchronisation
   IMMEDIATE    prorata facturé tout de suite ; appliqué seulement si cette facture est payée
                (Stripe : payment_behavior pending_if_incomplete)
   NEXT_PERIOD  programmé à la fin de la période payée (Stripe : subscription schedule) ; rien ne change avant
5. le worker relit l'abonnement (prix et quantité facturés) et converge
   changé dans la période       → changement IMMEDIATE au catalogue (différentiel d'allocations)
   changé au renouvellement     → le catalogue avance à la nouvelle période avec le nouveau plan (pas de différentiel)
```

- La révision appliquée est celle vendue au moment de la demande quand le prestataire facture ce qui a été demandé ; sinon (tableau de bord du prestataire, portail en D5), la révision courante du produit du prix. Un changement fait ailleurs converge donc de la même façon.
- Un prix facturé sans correspondance échoue visiblement dans l'inbox (`FAILED`), puis réussit au retry une fois le prix associé.
- La réponse (`202`) expose `pendingChange` jusqu'à ce que le prestataire applique le changement ; une facture de prorata impayée ne change rien, et la demande s'éteint au renouvellement suivant.
- Le prorata financier appartient au prestataire ; le différentiel de crédits au catalogue. Aucun des deux ne calcule l'autre.
- Si le prestataire refuse ou échoue, le catalogue ne change pas. L'admin ne modifie toujours pas un abonnement payé directement (`409 SUBSCRIPTION_BILLING_MANAGED`).
- Hors périmètre : annuler un changement programmé.

### 5.6 Remboursement

- Billing **observe tous les remboursements** confirmés (émis depuis l'admin ou le tableau de bord du prestataire), intégraux ou partiels, et les enregistre sur le `Payment`.
- Un remboursement financier n'altère pas automatiquement la possession : un commerçant peut rembourser un geste commercial et laisser le service. Seul un remboursement **intégral** d'un achat unique peut, selon `refundPolicy`, déclencher `RefundPurchase` dans le catalogue ; un remboursement partiel ne le fait jamais.
- Profil Pilo : `FULL_REFUND_REFUNDS_PURCHASE`. C'est une politique d'instance, pas une vérité du domaine.
- `RefundPurchase` ≠ `RevokeGrant`.
- Les crédits déjà importés **restent** : la révocation (`FULL` / `REMAINING` / `NONE`) est différée (`docs/USAGE.md` → Révocation d'un grant).
- Litiges (chargebacks) : enregistrés, sans effet automatique dans cette étape.

### 5.7 Portail client — D5

```text
POST /v1/organizations/{organizationId}/billing/portal   (session, billing.manage)   → 200 { url }
POST /v1/admin/billing/organizations/{organizationId}/portal   (admin, subscriptions.manage)   → 200 { url }
```

- Volontairement petit : Pilo ne construit ni éditeur de carte ni visionneuse de factures ; le prestataire le fait. L'URL est courte durée, rendue à l'application, rien n'est stocké.
- Client de facturation de l'organisation dans la configuration de son abonnement payé, sinon la configuration active ; retour vers `portalReturnUrlTemplate` (`{organizationId}` remplacé). `422 BILLING_PORTAL_NOT_CONFIGURED` tant qu'il n'est pas posé, `409 NO_BILLING_CUSTOMER` si l'organisation n'a jamais commencé à payer.
- **Lien admin (#519)** : le même portail, ouvert par l'admin sans session, pour le transmettre au responsable de facturation de l'organisation (« Copier le lien du portail » dans la console). L'URL agit au nom du client jusqu'à son expiration : elle ne se partage qu'avec l'organisation, d'où la permission de gestion des abonnements. Mêmes réponses `422` et `409`.
- **Le portail ne contourne jamais billing** : ce qui s'y fait arrive en événements du prestataire (webhook → inbox → billing → catalogue), comme toute autre modification ; le retour depuis le portail ne produit aucun état métier. Une résiliation faite dans le portail se termine en `PROVIDER_CANCELLED` (Pilo ne l'a pas demandée).
- **Configuration propre à Pilo**, jamais celle du compte par défaut : l'adapter Stripe crée puis réutilise une configuration reconnue par ses métadonnées (une par mode de résiliation, selon `cancellationTiming`) : moyens de paiement, factures, coordonnées de facturation, résiliation ; **pas de changement de produit**. Si le compte n'avait encore aucune configuration de portail, Stripe fait de la première celle par défaut du compte (constaté sur le sandbox) : les liens de portail générés depuis le tableau de bord n'offrent alors pas non plus de changement de produit, ce qui va dans le même sens. Les changements passent par `/change` (§ 5.5), pour que les règles du catalogue (groupe `SINGLE`, révisions, moment, différentiel) s'appliquent toujours : le prestataire ne permet jamais une transition que le catalogue refuserait.
- Plusieurs prestataires par organisation (routage par marché, #58) feront du portail une ressource par relation financière plutôt que par organisation.

### 5.8 Journal des revenus (#181)

Les analytics de l'admin (MRR, mouvements, churn, encaissements) se calculent à partir d'un **journal en ajout seul**, `billing_revenue_entries`. L'état courant des abonnements ne suffit pas : il écrase l'ancien plan et ne garde ni les renouvellements payés ni les dates de résiliation.

- **Écriture** : une ligne est écrite dans la même transaction que la transition confirmée par le prestataire qu'elle enregistre, au plus une fois par clé de déduplication. Un webhook rejoué ou un job relancé ne compte jamais deux fois.
- **Lignes du journal** :

| Ligne | Encaissé | Variation de MRR | Clé |
|---|---|---|---|
| `PURCHASE_PAID` | montant du checkout | 0 | `purchase:<achat billing>` |
| `SUBSCRIPTION_STARTED` | première période, payée par le checkout | + MRR du plan | `started:<abonnement>` |
| `SUBSCRIPTION_PAID` | montant payé de la facture (renouvellement, changement facturé tout de suite) | 0 | `invoice:<facture du prestataire>` |
| `SUBSCRIPTION_CHANGED` | 0 | MRR après − MRR avant (deux lignes si la devise change) | `changed:<abonnement>:<instant>`, ou `discount-ended:<abonnement>` à la fin d'une remise |
| `SUBSCRIPTION_CANCELED` | 0 | 0 : l'abonnement court jusqu'à la fin de sa période | `canceled:<abonnement>:<fin de période>` |
| `SUBSCRIPTION_ENDED` | 0 | − MRR du plan | `ended:<abonnement>` |
| `TRIAL_STARTED` | 0 | 0 : un essai n'est pas encore un abonnement (§ 5.11) | `trial:<abonnement>` |
| `TRIAL_CONVERTED` | 0 | 0 : sa première période payée inscrit aussi `SUBSCRIPTION_STARTED` | `trial-converted:<abonnement>` |
| `TRIAL_ENDED` | 0 | 0 : un essai terminé sans paiement n'est pas du churn | `trial-ended:<abonnement>` |

- **MRR d'un plan** : le prix du catalogue × la quantité, ramené au mois : un prix mensuel compte tel quel, un prix annuel est divisé par 12, un prix tous les N mois par N. Le résultat est en unités mineures par mois, arrondi. Un abonnement en retard de paiement garde son MRR pendant sa grâce, jusqu'à sa fin.
- **MRR après remise** (ADR-017) : tant que la remise d'un abonnement s'applique à sa période en cours, son MRR est celui du plan moins la remise. Un pourcentage s'applique au MRR du plan ; un montant fixe est ramené au mois comme le prix, sans descendre sous zéro. Au premier renouvellement que la remise ne couvre plus, une ligne `SUBSCRIPTION_CHANGED` remonte le MRR une seule fois, comptée en expansion. Une remise `FOREVER` le baisse tant que l'abonnement dure.
- **Hors taxe** (#437) : `collected` est toujours net de la taxe que le prestataire a calculée ; la taxe est gardée à part sur la ligne (`tax`), jamais comptée comme un revenu. Pour un checkout, c'est la taxe de la session ; pour une facture de renouvellement, ce que son total contient au-delà de son total hors taxe. Sans gestion de la taxe (`none`), rien n'est retiré d'un checkout.
- **Limite** : le MRR vient du prix du catalogue. Avec des prix `inclusive`, il contient la part de taxe, qui dépend du pays de chaque acheteur ; l'encaissé, lui, reste hors taxe.
- **Devises** : chaque ligne porte sa devise ISO 4217 et aucun montant n'est converti.
- **Hors journal** : les achats et abonnements attribués par l'admin sans paiement. Les remboursements chez le prestataire n'y sont pas encore, puisque billing ne les observe pas encore (§ 5.6) ; ils y entreront avec cette observation.
- **Lecture** : `GET /v1/admin/analytics?period=today|7d|30d|3m|12m`, ou `?from=&to=&interval=&productIds=` (domaine `billing`, `30d` par défaut) calcule les métriques de #181 à partir du journal et des checkouts.
  - **Périodes** : en jours UTC entiers jusqu'à maintenant (aujourd'hui, 7, 30 ou 90 jours), ou en 12 mois UTC entiers. Chaque période est comparée à la précédente de même longueur.
  - **Plage libre** (#543) : `from` et `to`, des dates UTC `YYYY-MM-DD` incluses, au plus aujourd'hui, à la place de `period` (`period` vaut alors `null`). La plage précédente compte autant de jours. Au plus 1 827 jours. Codes `400` : `ANALYTICS_RANGE_INVALID` (une borne manque, `from` après `to`, `to` dans le futur), `ANALYTICS_RANGE_TOO_LONG`, `ANALYTICS_INTERVAL_TOO_FINE` (plus de 400 intervalles), `ANALYTICS_PERIOD_CONFLICT` (`period` avec une plage).
  - **Intervalle** : `interval=day|week|month`, en jours UTC, semaines ISO (du lundi) ou mois civils ; le premier et le dernier intervalle peuvent être partiels. Par défaut : le jour jusqu'à 92 jours, le mois au-delà ; une période garde le sien.
  - **Produits** : `productIds=a,b` (au plus 20) ne compte que les ventes de leurs prix, archivés compris. Une écriture compte pour le prix actuel de son abonnement, sinon pour celui du checkout qui l'a démarrée : un abonnement passé d'un produit à un autre compte entièrement pour le nouveau.
  - **MRR** : à la fin de la période et à son début. Le MRR engagé (sans les abonnements résiliés en fin de période) et l'ARPU (MRR ÷ organisations qui paient, par devise) sont donnés pour maintenant.
  - **Mouvements de MRR** : nouveau, expansion, contraction, churné et net.
  - **Abonnements** : actifs, nouveaux, résiliés et churnés, avec le taux de churn. Un essai n'y compte qu'à partir de sa première période payée.
  - **Essais** (#240) : démarrés, convertis, et taux de conversion (convertis ÷ essais conclus dans la période, convertis ou terminés sans paiement).
  - **Encaissements**.
  - **Checkouts** : démarrés, payés, conversion, et montant non encaissé des checkouts expirés.
  - **Série** : par jour, ou par mois sur 12 mois, ou selon l'intervalle demandé. Le journal est lu par jour puis regroupé.
  - **Devises** : chaque montant est une liste `{ currency, amount }` sans conversion. `currencies` liste les devises de l'instance.
  - **Agrégation** en base, jamais ligne par ligne.

### 5.9 Remises et codes promo (ADR-017, #184)

- Une **remise** est une donnée de billing gérée par l'admin : un nom, une valeur (`percentOff` de 1 à 100, ou `amountOff` en unités mineures avec sa `currency`), une durée (`ONCE`, `REPEATING` pendant `durationMonths` mois, `FOREVER`), et en option des produits du catalogue (`productIds` ; aucun : tous), une limite d'utilisations et une expiration.
- La valeur et la durée ne changent jamais ; le nom, les produits, la limite et l'expiration restent modifiables. Une remise est archivée, jamais supprimée : archivée, elle ne prend plus de nouvelle utilisation ni de nouveau code.
- Un **code promo** est ce que tape l'acheteur : unique dans l'instance sans tenir compte de la casse, il pointe vers une remise et a sa propre limite et sa propre expiration. Son texte ne change jamais ; il peut être archivé, et son texte reste pris.
- **Au checkout**, `promotionCode` est comparé sans tenir compte de la casse. Pilo le valide avant toute session chez le prestataire : code et remise actifs, non expirés, sous leurs limites, produit du prix autorisé, devise du prix pour un montant fixe. Un code refusé donne `422 PROMOTION_CODE_INVALID`, sans checkout créé ; `details.reason` vaut `NOT_FOUND`, `ARCHIVED`, `EXPIRED`, `LIMIT_REACHED`, `PRODUCT_NOT_ELIGIBLE`, `CURRENCY_MISMATCH` ou `ZERO_AMOUNT` (un achat ponctuel que la remise rendrait gratuit : le prestataire ne prend pas de paiement nul ; un abonnement peut démarrer gratuit).
- **Le checkout gèle la remise** avec la vente : `discountId`, le code tel que l'admin l'a écrit (`promotionCode`), `discountAmount` retiré du premier paiement, et `amount`, ce qui est facturé après la remise. Un pourcentage est arrondi à l'unité mineure ; le prestataire arrondit de son côté, donc un montant payé à une unité près du montant gelé est accepté, et c'est le montant payé qui est gardé.
- **Les limites comptent les paiements, avec les checkouts en attente réservés.** La réservation se fait sous le verrou de la remise et de son code, dans la transaction qui crée le checkout : la dernière place va à un seul checkout. Un checkout payé garde sa place (`REDEEMED`) ; échoué ou expiré, il la libère. Les utilisations sont des données de l'instance (`billing_redemptions`), comptées toutes organisations confondues.
- **Coupon du prestataire** (ADR-017 § 2). Au premier checkout d'une remise dans une configuration, l'adapter crée le coupon correspondant dans le compte du SaaS, puis Pilo le garde (`billing_coupon_mappings`). Chez Stripe, son id est `platform_<id de la remise>` et ses métadonnées portent l'id de la remise ; si un coupon existe déjà avec cet id sans être celui de la remise, il n'est jamais utilisé. La session porte ce coupon et seulement lui : le champ de code promo de Stripe reste fermé. La clé restreinte doit pouvoir écrire les coupons (`coupons`, § 7).
- **Abonnements** (ADR-017 § 3). Un abonnement payé avec un code garde la remise : sa valeur et la date où elle cesse (`discount.endsAt`). Elle s'applique aux périodes qui commencent avant cette date : `ONCE` couvre la première période, `REPEATING` les périodes qui commencent pendant ses mois, à compter du début de l'abonnement, `FOREVER` toutes (`endsAt` null). Un changement de plan la garde pour la durée qui lui reste, comme Stripe, sans revérifier les produits autorisés. La réponse d'un abonnement l'expose (`discount`, avec `active` pour la période en cours). Les vues admin du catalogue (Ventes › Abonnements, commerce d'une organisation) la montrent aussi, avec le code tapé au checkout, et leur `mrr` est celui d'après la remise, comme dans les analytics.
- **Utilisations** : chaque remise et chaque code de l'API admin donnent `redemptions: { redeemed, reserved }`, les checkouts payés et ceux qui attendent en gardant une place. Les limites comptent les deux. Un achat ponctuel utilise la remise une fois, quelle que soit sa durée.

### 5.10 Liens de paiement (ADR-017 § 4, #185)

- Un **lien de paiement** est un enregistrement, pas une page : l'admin le crée pour un prix du catalogue, avec une quantité par défaut et, en option, un code promo appliqué d'avance, ses propres adresses de retour (`successUrlTemplate`, `cancelUrlTemplate`, qui remplacent celles de l'instance) et une expiration. Le prix ne change jamais ; le reste se modifie, jusqu'à l'archivage.
- Il est adressé par un **jeton** aléatoire (18 octets en base64url). Ce n'est pas un secret : qui a le lien voit l'offre et son prix, comme sur une page de tarifs.
- **Le code** doit convenir au prix à la création et à chaque modification de la quantité ou du code (`422 PROMOTION_CODE_INVALID`, mêmes raisons qu'au checkout) ; ses limites sont vérifiées à chaque checkout.
- **Où pointe le lien** : le réglage `checkoutLinkUrlTemplate`, par exemple `https://app.example.com/buy/{token}`. L'API admin renvoie alors `url` ; sans lui, `url` est null et la console ne montre que le jeton.
- **L'app du SaaS lit le lien** avec sa clé API (`GET /v1/checkout-links/{token}`, `billing.read`) : le produit (id, clé, pour lire sa description traduite dans le catalogue), le prix et son marché, la quantité, le code et la remise, avec `subtotal`, `discountAmount` et `total` du premier paiement. `usable` dit si un checkout peut partir du lien, sinon `reason` : `ARCHIVED`, `EXPIRED`, `NOT_SELLABLE` (produit ou prix inactif) ou `PROMOTION_CODE_INVALID` (le détail dans `promotionCodeReason`, limites comprises ; la remise n'est alors pas comptée). Un jeton inconnu donne `404 CHECKOUT_LINK_NOT_FOUND`. La lecture n'accorde rien ; l'organisation peut encore être refusée au checkout.
- **Checkout depuis un lien** : `POST /v1/organizations/{organizationId}/checkouts { checkoutLink }`, le jeton à la place de `priceId` (l'un ou l'autre, jamais les deux). Le prix, la quantité, le code et les adresses de retour du lien s'appliquent ; l'acheteur peut changer la quantité, et un code qu'il tape remplace celui du lien (un seul code par checkout). Les adresses de retour de l'instance ne sont exigées que si le lien n'a pas les siennes. Toutes les règles d'un checkout restent : `billing.manage`, prix vendable et associé, limites du code. Un produit privé du catalogue (#239) ne s'achète que par un lien : par `priceId`, il est refusé (`PRICE_NOT_PAYABLE`, raison `PRIVATE`). Un jeton inconnu donne `404 CHECKOUT_LINK_NOT_FOUND` ; un lien archivé ou expiré, `422 CHECKOUT_LINK_UNUSABLE` avec `details.reason`.

### 5.11 Essais gratuits (#240)

- **Le catalogue décide** : un prix récurrent porte `trialDays`, offert une fois par organisation et par produit (docs/CATALOG.md § 5). La vente que billing fige (le checkout) garde la durée d'essai que l'organisation obtient ; le checkout expose `trialDays`.
- **Carte obligatoire** : le checkout ne prélève rien (`amount` 0), mais le prestataire collecte le moyen de paiement (Stripe : `subscription_data.trial_period_days`, `payment_method_collection: always`). L'essai démarre quand le prestataire confirme la session, comme un abonnement payé.
- **L'essai est la première période** : la souscription catalogue démarre sur la période d'essai, avec ses droits et ses allocations, et garde `trialEndsAt`. La souscription billing est `TRIALING` et le garde aussi. Dans Ventes › Abonnements, elle a le statut `trialing` jusqu'à la fin de l'essai (filtre et compte).
- **Fin de l'essai** : le prestataire facture la première période. Payée, elle avance la souscription comme un renouvellement et la passe `ACTIVE`. En échec, c'est le parcours habituel (§ 5.3) : `PAST_DUE`, la grâce compte depuis la fin de l'essai, puis la fin. Pas de parcours propre à l'essai.
- **Revenus** (§ 5.8) : `TRIAL_STARTED` au début de l'essai (rien d'encaissé, MRR 0). Le premier paiement inscrit `TRIAL_CONVERTED`, `SUBSCRIPTION_STARTED` avec le MRR du plan payé (le nouveau MRR) et `SUBSCRIPTION_PAID` pour la facture. Un essai qui se termine sans paiement inscrit `TRIAL_ENDED`, sans churn ni MRR perdu. Changements de plan et annulations pendant l'essai ne bougent pas le MRR.
- **Essai écarté par l'application** (#481) : `skipTrial: true` au checkout fait démarrer la souscription payée, même si le prix a des jours d'essai. C'est pour une application qui accorde l'essai à sa façon, par exemple une fois par personne plutôt qu'une fois par organisation et par produit. Le checkout prélève alors le montant (`trialDays` null) et un code `ONCE` s'applique comme sans essai. Tout responsable de la facturation peut le demander, puisque l'organisation ne fait que payer plus tôt. Le champ est ignoré pour un prix ponctuel.
- **Remises** : un code `ONCE` est refusé avec un essai (`PROMOTION_CODE_INVALID`, raison `TRIAL_CONFLICT`), car la première facture, gratuite, l'emporterait. Les autres durées comptent depuis le début de la souscription, essai compris. Un lien de paiement vers un prix avec essai refuse aussi un code `ONCE`.
- **Hors périmètre** : prolonger un essai, ou un essai sans carte.

### 5.12 Publier le catalogue chez le prestataire (#437, ADR-023)

```text
POST /v1/admin/billing/prices/{catalogPriceId}/publish      → 200 la correspondance (origin CREATED)
POST /v1/admin/billing/prices/publish   { productId? }      → 200 { items: [{ catalogPriceId, productId, outcome,
                                                                  reason, mapping, error }], counts }
```

- **Aucun identifiant n'est recopié.** Pour un prix du catalogue, Pilo crée chez le prestataire de la configuration active le produit et le prix, les marque comme les siens avec les identifiants du catalogue, relit le prix (`retrievePrice`) et enregistre la correspondance par la vérification du lien manuel (§ 4) : les deux chemins ne peuvent pas diverger.
- **Un produit du prestataire par produit du catalogue, un prix par prix.** Les révisions (droits, allocations) ne regardent pas le prestataire.
- **Idempotent.** Répéter la publication ne change rien et ne demande plus rien au prestataire. Après une tentative arrêtée à mi-chemin (produit créé, prix non ; ou les deux créés, correspondance non enregistrée), elle retrouve les objets au lieu d'en créer d'autres. Chez Stripe : le produit porte l'id `pilo_<id du produit>` et la métadonnée `pilo_product` ; le prix, qui ne choisit pas son id, porte `pilo_price` et est cherché parmi les prix du produit avant d'être créé sous une clé d'idempotence. Un produit qui occupe cet id sans être celui de Pilo n'est jamais utilisé (`409 PROVIDER_OBJECT_CONFLICT`).
- **En une action** : tous les prix actifs des produits actifs que Pilo n'a pas encore publiés, pour un produit (`productId`) ou tout le catalogue. Chaque prix répond `PUBLISHED`, `UNCHANGED`, `SKIPPED` (`LINKED_MANUALLY` : lié à la main, laissé tel quel) ou `FAILED` avec l'erreur que sa publication seule aurait rendue ; les autres continuent. Une clé sans les droits ou un prestataire injoignable arrêtent le lot, que l'on relance.
- **Refus** : prix ou produit inactif (`422 PRICE_NOT_PUBLISHABLE`, `INACTIVE`), prix lié à la main (`LINKED_MANUALLY` : retirer le lien d'abord), prix que le prestataire ne sait pas représenter (`422 PRICE_NOT_REPRESENTABLE`, `details.field` ; Stripe facture au plus tous les trois ans), code de taxe absent ou non éligible quand le prestataire est le vendeur (`422 PRODUCT_TAX_CODE_REQUIRED`), code inconnu du prestataire (`422 PRODUCT_TAX_CODE_INVALID`), droits manquants (`422 PROVIDER_CREDENTIALS_INSUFFICIENT`, `products` ou `prices`).
- **Le prestataire suit le catalogue**, par le worker (`billing.sync-provider-product`) :
  - le nom et la description du produit (la traduction de la révision courante dans la langue par défaut de l'instance, sinon le nom du produit), son code de taxe et sa disponibilité ;
  - un prix que le catalogue n'offre plus est retiré chez le prestataire, et remis s'il est offert de nouveau ;
  - seulement pour ce que Pilo a créé : un prix lié à la main n'est jamais modifié, et les abonnements déjà facturés avec un prix le gardent.
- **Un prix du catalogue ne change pas** (montant, devise, période sont immuables, docs/CATALOG.md) : un nouveau montant est un nouveau prix, publié à son tour ; l'ancien est désactivé dans le catalogue, donc retiré chez le prestataire.

### 5.13 Gestion de la taxe (#437, ADR-023)

```text
GET /v1/admin/billing/tax     → { providerConfigurationId, taxHandling, priceTaxBehavior,
                                  provider: { state: READY | NOT_CONFIGURED | UNKNOWN, missing },
                                  conflictingPriceIds }
PUT /v1/admin/billing/tax     { taxHandling, priceTaxBehavior?, republish? }
GET /v1/admin/billing/product-tax-codes                       → { provider, defaultTaxCode, products, known }
PUT /v1/admin/billing/product-tax-codes/default               { taxCode | null }
PUT /v1/admin/billing/product-tax-codes/products/{productId}  { taxCode | null }
```

Un réglage de **chaque configuration** (le compte du SaaS chez son prestataire), pas de l'instance : ce qui est configuré pour la taxe est un fait du compte, et une application peut garder plusieurs configurations.

| `taxHandling` | Qui vend | Ce que le checkout demande au prestataire |
| --- | --- | --- |
| `none` (défaut) | le SaaS | rien : la session d'avant, à l'identique |
| `provider_tax` | le SaaS | calculer la taxe d'après l'adresse de l'acheteur, et recueillir un numéro de TVA d'entreprise |
| `merchant_of_record` | le prestataire | l'activer, et rien de ce qu'il contrôle alors (taxe, adresses, moyens de paiement, factures) |

- `priceTaxBehavior` (`exclusive` : la taxe s'ajoute aux prix du catalogue ; `inclusive` : elle y est comprise) est obligatoire avec `provider_tax` et `merchant_of_record`, absent avec `none`.
- **Une nouvelle configuration commence à `none`** : un autre compte a sa propre configuration de taxe, et ses prix sont de toute façon à associer de nouveau.
- **Le prestataire est interrogé d'abord.** Avant d'accepter `provider_tax`, Pilo lit ce que le prestataire dit de la taxe sur le compte : non configurée, le réglage est refusé (`422 TAX_NOT_CONFIGURED_AT_PROVIDER`, `details.missing`) plutôt que d'échouer au checkout de l'acheteur. Chez Stripe : les réglages de Stripe Tax (`GET /v1/tax/settings`), `active` ou `pending` avec les champs manquants (`head_office`). Les immatriculations ne sont pas lues : elles décident où la taxe est collectée, ce que seul le vendeur sait ; sans immatriculation dans le pays de l'acheteur, Stripe calcule une taxe nulle. Rien ne permet d'interroger l'activation de Managed Payments : un compte qui ne l'a pas répond au premier checkout.
- **Nouveaux checkouts seulement.** Un changement de réglage ne modifie jamais un abonnement existant : chacun garde ce que son propre checkout a demandé au prestataire, sur le prix avec lequel il a été vendu. Le checkout fige la gestion de la taxe avec la vente (`taxHandling`, `priceTaxBehavior`).
- **Les prix portent le comportement de taxe.** Un prix publié est créé avec celui de la configuration, et la correspondance retient ce que dit le prix du prestataire. Avec une gestion de la taxe, un prix qui dit autre chose est refusé au lien manuel, au checkout (`PRICE_NOT_PAYABLE`, raison `PRICE_TAX_BEHAVIOR_MISMATCH`) et au changement de plan (`CHANGE_NOT_ALLOWED`, même raison) : l'acheteur paierait un autre montant que celui du réglage. Avec `none`, il n'est pas regardé.
- **Changer de comportement de taxe** quand des prix associés en portent un autre : refusé (`409 TAX_BEHAVIOR_CONFLICT`, `details.catalogPriceIds`), sauf avec `republish: true`. Chaque prix concerné, lié à la main compris, reçoit alors un prix que Pilo crée avec le nouveau comportement (chez le prestataire, le comportement de taxe d'un prix ne change plus une fois fixé). Le prix que Pilo avait créé est retiré ; celui de l'admin n'est pas touché. Un prix que le catalogue n'offre plus reste tel quel, et ne peut plus être vendu.
- **Les prix remplacés sont gardés** (`billing_retired_price_mappings`) : un abonnement encore facturé avec l'un d'eux retrouve son prix du catalogue à son renouvellement.
- **Codes de taxe des produits** : comment le prestataire classe ce qui est vendu. Donnée de billing, pas du catalogue, gardée par prestataire : un défaut pour l'application, et le code propre d'un produit. `known` liste les codes que Pilo connaît pour le prestataire (chez Stripe : ceux qui sont éligibles à Managed Payments) ; un autre code du prestataire est accepté sans merchant of record. Un code qui change rejoint les produits publiés.
- **Merchant of record** : un produit n'est publié qu'avec un code éligible (`PRODUCT_TAX_CODE_REQUIRED`), le réglage est refusé tant qu'un produit publié n'en a pas, et un produit publié ne peut plus le perdre. Pour un prix lié à la main, le produit est celui de l'admin : Pilo ne peut pas en répondre.
- **Montants.** Le total du prestataire contient la taxe ajoutée à des prix `exclusive` : la vente est comparée au montant figé **sans cette taxe**. Le checkout garde la taxe calculée (`taxAmount`, visible dans Ventes › Checkouts), et le journal des revenus l'écarte (§ 5.8). La réponse du checkout à l'application reste le montant du catalogue : la taxe est affichée par le prestataire.

Paramètres envoyés à Stripe, en plus de la session de `none` (qui ne change pas) :

```text
provider_tax          automatic_tax[enabled]=true · tax_id_collection[enabled]=true
                      billing_address_collection=required · customer_update[address]=auto · customer_update[name]=auto
merchant_of_record    managed_payments[enabled]=true          (version d'API ≥ 2025-03-31.basil ; l'adapter épingle 2026-09-30)
```

Ce que Pilo envoie déjà, et ce que la documentation de Managed Payments en dit (lue le 2026-12-10) :

| Ce que Pilo envoie ou fait | Managed Payments |
| --- | --- |
| `mode`, `line_items[price, quantity]`, `success_url` | permis (exemples de la documentation) |
| `customer` (le client existant) | permis : il est mis à jour avec le nom et l'adresse saisis |
| `customer_update[address]`, `customer_update[name]`, `automatic_tax`, `tax_id_collection` | **interdits** : jamais envoyés dans ce mode |
| `billing_address_collection` | non dit : pas envoyé (le prestataire recueille l'adresse lui-même) |
| `cancel_url`, `client_reference_id`, `metadata`, `subscription_data[metadata]` | non dit : envoyés comme avant |
| `discounts[coupon]` (remises, ADR-017) | non dit : envoyé comme avant |
| `subscription_data[trial_period_days]`, `payment_method_collection=always` (essais, § 5.11) | non dit ; la documentation décrit les e-mails d'essai, donc les essais existent |
| Changement de plan par l'API des abonnements (`IMMEDIATE`) | permis (« update subscriptions in the Dashboard or with the API ») |
| Changement de plan au renouvellement (subscription schedule) | non dit |
| Annulation par l'API | non dit ; l'acheteur peut annuler depuis Link, ce qui arrive par webhook |
| Portail client | permis (« Customer Portal or your own solution ») |
| `subscription.default_payment_method` | interdit par l'API : Pilo ne le pose pas |
| Abonnements créés hors Checkout | impossible dans ce mode : Pilo ne crée d'abonnement que par Checkout |

Ce qui est « non dit » est gardé tel quel et **à vérifier en mode test** avant un usage réel.

### 5.14 Importer ce que le prestataire vend déjà (#437, ADR-023 § 6)

Pour un compte qui vendait avec le prestataire avant Pilo : l'admin lit ses produits et ses prix, choisit, et Pilo crée les entrées du catalogue déjà associées. Aucun identifiant n'est recopié.

```text
GET  /v1/admin/billing/provider-catalog?limit=&cursor=     admin.billing.read
     → { items: [{ externalProductId, name, description, active, taxCode, merchantOfRecordEligible,
                   createdByPilo, productId,
                   prices: [{ externalPriceId, type, amount, currency, interval, intervalCount, active,
                              taxBehavior, status: LINKED | CREATED_BY_PILO | NEW,
                              linkedTo: [{ catalogPriceId, productId }], importable, reason }] }],
         pageInfo: { nextCursor } }
POST /v1/admin/billing/provider-catalog/import             admin.billing.configure + admin.catalog.write
     { products: [{ externalProductId, productKey?, kind?,
                    prices: [{ externalPriceId, marketKey? }] }] }          50 prix au plus
     → 200 { items: [{ externalProductId, externalPriceId, outcome, reason, productId, catalogPriceId,
                       mapping, error }],
             products: [{ externalProductId, productId, productKey, created, taxCode, taxCodeRecorded,
                          merchantOfRecordEligible }],
             counts: { imported, unchanged, skipped, failed } }
```

- **La liste** est lue chez le prestataire de la configuration active, dans son ordre (le plus récent d'abord), en lecture seule. `limit` de 1 à 50 (20 par défaut) ; chaque produit de la page coûte un appel au prestataire, l'un après l'autre. `cursor` est celui de `pageInfo.nextCursor`. `productId` : le produit du catalogue dans lequel le produit du prestataire a été importé, ou pour lequel Pilo l'a publié ; `null` : un import en créera un. `amount` est `null` quand le prix n'a pas de montant unitaire entier ; `interval` vaut `day`, `week`, `month`, `year` ou `null` (prix unique).
- **Importable** veut dire qu'un prix du catalogue peut dire exactement la même chose : le prix du catalogue est fait à partir de celui du prestataire, la comparaison du lien manuel (§ 4) tient donc par construction, et l'import la refait. La liste et l'import appliquent la même règle. Sinon `reason` :

  | `reason` | Pourquoi |
  | --- | --- |
  | `ALREADY_LINKED` | un prix du catalogue y est déjà associé |
  | `CREATED_BY_PILO` | Pilo l'a créé pour un prix du catalogue : republier ce prix, pas l'importer |
  | `PRODUCT_INACTIVE`, `PRICE_INACTIVE` | archivé chez le prestataire |
  | `USAGE_BASED` | facturé à l'usage déclaré (Stripe : `recurring.usage_type=metered`) |
  | `TIERED` | montant par paliers (`billing_scheme=tiered`) |
  | `QUANTITY_TRANSFORMED` | facturé par paquets d'unités (`transform_quantity`) |
  | `CUSTOMER_CHOSEN_AMOUNT` | montant choisi par l'acheteur (`custom_unit_amount`) |
  | `FRACTIONAL_AMOUNT` | pas un nombre entier d'unités mineures (`unit_amount_decimal`) |
  | `MULTI_CURRENCY` | il porte des montants dans d'autres devises (`currency_options`) : le prestataire pourrait faire payer l'acheteur dans une devise qu'aucun prix du catalogue ne décrit |
  | `INTERVAL_UNSUPPORTED` | facturé au jour ou à la semaine : le catalogue compte en mois et en années |
  | `INTERVAL_COUNT_UNSUPPORTED`, `AMOUNT_UNSUPPORTED`, `CURRENCY_UNSUPPORTED` | au-delà de ce que le catalogue accepte |
  | `TAX_BEHAVIOR_MISMATCH` | avec une gestion de la taxe, le prix ne porte pas le comportement de taxe de la configuration (§ 5.13) |

- **Un produit du catalogue par produit du prestataire, un prix par prix.** Le premier import d'un produit du prestataire crée le produit du catalogue ; un prix importé plus tard le rejoint (`billing_imported_products`, par configuration). Un prix ajouté par l'admin sous un produit que Pilo a publié rejoint le produit du catalogue publié. Si l'admin a supprimé le produit du catalogue, un nouvel import en crée un autre.
- **Rien ne devient achetable par surprise.** Un produit créé est **non offert**, sans droit, allocation, groupe ni traduction ; sa clé vient de `productKey`, sinon du nom du prestataire (`Pro plan` → `pro-plan`, numérotée `pro-plan-2`… quand elle est prise, puis l'id du prestataire) ; son `kind` est `plan` sauf si l'admin en nomme un autre. Clé et `kind` ne changent plus ensuite. Les prix sont créés offerts, sur le marché `marketKey` (absent : le prix par défaut) ; ils ne se vendent qu'une fois le produit activé.
- **Ce que l'admin complète ensuite**, dans le catalogue : publier une révision avec ce que le produit donne (droits, allocations), le décrire (traductions), le placer dans un groupe s'il en a un, puis l'activer. Avec `merchant_of_record`, vérifier que le code de taxe du produit chez le prestataire est éligible (`merchantOfRecordEligible`) : il est à l'admin, chez le prestataire.
- **Les objets du prestataire restent ceux de l'admin.** La correspondance est `MANUAL`, le produit n'est jamais compté parmi ceux que Pilo a créés, et rien n'est écrit chez le prestataire. Un produit ou un prix importé n'est donc jamais renommé, retiré ni remplacé par le worker (§ 5.12) ; « tout publier » le laisse (`SKIPPED`, `LINKED_MANUALLY`) ; une republication (§ 5.13) lui donne un prix de Pilo sans le toucher.
- **Chaque prix répond** `IMPORTED`, `UNCHANGED` (déjà associé : rien n'est créé deux fois, aucun appel au prestataire), `SKIPPED` (`reason`) ou `FAILED` avec `error` : `PROVIDER_PRICE_NOT_FOUND`, `PRICE_MISMATCH` (le prix a changé chez le prestataire depuis la liste), `PRICE_TAX_BEHAVIOR_MISMATCH`, `CATALOG_ENTRY_REFUSED` (`details.reason` : `PRODUCT_KEY_TAKEN`, `PRODUCT_INVALID`, `PRODUCT_NOT_FOUND`, `MARKET_NOT_FOUND`, `PRICE_CADENCE_TAKEN`, `PRICE_INVALID`). Les autres prix continuent. Une clé sans les droits (`422 PROVIDER_CREDENTIALS_INSUFFICIENT`) ou un prestataire injoignable (`502 PROVIDER_UNAVAILABLE`) arrêtent la requête ; ce qui a été importé reste, et la relancer complète.
- **Pas d'entrée à moitié créée.** Les deux domaines ne partagent pas de transaction : le prestataire est lu et comparé **avant** toute écriture dans le catalogue ; si une étape échoue ensuite, ce que ce prix a créé est repris (le produit créé pour lui est supprimé avec son enregistrement ; un prix ajouté à un produit existant est retiré, le catalogue ne supprimant aucun prix).
- **Taxe.** Le code de taxe valide du produit du prestataire devient le code propre du produit du catalogue (§ 5.13) quand celui-ci n'en a pas et que Pilo ne l'a publié nulle part (`taxCodeRecorded`).
- **Refus de la requête** : corps invalide ou plus de 50 prix (`400 INVALID_REQUEST`), aucun prestataire connecté (`409 BILLING_NOT_CONFIGURED`), jeton sans l'un des deux scopes (`403 INSUFFICIENT_SCOPE`), curseur qui n'est pas une place de la liste (`400`).
- **Hors périmètre** : importer les clients et abonnements du prestataire, l'essai propre d'un prix du prestataire, choisir dans quel produit du catalogue un import va.

## 6. Webhooks

```text
POST /v1/billing/webhooks/{provider}/{key}      route publique, authentifiée par la signature du prestataire
```

Invariants :

1. La clé de l'URL désigne la configuration, **active ou non** ; la signature est vérifiée sur le corps brut avec **son** secret ; sinon 400, rien n'est enregistré. Changer de compte ne rend jamais invérifiables les événements de l'ancien.
2. Chaque événement est enregistré une fois par configuration (`provider_configuration_id`, `external_event_id` unique) puis acquitté rapidement ; le traitement se fait dans le worker (pg-boss, ADR-006). Le même id d'événement sous deux configurations désigne deux événements.
3. Les événements peuvent arriver dans le désordre : le traitement **relit l'état courant** de l'objet chez le prestataire au lieu d'appliquer le contenu de l'événement.
4. Un retry ne produit aucun effet supplémentaire : chaque effet sur le catalogue est idempotent (par checkout, par abonnement et période, par remboursement).
5. Le catalogue n'est modifié qu'après un état financier confirmé.
6. Un traitement en échec est réessayé avec un délai croissant ; l'inbox garde l'historique et explique pourquoi un abonnement du catalogue est dans tel état.
7. Une fois la cause d'un échec corrigée (permission de la clé, correspondance de prix…), l'événement `FAILED` est traité à nouveau : un renvoi depuis le tableau de bord du prestataire le remet en file, et l'admin peut le relancer lui-même (`POST /v1/admin/billing/webhook-events/{id}/retry`) quand le prestataire ne le renvoie plus (#469). Le traitement relit l'état du prestataire : rejouer est sûr.

- Les événements inconnus ou inutiles sont `IGNORED`, pas en erreur.
- **Rétention** : l'inbox ne conserve **aucun payload** du prestataire, seulement l'id de l'événement, son type, l'id de l'objet concerné et l'état du traitement. Le traitement relit l'état courant chez le prestataire, qui reste la source de ses données (e-mails, adresses, moyens de paiement, factures). Si un payload devait un jour être conservé (rejeu, audit), ce serait pour une durée bornée et configurable, jamais en archive permanente.
- Les webhooks arrivent sur l'instance du SaaS, jamais sur un service central de Pilo. Pilo ne connaît pas son nom d'hôte : l'admin lui donne l'adresse publique de l'instance avec la clé, et Pilo crée lui-même l'endpoint `<adresse publique>/v1/billing/webhooks/{provider}/{clé}` dans le compte du SaaS, puis garde son secret de signature (ADR-016). Pour une instance que le prestataire ne peut pas joindre (`localhost`, `stripe listen`), l'admin donne à la place le secret de signature d'un endpoint enregistré à la main.

## 7. Configuration et secrets

```text
PUT /v1/admin/billing/provider      { provider, apiSecret, publicBaseUrl | webhookSecret, key? }
                                    secrets en écriture seule ; vérifie la clé et ses permissions, crée
                                    l'endpoint du webhook (publicBaseUrl) ou prend son secret (webhookSecret),
                                    devient la configuration active pour les nouveaux paiements ; la
                                    précédente reste opérationnelle. Sans key, Pilo en choisit une
GET /v1/admin/billing/provider      { configured, id, key, webhookPath, webhookUrl, provider, mode,
                                      externalAccountId, accountName, livemode,
                                      webhookSource: CREATED | MANUAL }
DELETE /v1/admin/billing/provider   déconnecte la configuration active → 204 ; plus de nouveau paiement
GET /v1/admin/billing/provider-configurations
                                    { items: [{ id, key, status: ACTIVE | DISCONNECTED | RETIRED,
                                      webhookPath, webhookUrl, …,
                                      usage: { subscriptions, checkouts }, createdAt, deactivatedAt,
                                      retiredAt }] }, la plus récente d'abord
POST /v1/admin/billing/provider-configurations/{id}/retire
                                    → { …, status: RETIRED, webhookEndpointLeft }
PUT /v1/admin/billing/settings      URLs de retour, politiques (champs omis inchangés)
GET /v1/admin/billing/settings
```

- Ce sont les secrets **du compte du SaaS** chez son prestataire, posés sur son instance (par l'admin de l'instance, depuis la console ou l'API admin). Jamais renvoyés ni journalisés. Chiffrés avec `ENCRYPTION_KEY` dans la base de Pilo, déchiffrés seulement pour construire l'adapter le temps d'un appel (ADR-016). Une clé restreinte Stripe, limitée aux permissions qu'utilise Pilo, est recommandée plutôt que la clé secrète du compte.
- **Permissions d'une clé restreinte Stripe.** Pilo vérifie à la connexion les lectures de cette liste et renvoie `PROVIDER_CREDENTIALS_INSUFFICIENT` avec les noms qui manquent dans `details.permissions`. Le niveau requis dépend du nom, pas de ce qui manque : la console l'affiche à partir de ce tableau.

  | `details.permissions` | Ressource Stripe | Niveau |
  | --- | --- | --- |
  | `account` | Account | Lecture |
  | `prices` | Prices | Lecture |
  | `customers` | Customers | Écriture |
  | `checkout_sessions` | Checkout Sessions | Écriture |
  | `subscriptions` | Subscriptions | Écriture |
  | `subscription_schedules` | Subscription schedules | Écriture |
  | `customer_portal` | Customer portal | Écriture |
  | `coupons` | Coupons | Écriture |
  | `invoices` | Invoices | Lecture (un abonnement est lu avec sa dernière facture, #466) |
  | `webhook_endpoints` | Webhook Endpoints | Écriture |
  | `products` | Products | Écriture, pour publier le catalogue (§ 5.12) ; lecture pour importer (§ 5.14) |
  | `prices` | Prices | Écriture, pour publier le catalogue (lecture sinon) |
  | `tax_settings` | Tax settings | Lecture, pour `provider_tax` (§ 5.13) |

  Les trois dernières lignes ne sont pas vérifiées à la connexion : elles ne servent qu'à qui publie, importe ou active `provider_tax`, et un droit qui manque est nommé à ce moment-là (`details.permissions`).

- **Déconnecter** (`DELETE /v1/admin/billing/provider`) arrête les nouveaux paiements : les checkouts répondent `BILLING_NOT_CONFIGURED`. La configuration reste opérationnelle pour ses relations (renouvellements, changements, annulations, portail, webhooks), avec sa clé et son endpoint. Rien à déconnecter n'est pas une erreur.
- **Retirer** une configuration déconnectée supprime chez le prestataire l'endpoint que Pilo a créé, et lui seul, puis efface les secrets ; son adresse de webhook répond `404`. Refusé si elle est active (`409 CONFIGURATION_ACTIVE`) ou tant qu'un abonnement non terminé ou un checkout payable l'utilise (`409 CONFIGURATION_IN_USE`, comptes dans `details.subscriptions` et `details.checkouts`), comme l'exige l'ADR-009. Si la clé a été révoquée chez le prestataire, le retrait se fait quand même et `webhookEndpointLeft: true` signale l'endpoint à supprimer dans le tableau de bord du prestataire. La base refuse aussi, par contrainte, des secrets sur une configuration retirée ou le retrait d'une configuration active.
- Ce que la configuration laisse lire : `{ provider, configured }` (et le chemin du webhook). Jamais les secrets, les clients finaux ni les paiements.
- **Adresse du webhook.** `webhookPath` est le chemin sur l'hôte de l'instance. `webhookUrl` est l'adresse complète que Pilo a enregistrée chez le prestataire (adresse publique + chemin), gardée à la connexion avec `publicBaseUrl` (#459) : c'est elle que la console affiche, et non une adresse reconstruite depuis sa propre origine. Elle vaut `null` pour un endpoint enregistré à la main (`webhookSecret`, Pilo ne connaît pas son adresse) et pour une configuration connectée avant que ce champ existe : Pilo ne la redemande pas au prestataire, la console montre alors le chemin seul.
- Une instance sans billing configuré fonctionne comme aujourd'hui : attribution par l'admin, aucune route de paiement disponible (`BILLING_NOT_CONFIGURED`).

## 8. API

```text
Runtime (clé API + session, billing.manage)
POST /v1/organizations/{organizationId}/checkouts                       → { id, status, url, … }   (D2)
GET  /v1/organizations/{organizationId}/checkouts/{checkoutId}          statut, pour la page de retour (D2)
POST /v1/organizations/{organizationId}/billing/portal                  → 200 { url }                  (D5)
GET  /v1/organizations/{organizationId}/billing/subscriptions          abonnements payés              (D3)
POST /v1/organizations/{organizationId}/billing/subscriptions/{id}/cancel   → 202                     (D3)
POST /v1/organizations/{organizationId}/billing/subscriptions/{id}/change   → 202                     (D4)
GET  /v1/organizations/{organizationId}/billing                         compte, abonnements payés, paiements récents

Runtime (clé API, billing.read)
GET  /v1/checkout-links/{token}                             offre, prix, remise, usable (ADR-017 § 4)

Public
POST /v1/billing/webhooks/{provider}

Admin
PUT|GET|DELETE /v1/admin/billing/provider · PUT|GET /v1/admin/billing/settings
GET  /v1/admin/billing/provider-configurations · POST …/provider-configurations/{id}/retire
PUT|DELETE|GET /v1/admin/billing/prices…
POST /v1/admin/billing/prices/{id}/publish · POST /v1/admin/billing/prices/publish        (§ 5.12)
GET|PUT /v1/admin/billing/tax · GET /v1/admin/billing/product-tax-codes
PUT /v1/admin/billing/product-tax-codes/default · PUT …/product-tax-codes/products/{id}  (§ 5.13)
GET /v1/admin/billing/provider-catalog · POST /v1/admin/billing/provider-catalog/import  (§ 5.14)
GET|POST /v1/admin/billing/discounts · GET|PATCH …/discounts/{id} · POST …/discounts/{id}/archive
POST /v1/admin/billing/discounts/{id}/codes · PATCH …/promotion-codes/{id} · POST …/promotion-codes/{id}/archive
GET|POST /v1/admin/billing/checkout-links · GET|PATCH …/checkout-links/{id} · POST …/checkout-links/{id}/archive
GET  /v1/admin/organizations/{id}/billing
GET  /v1/admin/billing/webhook-events?status=FAILED · POST …/webhook-events/{id}/retry
POST /v1/admin/billing/payments/{id}/refund   { amount? }
```

## 9. Persistance et domaine

```text
billing_provider_configurations (secrets chiffrés), billing_settings,                 
billing_price_mappings, billing_retired_price_mappings,
billing_provider_products, billing_imported_products, billing_product_tax_codes,
billing_discounts, billing_promotion_codes,
billing_coupon_mappings, billing_redemptions                                   données d'instance
billing_customers, billing_checkouts, billing_purchases,
billing_subscriptions, billing_scheduled_actions, billing_payments,
billing_revenue_entries                                                       par organisation (RLS forcée)
billing_webhook_events                                                         instance (avant de connaître l'organisation)
```

- Domaine `libs/domains/billing` ; port `BillingProvider` en application, un adapter par prestataire en infrastructure (Stripe d'abord), choisi par la configuration de l'instance :

```ts
interface BillingProvider {
  ensureCoupon(discount): Promise<{ externalCouponId }>;
  // Publication du catalogue (§ 5.12) et taxe (§ 5.13).
  ensureProductAndPrice(publication): Promise<{ externalProductId, externalPriceId }>;
  updateProduct(update) · setPriceActive(input) · taxStatus() · taxCodes() · taxCodeSupport(code)
  createCheckout(input): Promise<ProviderCheckout>;
  createPortalSession(input): Promise<{ url: string }>;
  cancelSubscription(input): Promise<void>;
  changeSubscription(input): Promise<void>;
  refundPayment(input): Promise<void>;
  verifyWebhook(rawBody, signature): ProviderEvent;
  // Lectures de l'état courant, pour un traitement indépendant de l'ordre des événements.
  retrieveCheckout(id) · retrieveSubscription(id) · retrievePayment(id) · retrievePrice(id)
}
```

- Le port suit les parcours que Pilo supporte, pas l'union imaginaire de tous les prestataires. Un seul adapter réel tant qu'un client n'en demande pas un autre.
- Aucun contrat de billing ne suppose que le compte marchand appartient à un prestataire tiers : un futur service de paiement serait un `BillingProvider` comme un autre, sans changer le catalogue ni l'usage.
- L'usage d'un SDK du prestataire est une décision d'infrastructure de l'adapter, pas un principe du domaine. Pour Stripe, le SDK officiel est préféré (signatures, encodage, erreurs, versions d'API, clés d'idempotence) ; il vit dans l'adapter Stripe (`libs/domains/billing/src/infrastructure/stripe`), dans le processus de Pilo (ADR-016).
- **Adapter dans le processus (ADR-016)** : chaque prestataire est un adapter de `libs/domains/billing` (infrastructure) derrière le port `BillingProvider` ; les cas d'usage ne connaissent que le port. Aucune variable d'environnement : le SaaS connecte son compte depuis la console. Prestataire injoignable : `502 PROVIDER_UNAVAILABLE` sur les parcours, job réessayé dans le worker.
- Ports vers le catalogue (`PurchaseProduct`, `Subscribe` géré, extension de période, `ChangeSubscription`, `CancelSubscription`, `RefundPurchase`) et vers `organizations` (appartenance, `billing.manage`), branchés dans `apps/api/src/bridges`.

## 10. Sous-étapes

D1, en pratique :

```text
PUT  /v1/admin/billing/provider { provider: "stripe", apiSecret, publicBaseUrl }
     → la clé est vérifiée chez Stripe (compte, mode, permissions), l'endpoint du webhook créé, les secrets
       chiffrés ; 422 PROVIDER_CREDENTIALS_REJECTED · 422 PROVIDER_CREDENTIALS_INSUFFICIENT { details.permissions }
       · 422 PROVIDER_WEBHOOK_URL_REJECTED · 409 CONFIGURATION_KEY_TAKEN
PUT  /v1/admin/billing/prices/{catalogPriceId} { externalPriceId }
     → 422 PRICE_MISMATCH { details.fields, details.differences[{ field, catalog, provider }] } · 422 PROVIDER_PRICE_NOT_FOUND · 404 PRICE_NOT_FOUND
POST /v1/billing/webhooks/stripe/stripe-main   (en-tête Stripe-Signature, corps brut)
     → 200 { received: true } (aussi pour un renvoi, remis en file si l'événement est FAILED)
       · 400 WEBHOOK_SIGNATURE_INVALID · 404 CONFIGURATION_NOT_FOUND
GET  /v1/admin/billing/webhook-events?status=FAILED
POST /v1/admin/billing/webhook-events/{id}/retry
     → 202 l'événement · 404 WEBHOOK_EVENT_NOT_FOUND · 409 WEBHOOK_EVENT_NOT_FAILED
```

- Une panne du prestataire donne 502 `PROVIDER_UNAVAILABLE` avec seulement le type d'erreur du prestataire : son message ne sort jamais de l'adapter.
- Le worker traite l'inbox (`billing.process-webhook-event`) ; en D1, aucun gestionnaire n'est enregistré : les événements passent `IGNORED`. D2 ajoute le premier.

| Étape | Contenu | Fini quand |
| --- | --- | --- |
| D1 | configuration du prestataire (choix, secrets chiffrés), réglages, clients de facturation, correspondances de prix vérifiées, inbox de webhooks, port `BillingProvider` et adapter Stripe ; rien ne s'achète encore | un webhook signé est enregistré une fois ; un faux est refusé ; un prix incohérent avec le prestataire est refusé |
| D2 | checkout unique | un pack payé devient un achat, puis des crédits, une seule fois, même avec des webhooks répétés ou désordonnés |
| D3 | souscription, renouvellements confirmés, échecs et politique, annulation | aucun crédit de période impayée ; la grâce puis la politique s'appliquent ; l'annulation passe par le prestataire d'abord |
| D4 | changements `IMMEDIATE` / `NEXT_PERIOD` | le catalogue ne change qu'après acceptation du prestataire |
| D5 | portail client | les changements du portail arrivent par webhooks |

## 11. Critères d'acceptation

1. Un prix du catalogue ne porte aucun identifiant du prestataire.
2. Le même prix peut être associé par un autre adapter sans changer le catalogue.
3. Un webhook non signé, ou signé avec un autre secret, n'a aucun effet.
4. Un événement reçu deux fois, ou dans le désordre, produit le même état final.
5. Aucun droit ni crédit n'existe avant un paiement confirmé.
6. Aucune allocation d'une période impayée n'est accordée.
7. Un premier échec de paiement ne retire rien ; seule l'expiration de la grâce applique la politique de l'instance.
8. Une annulation ou un changement refusé par le prestataire ne modifie pas le catalogue.
9. Un remboursement intégral d'un achat le rembourse dans le catalogue ; les crédits importés restent (révocation différée).
10. Une instance sans billing configuré fonctionne comme avant.
11. Rien de propre à Stripe hors de l'adapter ; rien de propre à Pilo nulle part.
12. Aucun paiement ne transite par Pilo ni par l'opérateur de l'instance : ils vont du client final au compte du SaaS chez son prestataire.

## 12. Hors périmètre

Usage facturé en argent, facturation par siège, devis, factures personnalisées, gestion avancée des litiges, révocation automatique des crédits remboursés, plusieurs prestataires par instance, importer dans le catalogue les produits et prix qui existent chez le prestataire (#437, partie 3).

## 13. Profil Pilo (exemple)

```text
prestataire            le compte Stripe de Pilo (PAYMENT_PROCESSOR), branché sur l'instance pilo
prix associés          PRO et TEAM mensuels (et annuels), packs de crédits
groupe main            FREE par défaut, remplacé au premier paiement
échec de paiement      grâce de quelques jours, puis fin de l'abonnement ; FREE reprend (produit par défaut)
annulation             END_OF_PERIOD
```

## Décisions à valider

0. Billing est une capacité de chaque instance, avec le prestataire et le compte du SaaS ; Pilo n'est jamais intermédiaire financier.
1. Billing domaine distinct ; abonnement du prestataire ≠ abonnement du catalogue (ADR-009 § 1-4).
2. Deux objets distincts ; abonnement du catalogue **géré par billing** (provenance `BILLING`) : sa période n'avance qu'après paiement confirmé (ADR-009 § 5). C'est le seul changement du catalogue que demande billing.
3. Correspondance des prix **déclarée par l'admin et vérifiée** chez le prestataire (type, devise, montant, intervalle, nombre d'intervalles, actif) ; clients et correspondances rattachés à une configuration du prestataire.
4. Le checkout est demandé par un membre ayant `billing.manage` (clé API + session) ; les URLs de retour viennent des modèles de l'instance.
5. Le premier paiement d'un produit d'un groupe `SINGLE` remplace le produit par défaut gratuit ; un produit payé du groupe se change, il ne se souscrit pas une seconde fois.
6. Échec de paiement : après la grâce, billing termine l'abonnement (prestataire d'abord) et le catalogue choisit son repli ; `SUSPEND` reporté jusqu'à un besoin réel.
7. Billing observe tous les remboursements ; seul un remboursement intégral peut, selon la politique de l'instance, rembourser l'achat du catalogue ; pas de révocation des crédits.
8. SDK du prestataire : décision d'infrastructure de l'adapter (SDK officiel Stripe préféré), hors contrat du domaine.
9. Ordre de livraison D1 → D5, le pack de crédits avant les abonnements.
10. Aucun contrat ne suppose un prestataire tiers : un autre produit de paiement pourrait devenir un `BillingProvider` comme un autre.
