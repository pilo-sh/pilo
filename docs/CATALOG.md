# Pilo — Catalogue : produits, prix, droits et allocations

> Statut : **validé** (ADR-008) ; étape A implémentée (Issue #38, domaine `catalog`). Ce que le client achète et obtient ; ce qu'il consomme est décrit dans `docs/USAGE.md`.

## 1. Principe

Le catalogue est une donnée de l'instance, créée par l'API admin. Quatre concepts indépendants (ADR-008) : **prix** (comment on paie), **droits** (à quoi on a droit), **allocations** (ce qu'on reçoit), **usage** (ce qu'on mesure, dans `USAGE.md`). Un produit peut n'en utiliser qu'une partie.

```text
Catalog   ce que le client peut acheter et ce qu'il obtient
Usage     ce que le client consomme
Billing   comment l'argent est encaissé et facturé (hors périmètre pour l'instant)
```

- `Product` représente ce qui est commercialisé.
- `ProductRevision` représente ce que ce produit donne (droits, allocations), figé.
- `ProductTranslation` représente comment il est décrit, modifiable.
- `Price` représente combien il coûte ; `Market` où ce prix s'applique.
- `ProductGroup` représente comment il se combine avec les autres produits.
- `Subscription` et `Purchase` représentent ce qu'une organisation possède effectivement.

Les abonnements et les achats existent **sans paiement** : l'API admin les crée aujourd'hui ; un prestataire de paiement les créera plus tard, avec les mêmes objets et les mêmes use cases.

Une instance sert une seule application (ADR-015) : pas de niveau au-dessus des produits pour l'instant. Les produits sont identifiés de façon à pouvoir être rangés sous un tel niveau plus tard sans changer de sens.

## 2. Produits et révisions

Un produit est une proposition commerciale : un plan complet (`FREE`, `PRO`), un bundle (« Facturation + Stock »), un module (« Module CRM »), un add-on (« 5 places »), un pack de crédits ou une prestation (« Migration accompagnée »).

```text
Product
- id, key ("PRO"), name (interne)
- kind               plan | add_on | service      (descriptif seulement)
- group              groupe de produits (§ 3), facultatif
- current_revision   révision proposée aux nouveaux clients
- active

ProductRevision
- id, product_id, number (1, 2, …)
- entitlements[]     droits accordés (§ 6), figés
- allocations[]      allocations accordées (§ 7), figées
- translations[]     descriptions (§ 4), modifiables
- created_at
```

```text
POST  /v1/admin/catalog/products                          { key, kind, name, groupKey?, entitlements, allocations }  → révision 1
GET   /v1/admin/catalog/products · GET/PATCH /v1/admin/catalog/products/{key}   { name, active, groupKey }
POST  /v1/admin/catalog/products/{key}/revisions          { entitlements, allocations }  → révision n, courante
POST  /v1/admin/catalog/products/{key}/revisions/{n}/migrate
      { fromRevisions: [1], effective: "IMMEDIATE" | "NEXT_PERIOD" }
GET   /v1/admin/catalog/products/{key}/customers           qui détient le produit, par révision et par prix
POST  /v1/admin/catalog/products/{key}/revisions/{n}/migrate/preview   même corps, rien n'est écrit
DELETE /v1/admin/catalog/products/{key}                   (si jamais vendu)
```

- `kind` décrit le rôle commercial du produit ; il ne porte **aucune règle** (ni exclusivité, ni cumul) : c'est le groupe qui en décide.
- Les droits et allocations vivent dans une **révision immuable**. Les modifier crée une nouvelle révision, courante pour les **nouveaux** abonnements et achats.
- Les abonnements et achats existants **gardent leur révision** : une modification du catalogue ne change jamais rétroactivement les droits des clients.
- Faire passer des clients existants à une nouvelle révision est une **migration explicite** (`migrate`), immédiate ou à la prochaine période, avec les mêmes règles que les transitions (§ 10 : différentiel d'allocation, pas de crédits fabriqués).
- **Qui détient le produit** (#218) : `GET …/customers` compte, toutes organisations confondues, les abonnements vivants (non terminés) et les achats `completed`. Il les donne par prix (abonnés, achats, quantités cumulées), et par révision (abonnements, achats, organisations distinctes, abonnements déjà programmés vers elle par une migration `NEXT_PERIOD` ou un changement de plan). Chaque révision et chaque prix du produit y figure, détenu ou non : c'est ce qu'on regarde avant de migrer ou de retirer un prix.
- **Aperçu d'une migration** (#218) : `migrate/preview` prend le corps de `migrate` et n'écrit rien (scope `catalog:read`). Il rend ce que `migrate` ferait maintenant :
  - les comptes exacts d'abonnements et d'achats déplacés ;
  - qui bouge (au plus 1 000, `truncated` au-delà) : organisation, révision de départ, prix, quantité, date d'effet (maintenant en `IMMEDIATE`, fin de période en `NEXT_PERIOD`) et `replacesScheduledChange` quand l'abonnement avait déjà un changement programmé (changement de plan, migration précédente) que la migration remplacerait ;
  - pour chaque révision de départ, les droits et allocations qui diffèrent de la cible (`from` / `to`, null du côté qui ne les a pas).
- Un produit vendu (y compris par un changement programmé) ne peut pas être supprimé ni changer de groupe, seulement être désactivé.
- Le prix d'un bundle est une décision commerciale : Pilo ne le calcule jamais à partir de ses composants.
- Une prestation peut n'avoir ni droit, ni allocation, ni usage. Pilo n'en gère pas l'exécution (planification, intervenant, rendez-vous).

## 3. Groupes de produits

```text
ProductGroup
- key ("main-plan"), name
- selection        SINGLE | MULTIPLE
- default_product    SINGLE seulement : produit (et prix récurrent) donné à défaut
```

```text
POST /v1/admin/catalog/groups   { key, name, selection }
GET  /v1/admin/catalog/groups · PATCH /v1/admin/catalog/groups/{key}   { name, defaultProduct }
DELETE /v1/admin/catalog/groups/{key}   (si vide)
```

- **`SINGLE`** : une organisation a **au plus un produit effectivement actif** du groupe, quelle que soit son origine (abonnement ou achat) : par exemple « Facturation », « Facturation + Stock », « Facturation + Stock + CRM ». L'historique des achats n'est jamais supprimé pour satisfaire l'exclusivité : un achat remboursé n'est plus actif mais reste enregistré.
- **`MULTIPLE`** : plusieurs produits du groupe actifs en même temps (« Analytics », « IA », « Support Premium »).
- Un produit **sans groupe** se cumule librement.
- Aucun plan principal n'est obligatoire : un SaaS peut ne vendre que des modules.
- Une organisation a donc des **abonnements** et des **achats**, pas « un abonnement ». Ils peuvent avoir des cadences différentes (PRO à l'année, Analytics au mois).
- **Produit par défaut** : un groupe `SINGLE` peut désigner un produit du groupe, à un prix récurrent, donné aux organisations qui n'ont rien d'actif dans ce groupe (à la première lecture, et quand leur produit se termine).

## 4. Descriptions et traductions

Pilo fournit la représentation commerciale structurée d'un produit, pour qu'un front ou un BFF affiche une page de tarifs sans copier le contenu ailleurs.

```text
ProductTranslation (par révision et locale)
- locale            fr-FR, en-US, fr…
- name
- shortDescription
- description
- highlights[]
- updated_at
```

```text
PUT    /v1/admin/catalog/products/{key}/revisions/{n}/translations/{locale}   { name, shortDescription, description, highlights }
DELETE /v1/admin/catalog/products/{key}/revisions/{n}/translations/{locale}
```

- Les traductions sont **rattachées à la révision** (« jusqu'à 20 projets » suit la révision qui donne 20 projets) mais restent **modifiables** : corriger un texte ne demande ni nouvelle révision, ni migration des clients.
- Elles sont **éditoriales**. Si un jour une partie du texte devient contractuelle, le domaine qui en a besoin (billing, commandes) **snapshotte** les informations au moment de l'achat ; l'historique contractuel n'est jamais reconstitué à partir des traductions.
- **Pilo n'est pas un CMS** : pas d'image, de couleur, de mise en page, de témoignages ni de sections de landing. Le front ou le CMS du SaaS décide de la présentation.
- Locales de l'instance (réglages) : `defaultLocale`, `supportedLocales` (liste vide : toute locale bien formée est acceptée ; sinon les traductions ne s'écrivent que dans ces locales).
- Repli **déterministe** : la locale demandée, puis sa langue (`fr` exact, sinon le premier `fr-*` par ordre alphabétique), puis la locale par défaut et sa langue ; à défaut, le nom interne du produit sans description.
- Catalog stocke, valide, résout et sert les traductions ; il ne les génère pas (pas de traduction automatique).
- **Métadonnées** (#239) : des paires clé-valeur libres sur un produit (`metadata` à la création ou par `PATCH /v1/admin/catalog/products/{key}`) et sur un prix (à l'ajout ou par `PATCH /v1/admin/catalog/prices/{id}`, qui ne change jamais le montant). Le front du SaaS y accroche ses propres données (une clé d'icône, un id de CMS) sans que Pilo devienne un CMS : Pilo ne les lit jamais et les rend telles quelles, dans l'API admin et dans le catalogue runtime. Au plus 50 clés de 1 à 40 lettres, chiffres, `_`, `.` ou `-`, des valeurs chaînes de 500 caractères au plus ; une map donnée remplace la précédente en entier.

## 5. Prix et marchés

```text
Market
- key ("FR"), name
- countries[]      ISO 3166-1 alpha-2 ; un pays appartient à un seul marché actif
- currency         ISO 4217, fixe
- active

Price
- id, product_id
- market           un marché, ou aucun : le prix par défaut
- type             recurring | one_time
- amount           entier en unités mineures (2900 = 29,00)
- currency         ISO 4217
- interval         month | year | null (one_time)
- interval_count   1 par défaut (3 + month = trimestriel)
- trial_days       jours d'essai gratuit avant la première période payée, ou null (recurring seulement)
- active
```

```text
POST  /v1/admin/catalog/markets   { key, name, countries, currency }
GET   /v1/admin/catalog/markets · PATCH /v1/admin/catalog/markets/{key}   { name, countries, active }
POST  /v1/admin/catalog/products/{key}/prices   { marketKey?, type, amount, currency, interval?, intervalCount?, trialDays?, metadata? }
PATCH /v1/admin/catalog/prices/{id}           { active?, trialDays?, metadata? }
```

- **Locale, marché et devise sont indépendants** : une personne en France peut lire l'interface en anglais et payer le prix français. Le marché ne se déduit jamais de la langue, et la locale n'affecte jamais le prix.
- Un même produit a plusieurs prix (29 €/mois et 290 €/an, et un prix par marché) sans être dupliqué : jamais de `PRO_FR`, `PRO_US`.
- Les prix par marché sont des **décisions commerciales**, jamais des conversions de devise.
- Un SaaS peut n'utiliser que des prix par défaut, sans configurer de marché.
- Un prix est immuable une fois créé (on en crée un nouveau, on désactive l'ancien) : un abonnement garde le prix auquel il a été pris. Un seul prix actif par produit, marché (ou défaut) et cadence.
- Le catalogue ne connaît aucun prestataire de paiement. Billing peut **publier** un produit et ses prix chez le sien, puis les y tenir à jour quand le nom, la description ou la disponibilité changent (docs/BILLING.md § 5.12, ADR-023) : le catalogue signale seulement qu'un produit a changé (`ProductChanges`), et les codes de taxe des produits sont des données de billing.
- **Essai gratuit** (#240) : un prix récurrent peut porter `trialDays` (1 à 365). Le catalogue l'offre une fois par organisation et par produit : une organisation qui a déjà eu un abonnement à ce produit (essai ou payé, même terminé) l'achète sans essai. Changer `trialDays` ne touche que les ventes suivantes ; c'est la seule donnée commerciale d'un prix qui change après sa création. L'essai passe par billing (docs/BILLING.md). Une application qui accorde l'essai à sa façon l'écarte au checkout (`skipTrial`, #481).
- Montant et devise sont des données de catalogue ; aucun paiement, aucune taxe (TVA, HT/TTC) : c'est l'affaire du futur billing.

**Résolution**, indépendamment pour chaque cadence (achat unique, mensuel, annuel…) :

1. le prix actif du marché pour cette cadence ;
2. sinon le prix par défaut actif pour cette cadence, **si sa devise est celle du marché** (une page de tarifs ne mélange jamais les devises par accident) ;
3. sinon la cadence est indisponible sur ce marché.

Sans marché, seuls les prix par défaut s'appliquent. Un produit dont aucune cadence ne se résout est **indisponible** sur le marché. Catalog reçoit le marché de l'appelant (BFF, front, profil, organisation) : il ne détecte pas le pays.

## 6. Droits (entitlements)

```text
EntitlementGrant (dans une révision de produit)
- key       "members.max", "custom_domain", "invoice.enabled"…
- type      boolean | limit
- mode      SET | INCREMENT
- value     true / false | entier | "unlimited"
```

- Les clés sont libres et définies par l'instance ; une clé garde le même type dans tout le catalogue (vérifié à la création d'une révision).
- `SET` fixe une valeur ; `INCREMENT` ajoute à une limite (`INCREMENT` n'existe pas pour un booléen). Exemple : PRO `members.max SET 5`, add-on « Places supplémentaires » `members.max INCREMENT 5`.

Calcul **déterministe** des droits effectifs d'une organisation, à partir de ses produits effectivement actifs (abonnements vivants et achats actifs), chacun compté `quantity` fois :

1. Booléen : vrai si au moins un `SET true`, sinon faux.
2. Limite : la plus généreuse des valeurs `SET` (`unlimited` l'emporte), ou 0 sans `SET` ; puis on ajoute tous les `INCREMENT` (une limite `unlimited` le reste).
3. Une clé absente de tous les produits n'est pas renvoyée.

```text
GET /v1/organizations/{organizationId}/entitlements      (session, tout membre)
→ { entitlements: { "members.max": 10, "custom_domain": true }, primaryProduct: { key, name, revision, origin } | null }
```

- `primaryProduct` : le produit actif du **groupe principal** de l'instance (réglage `primaryGroupKey`), qu'il vienne d'un abonnement ou d'un achat. Sans groupe principal, `null`.
- Pilo **renvoie** les droits ; il ne les **applique** que sur les ressources qu'il possède, et seulement quand c'est configuré (par exemple `members.max` sur les membres d'organisation). Le backend du client applique les autres (pour Pilo : `projects.max`).
- D'autres modes (par exemple un minimum) pourront s'ajouter sans changer les révisions existantes.

## 7. Allocations

```text
AllocationDefinition (dans une révision de produit)
- unit         credits | meter:<clé de compteur> ("meter:api.requests")
- amount       10 000
- cadence      once | week | month | year
- expiration   end_of_period | never | after (durée)        (crédits seulement)
```

Les deux unités partagent la **notion** d'allocation, pas le même mécanisme d'exécution (`docs/USAGE.md` → Allocations) :

- `credits` : des crédits **consommables** ajoutés au solde de l'organisation (allocations, réservations, règlement, ledger).
- `meter:<clé>` : une **quantité incluse** d'un compteur (« 100 000 appels inclus par mois »). Aucun solde ni ledger : l'état est **calculé** = quantité incluse − agrégat d'usage du compteur sur la période. Rien n'est bloqué tant que les quotas sont hors périmètre ; l'excédent servira plus tard au billing.
- La cadence des allocations est **indépendante** de la cadence de facturation : un prix annuel peut donner des crédits chaque mois. Elle est ancrée sur le début de l'abonnement.
- `once` : à l'abonnement ou à l'achat (pack de crédits acheté une fois).

## 8. Abonnements

```text
Subscription
- id, organization_id, product_id, product_revision_id, price_id, quantity
- status                    active | canceled | ended
- started_at, current_period_start, current_period_end   (cadence du prix)
- pending_change            { product_id, product_revision_id, price_id, quantity, effective_at } | null
- canceled_at, ends_at
```

```text
POST   /v1/admin/organizations/{id}/subscriptions   { productKey, priceId, quantity? }
PATCH  /v1/admin/subscriptions/{id}                 { productKey?, priceId?, quantity?, effective? }
POST   /v1/admin/subscriptions/{id}/cancel          { effective: "IMMEDIATE" | "END_OF_PERIOD" }
POST   /v1/admin/subscriptions/{id}/resume          annule une fin END_OF_PERIOD avant son terme (#520)
GET    /v1/admin/organizations/{id}/commerce        droits, abonnements (avec MRR et prestataire), achats, allocations en cours
GET    /v1/admin/sales/subscriptions                tous les abonnements de l'instance (liste Ventes)
GET    /v1/admin/sales/purchases                    tous les achats de l'instance (liste Ventes)
GET    /v1/admin/sales/checkouts                    tous les checkouts de l'instance (liste Ventes, billing : docs/BILLING.md)
GET    /v1/admin/sales/{liste}/export               la même liste en CSV (subscriptions, purchases, checkouts)
GET    /v1/admin/organizations?commerce=…           liste des clients avec leur état commercial (ci-dessous)
GET    /v1/organizations/{organizationId}/subscriptions         (session, billing.manage)
GET    /v1/organizations/{organizationId}/allocations           (session, billing.manage)
```

**État commercial de la liste des clients** (#189) : chaque organisation de `GET /v1/admin/organizations` porte `commerce`.
- **`status`** :
  - `SUBSCRIBED` : un abonnement payant (`management = BILLING`) non terminé ;
  - `AT_RISK` : un abonnement payant en retard de paiement (billing) ou résilié en fin de période ; il l'emporte sur un autre abonnement sain ;
  - `FREE` : aucun abonnement payant (produits gratuites et achats seuls compris).
- **`primaryProduct`** : le produit du groupe principal, d'un abonnement vivant, sinon de l'achat actif le plus récent. Calculée en lecture seule, sans le renouvellement paresseux de `GET …/commerce`.
- **`mrr`** : le MRR actuel par devise, tiré du journal des revenus de billing (docs/BILLING.md § 5.8).
- **Filtre** : `commerce=SUBSCRIBED|AT_RISK|FREE` garde un statut et se combine avec `q`. Les trois statuts sont exclusifs.
- **Lectures** : catalog et billing lisent entre organisations ; organizations les reçoit par un bridge de `apps/api`.

Dans `GET /v1/admin/organizations/{id}/commerce` (#215), chaque abonnement porte aussi :
- `mrr` : pour un abonnement payant (`BILLING`) non terminé, le prix × quantité ramené au mois, comme dans les analytics ; `null` sinon ;
- `provider` : le prestataire de paiement d'un abonnement `BILLING`, lu dans billing par un bridge de `apps/api` ; `null` sinon.

**Fiche client** (#215) : `GET /v1/admin/organizations/{id}` renvoie l'élément de la liste, plus :
- `membersByRole` : les rôles tenus par au moins un membre, rôles intégrés d'abord ;
- `revenue` : l'encaissé depuis le début par devise, avec le nombre de paiements, tiré du journal des revenus. Les remboursements au prestataire n'y sont pas déduits.

**Activité d'un client** (#220, ADR-021) : `GET /v1/admin/organizations/{id}/activity?categories=sales&cursor=…&limit=…` renvoie ce qui est arrivé à l'organisation, du plus récent au plus ancien.
- Chaque entrée porte `id`, `category`, `type`, `occurredAt` et `data`.
- La catégorie `sales` reprend les événements sortants d'abonnement et d'achat (ADR-018), avec le même `type` et les mêmes `data`. Le checkout expiré n'y figure pas.
- La catégorie `members` : `member.joined` (`via` : `creation`, `invitation` ou `access_request`), `member.role_changed` (avec `previousRoleId`), `member.removed` (retiré ou parti), `invitation.sent` (sans l'adresse de la personne invitée). Les trois premiers portent `actorAccountId`, le compte dont l'action a fait le changement (`null` si ce n'est celle d'aucun membre), et partent aussi vers les endpoints qui les ont cochés, avec les mêmes `data` (ADR-018 § 2, `docs/API.md` → Outbound events).
- La catégorie `credits` : `credits.granted` (`grantId`, `origin` : `catalog` ou `manual`, `allocationId` pour un crédit du catalogue, `amountMicro`, `expiresAt`), sans la raison saisie par l'admin. Un crédit du catalogue est daté du début de sa période.
- La catégorie `projects` : `project.created` (`createdBy`), `project.deleted` (`deletedBy`).
- Une entrée est écrite dans la transaction du changement qu'elle rapporte : un changement annulé ne laisse rien, et un changement validé a toujours son entrée.
- Toutes les catégories sont toujours enregistrées ; `categories` (séparées par des virgules) choisit ce qu'on lit.
- Les entrées ne portent que des identifiants : la console résout les noms par l'API.

**Membres d'un client** (#292) : `GET /v1/admin/organizations/{id}/members?cursor=…&limit=…` renvoie les membres actuels, du plus ancien au plus récent (par id), avec `membershipId`, `accountId`, `email` (`null` si le compte n'existe plus), `roleId` et `joinedAt`. Un membre retiré n'y figure pas.

**Projets d'un client** (#292) : `GET /v1/admin/organizations/{id}/projects?cursor=…&limit=…` renvoie les projets non supprimés, du plus ancien au plus récent (par id), avec `id`, `name` et `createdAt`.

- La liste Ventes (`GET /v1/admin/sales/subscriptions`) montre chaque abonnement de l'instance, du plus récent au plus ancien, avec un statut exclusif : `ended` (y compris un abonnement résilié dont la fin est passée, avant que son renouvellement paresseux ne l'enregistre), `past_due` (renouvellement payé en échec, en période de grâce : lu dans billing), `ending` (résilié à la fin de sa période), `trialing` (dans son essai gratuit, jusqu'à `trialEndsAt`, #240), `active`. Elle donne les comptes par statut pour le même produit et la même recherche, et la prochaine échéance d'un abonnement actif telle que son renouvellement paresseux la verrait. Les montants (MRR, attrition) viennent avec les analytics (#181).
- La liste Ventes des achats (`GET /v1/admin/sales/purchases`) montre chaque achat, du plus récent au plus ancien, `completed` ou `refunded`, avec les comptes par statut et les achats des 30 derniers jours pour le même produit et la même recherche. Chaque achat dit sa gestion : `BILLING` quand il a été payé chez le prestataire (il porte son checkout en référence, son argent se rembourse chez le prestataire), `AUTONOMOUS` quand la console ou l'API l'a attribué (remboursé par `POST /v1/admin/purchases/{id}/refund`).
- **Dates** (#217) : les trois listes Ventes (abonnements, achats, checkouts) prennent `from` et `to`, un jour UTC (`2026-11-01`, son minuit) ou un instant avec son décalage. Elles gardent ce qui a été créé dans `[from, to)` ; `from` doit précéder `to` (sinon `400`). Comme le produit et la recherche, ces dates restreignent aussi les comptes par statut.
- **Export CSV** (#217) : `GET /v1/admin/sales/{subscriptions|purchases|checkouts}/export` prend les filtres de sa liste, sans pagination, et rend toutes les lignes du plus récent au plus ancien. Le fichier est en UTF-8 avec BOM, lignes CRLF, une colonne par champ ; les dates sont en ISO 8601 UTC et les montants en unités mineures. Au-delà de 10 000 lignes, l'export est refusé (`422 SALES_EXPORT_TOO_LARGE`, `details.max`) plutôt que tronqué : resserrer les dates. Une cellule qu'un tableur lirait comme une formule est préfixée d'une apostrophe (docs/SECURITY.md).
- Le prix d'un abonnement est récurrent ; souscrire un produit d'un groupe `SINGLE` où l'organisation a déjà un produit actif est refusé (`GROUP_ALREADY_ACTIVE`) : on change le produit existant.
- `quantity` (1 par défaut) multiplie les `INCREMENT` et les allocations : un pack de 5 places souscrit 2 fois donne +10.
- La période de l'abonnement suit l'**intervalle du prix** ; les allocations suivent leur propre cadence.
- Renouvellement paresseux à la lecture (périodes, changements programmés, fins, allocations) ; idempotent. Le worker le complète : chaque minute, il met à jour les organisations dont un abonnement `AUTONOMOUS` a dépassé la fin de sa période, puis leur donne le produit par défaut du groupe si besoin, pour que `subscription.renewed` et `subscription.ended` partent à l'heure sans lecture (ADR-018).
- Abonnement **payé** (`management: BILLING`, `docs/BILLING.md` § 5.2) : créé par billing après le premier paiement confirmé, il reçoit les allocations de sa période payée mais n'avance qu'à la période suivante que billing confirme, jamais par le seul renouvellement paresseux ; il change de plan quand le prestataire facture le nouveau (`docs/BILLING.md` § 5.5 : maintenant avec le différentiel, ou au renouvellement sans différentiel) ; il se termine quand billing le termine, et les règles du groupe (produit par défaut) décident du repli. L'admin ne le modifie ni ne l'annule (`409 SUBSCRIPTION_BILLING_MANAGED`). Les abonnements attribués par l'admin (`management: AUTONOMOUS`) ne changent pas.

## 9. Achats uniques

```text
Purchase
- id, organization_id, product_id, product_revision_id, price_id, quantity
- status          completed | refunded
- purchased_at, refunded_at
```

```text
POST /v1/admin/organizations/{id}/purchases   { productKey, priceId, quantity? }
POST /v1/admin/purchases/{id}/refund
GET  /v1/organizations/{organizationId}/purchases         (session, billing.manage)
```

- Un achat accorde ses droits **sans fin** et ses allocations `once` (ses allocations récurrentes ne s'appliquent pas) ; aucun abonnement n'est créé.
- Un achat payé passe par billing (`docs/BILLING.md` § 5.1) : `PrepareBillingSale` dit ce que le catalogue vendrait maintenant (produit, révision courante, prix), billing le fige ; `RecordBillingPurchase` enregistre l'achat **de la révision vendue**, une seule fois par référence (`reference`, l'id de l'achat billing), même au rejeu.
- Un achat actif occupe son groupe `SINGLE` comme un abonnement.
- Un remboursement retire les droits ; l'achat reste dans l'historique ; la consommation n'est jamais réécrite (le ledger représente la réalité). Le sort des crédits issus de l'achat (révocation `FULL`, `REMAINING` ou `NONE`) est une décision différée au billing (`docs/USAGE.md` → Révocation d'un grant) ; d'ici là, les crédits déjà importés restent.
- Une migration de révision `NEXT_PERIOD` ne concerne que les abonnements : un achat n'a pas de période et ne migre qu'avec `IMMEDIATE`.

## 10. Transitions

```text
effective   IMMEDIATE | NEXT_PERIOD
Politiques d'instance : upgradeTiming, downgradeTiming (utilisées quand effective est absent)
```

- Un produit ne change que pour un **autre produit du même groupe `SINGLE`** ; le prix et la quantité d'un produit peuvent toujours changer.
- Upgrade ou downgrade se jugent sur l'allocation de crédits (ou, à défaut, le prix ramené au mois) ; l'instance choisit les politiques (par défaut : upgrade `IMMEDIATE`, downgrade `NEXT_PERIOD`).
- **`IMMEDIATE`** : la période d'allocation en cours est **conservée** ; on accorde le **différentiel** = allocation du nouveau produit − allocation déjà accordée pour la période, s'il est positif. Exemple : 10 000 accordés, 8 000 consommés, passage à 25 000 → +15 000, reste 17 000 ; l'organisation a disposé de 25 000 sur la période.
- **`NEXT_PERIOD`** : le changement est programmé (`pending_change`, `effective_at` = fin de période) ; un nouveau changement remplace celui programmé.
- Propriété garantie : **changer de plan ne fabrique pas de crédits**. Le différentiel se calcule sur ce qui a déjà été accordé pour la période, donc un aller-retour ne rapporte rien.
- Les droits changent à `effective_at`. Aucun prorata financier : c'est l'affaire du billing.

## 11. Catalogue pour une page de tarifs

```text
GET /v1/catalog/products?locale=fr-FR&market=FR
GET /v1/catalog/products/{key}?locale=en-US&market=FR
```

- Lecture **machine à machine** (clé API, sans session, sans état d'organisation) : un endpoint runtime, pas un endpoint public non authentifié. Ouvrir un jour l'accès direct depuis un navigateur (landing statique) serait un autre choix de sécurité (CORS).
- **Visibilité** (#239) : un produit `PUBLIC` (par défaut) est listé ; un produit `PRIVATE` (offre négociée, client particulier) est absent de la liste mais reste lisible par sa clé, pour que l'app du SaaS affiche la page d'un lien de paiement. Il ne s'achète que par un lien de paiement (ADR-017) ou par l'admin : un checkout direct par `priceId` est refusé (`422 PRICE_NOT_PAYABLE`, `details.reason: PRIVATE`), comme un changement de plan vers lui. Il compte partout ailleurs (droits, abonnements, analytics). `visibility` se pose à la création ou par `PATCH /v1/admin/catalog/products/{key}`.
- Seuls les produits actifs et disponibles sur le marché, avec la révision courante, la description résolue pour la locale (`locale` indique celle retournée), les droits et allocations, et les prix résolus par cadence.

## 12. Réglages

```text
GET/PUT /v1/admin/catalog/settings   { primaryGroupKey, defaultLocale, supportedLocales, upgradeTiming, downgradeTiming }
```

- Champs absents : valeur conservée.
- **Prix** = argent, ici. La conversion d'un usage en crédits s'appelle une **règle de tarif** (rating rule), dans `USAGE.md`. Les deux ne se mélangent pas.

## 13. Critères d'acceptation (ADR-008)

1. Un SaaS à 19 €/mois sans usage mesuré fonctionne sans compteur ni solde de crédits.
2. Un produit à 199 € en achat unique fonctionne sans abonnement artificiel.
3. Un même produit peut avoir 29 €/mois et 290 €/an sans être dupliqué.
4. Un add-on peut être acheté sans changer de plan.
5. Un produit peut représenter un bundle fonctionnel comme « Facturation + Stock ».
6. Le prix d'un bundle n'est pas calculé à partir du prix de ses composants.
7. Une organisation peut avoir plusieurs abonnements actifs simultanément.
8. Deux abonnements actifs peuvent avoir des cadences différentes.
9. Certains produits peuvent être mutuellement exclusifs via un groupe `SINGLE`.
10. Certaines produits peuvent être cumulables via un groupe `MULTIPLE`.
11. Aucun plan principal n'est obligatoire : un SaaS peut vendre uniquement des modules.
12. Une prestation à 499 € sans droit logiciel peut être achetée sans créer de droit ni d'usage.
13. Un produit possède une description exploitable par les interfaces clientes.
14. Cette description est rattachée à la révision du produit.
15. Une même révision peut avoir plusieurs traductions sans dupliquer le produit.
16. La locale n'affecte jamais la sélection du prix.
17. Un même produit peut avoir des prix différents selon le marché sans dupliquer le produit ni ses droits.
18. Les prix de différents marchés sont des décisions commerciales, pas des conversions de devise.
19. Un SaaS peut utiliser uniquement un prix par défaut sans configurer de marché.
20. L'absence de prix applicable à un marché peut rendre le produit indisponible sur ce marché.

## 14. Hors périmètre

Prestataire de paiement, encaissement, factures, taxes et TVA, conversion de devises, dépassement et usage facturés en argent, coupons, promotions, prix dynamiques, géolocalisation, traduction automatique, CMS marketing, exécution des prestations, moteur de quotas. Le modèle les prépare sans les construire.

## Persistance et domaine

```text
catalog_product_groups, catalog_products, catalog_product_revisions, catalog_product_translations
catalog_markets, catalog_prices, catalog_settings
subscriptions (+ changement programmé), purchases
catalog_allocations      allocations accordées par période (abonnement, renouvellement, transition, achat)
```

Domaine `catalog`. Il enregistre les allocations accordées ; l'étape B les publiera vers `usage` par un port branché dans `apps/api/src/bridges`. Il répond aux droits effectifs. L'appartenance des personnes vient de `organizations`.

- Abonnements, achats et allocations sont propres à chaque organisation (RLS forcée). Les opérations admin qui traversent les organisations (retrouver l'organisation d'un abonnement, migration de révision, savoir si un produit a été vendu) passent par un contexte explicite `crossTenant`.
- Les changements d'une organisation, et la vérification de l'exclusivité des groupes, sont sérialisés par un verrou sur l'organisation ; le renouvellement paresseux est idempotent.

## Étape A : périmètre et démonstration

Produits, groupes, révisions, traductions, marchés, prix (données), droits et leur calcul, définitions d'allocations, abonnements et achats attribués par l'admin, transitions et migrations de révision, catalogue pour une page de tarifs. Les allocations de crédits ne deviennent des soldes qu'avec l'étape B (`usage`) ; l'étape A les décrit.

Scénarios testés (intégration) :

```text
1. Groupe « main » SINGLE. PRO (révision 1) : 29 €/mois et 290 €/an, projects.max = 20,
   custom_domain, 10 000 crédits/mois. Attribué à org_X : abonnement, droits, allocation, aucun paiement.
2. LIFETIME (groupe « main ») : 199 € une fois, attribué à org_Y : achat, droits, aucun abonnement ;
   PRO est alors refusé à org_Y (GROUP_ALREADY_ACTIVE).
3. Add-on « Places supplémentaires » (members.max INCREMENT 5) pour org_X : members.max = plan + 5.
4. PRO révision 2 (20 000 crédits) : org_X garde la révision 1 jusqu'à une migration NEXT_PERIOD.
5. Page de tarifs : « Facturation + Stock » décrite en fr-FR et en-US, prix par défaut en EUR et prix
   US en USD ; le marché US ne voit que le prix USD, un produit sans prix applicable est absent.
```

## Profil Pilo (exemple)

```text
groupe main (SINGLE), groupe principal de l'instance
FREE   plan   0 EUR / mois     500 crédits / mois, expire en fin de période    produit par défaut du groupe
PRO    plan   29 EUR / mois    projects.max = 20, custom_domain ; 10 000 crédits / mois
TEAM   plan   à définir
upgrade IMMEDIATE ; downgrade NEXT_PERIOD ; locales fr-FR, en-US
```

Montants indicatifs : les prix, droits et allocations réels sont une décision commerciale de Pilo.
