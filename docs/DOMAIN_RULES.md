# Pilo — Domain Rules

> Règles métier et invariants de Pilo, produit SaaS générique dont chaque instance sert une application (ADR-015).

## Instance

1. Une instance Pilo sert le SaaS d'un seul client (le « fondateur ») ; Pilo est le premier client.
2. Pilo ne contient aucun concept, aucune valeur ni aucune intégration propre à un client.
3. Les catalogues métier (profils, topics, plans, liens, réglages email…) sont des données de l'instance, créées via l'API admin. Une instance neuve démarre vide.
4. Retirer une valeur d'un catalogue empêche son usage futur sans modifier les enregistrements existants.
5. Pilo n'appelle jamais les autres systèmes du client ; le backend du client s'en charge.

---

## Organization

1. Une Organization est le tenant principal du SaaS servi par l'instance.
2. Les ressources SaaS appartenant à un client sont rattachées à une Organization.
3. L'accès aux ressources d'une Organization passe par une Membership ou un mécanisme privilégié explicite.
4. Une identité utilisateur seule ne donne pas accès aux ressources d'une Organization.

---

5. Chaque front choisit son libellé (« workspace » pour Pilo) ; le concept Pilo reste Organization.
6. Une personne avec accès reçoit une Organization `TEAM` à sa première visite si l'instance l'active (`autoCreateOrganization`) et qu'elle n'en a aucune, une seule fois par compte.
7. La suppression d'une Organization est logique (`deletedAt`, `deletedBy`).
8. Une personne encore en liste d'attente (WAITLIST) n'accède à aucune Organization.
9. Une Organization a au plus un logo (`logoUrl`, ADR-026) : une image envoyée, que Pilo stocke et sert à une adresse publique qui change à chaque envoi, ou l'adresse `https` de l'application, que Pilo ne lit jamais. L'un remplace l'autre ; supprimer l'Organization supprime l'image stockée. Une Organization PERSONAL peut avoir un logo.

### Organisations personnelles et d'équipe (#50)

9. L'Organization reste la seule racine de tenancy : aucun `ownerType = USER | ORGANIZATION` nulle part. Une organisation a un `kind` : `PERSONAL` ou `TEAM`.
10. Une `PERSONAL` appartient à un seul compte, qui en est l'unique membre actif ; un compte en possède au plus une (non supprimée) dans l'instance, garanti par la base.
11. Une `PERSONAL` n'a pas de nom (`name: null`) : Pilo n'en invente jamais (pas de « Ada's Organization ») ; le front affiche son propre libellé. Une `TEAM` est toujours nommée, garanti par la base.
12. Inviter un membre, partager un projet ou renommer exige une `TEAM` (`409 ORGANIZATION_CONVERSION_REQUIRED`) : jamais de conversion silencieuse. Une demande d'accès à une `PERSONAL`, ou à l'un de ses projets, ne la révèle pas (`404`).
13. La conversion `PERSONAL → TEAM` est explicite (`POST /v1/organizations/{organizationId}/convert-to-team { name }`, `organization.update`) et à sens unique en V1 : une équipe revenue à un seul membre reste une `TEAM`.
14. La conversion garde le même `organizationId` et ne déplace aucune ressource : projets, abonnements, achats, crédits, usage et facturation restent intacts. Les autres domaines ne connaissent que l'`organizationId`.
15. Capacités de l'instance (réglages d'organisation), que ni le catalogue ni la facturation ne connaissent :
    - `personalOrganizationEnabled` (défaut `false`) : une `PERSONAL` est permise ;
    - `ensurePersonalOrganization` (défaut `false`) : garantie permanente, pas une création unique à l'inscription. Tant qu'il est actif, un compte avec accès a toujours une `PERSONAL` disponible, créée quand elle manque (en listant ses organisations) ; exige `personalOrganizationEnabled`, exclusif avec `autoCreateOrganization`. Après une conversion, la `TEAM` garde tout et une nouvelle `PERSONAL` vide apparaît. Après une suppression aussi : supprimer sa `PERSONAL` revient à **réinitialiser** son espace personnel, pas à ne plus en avoir ; le front le formule ainsi (« réinitialiser cet espace ») ;
    - `teamOrganizationsEnabled` (défaut `true`) : créer une `TEAM` et convertir sa `PERSONAL` ; `autoCreateOrganization` l'exige.
    Au moins un des deux types est permis. Les valeurs par défaut reproduisent le comportement antérieur ; les organisations existantes sont des `TEAM`, Pilo ne devine jamais lesquelles « ressemblent » à des personnelles.
16. Exemples : SaaS B2C (`PERSONAL` seule, créée automatiquement, équipes désactivées) ; SaaS B2B (`TEAM` seule) ; type GitHub (`PERSONAL` automatique et équipes).

---

## Membership

1. Une Membership relie un User à une Organization, avec un rôle de portée `organization`.
2. Les rôles et permissions sont évalués dans le contexte d'une Organization.
3. Une Membership ne doit jamais donner implicitement accès à une autre Organization.
4. Une Organization garde toujours au moins un owner ; seuls les owners donnent ou retirent le rôle owner.
5. Tout membre peut quitter l'Organization, sauf le dernier owner.

---

## Roles

1. Un rôle est une donnée de l'instance : nom, portée (`organization` ou `project`) et permissions.
2. Les rôles par défaut (owner, admin, member ; editor, viewer pour les projets) sont créés par la migration. Ils sont modifiables, sauf owner, mais jamais supprimables.
3. Un rôle d'organisation peut contenir des permissions de projet : elles s'appliquent aux projets visibles par le membre.
4. Les permissions personnalisées (`prefix:name`) sont stockées et renvoyées par Pilo ; le backend du client les applique. Le rôle owner les détient toutes : ses permissions effectives listent celles de Pilo et chaque permission personnalisée portée par un rôle de l'application (#473).
5. Un rôle encore attribué ne peut pas être supprimé ; les noms sont uniques par portée.

---

## Invitations and access requests

1. Une invitation vise une adresse email avec un rôle d'organisation ; elle est valable 7 jours et reste décrite une fois acceptée, refusée, révoquée ou expirée.
2. Une seule invitation en attente par organisation et adresse : inviter à nouveau renvoie un nouveau lien avec le nouveau rôle.
3. Seul le compte de l'adresse invitée accepte ou refuse ; accepter rattache le compte à l'organisation, et donne l'accès à une personne en liste d'attente si l'instance l'active.
   Elle s'accepte de deux façons, au même effet (rattachement, entrée d'activité, événement `member.joined`) : avec le jeton du lien reçu par email, qui prouve que la personne lit cette adresse, ou par son identifiant (#390), tel que le donne la liste des invitations de la personne, pour un bouton « accepter » ou une ligne de commande. Un identifiant n'est pas un secret : la preuve est alors l'adresse **vérifiée** du compte connecté, égale à celle de l'invitation (comparée normalisée). Une invitation adressée à quelqu'un d'autre répond comme un identifiant inconnu.
4. Une demande d'accès vient d'une personne avec accès, non membre ; une seule demande en attente par personne et organisation.
5. Les membres ayant `members.invite` sont prévenus par email, acceptent (avec un rôle) ou refusent ; le demandeur est prévenu par email et peut annuler sa demande.
6. Les liens des emails pointent vers le front du client (modèles d'URL de l'instance) : sans modèle configuré, invitations et demandes sont refusées.
7. Une invitation suit l'adresse à laquelle elle a été envoyée, pas le compte (#404). Quand une personne change l'adresse de son compte, les invitations en attente envoyées à l'ancienne adresse restent en attente pour cette adresse (jusqu'à leur expiration ou leur révocation) et ne sont plus visibles ni acceptables par ce compte ; celles envoyées à la nouvelle adresse le deviennent, une fois le code vérifié (une adresse en attente ne prouve rien). Les appartenances, elles, tiennent au compte et ne bougent pas. Il n'existe aucune règle d'accès par adresse ou par domaine d'adresse : rien d'autre ne dépend de l'adresse.

---

## Project

1. Un Project appartient à exactement une Organization.
2. Le Project est une entité Pilo.
3. Pilo est la source de vérité pour :
   - ownership ;
   - organization ;
   - metadata SaaS ;
   - visibilité et partage du Project.
4. Un Project peut porter une référence externe libre (`externalReference`) et des `metadata` définies par l'appelant, pour le relier à n'importe quel objet du produit du client (pour Pilo : l'identifiant de l'App Core).
5. La référence externe est une référence, pas une copie de l'objet référencé.
6. Pilo n'appelle jamais le système référencé : la création, la synchronisation et la suppression des objets liés relèvent du backend du client (pour Pilo : le BFF crée et supprime l'App Core).
7. Pilo ne réplique pas les états internes du système référencé.
8. Visibilité : `organization` (tous les membres de l'Organization le voient) ou `restricted` (ses membres de projet, et les rôles d'organisation ayant `projects.view_all`). La valeur par défaut est un réglage d'instance.
9. Un membre de projet a un rôle de portée `project` ; un invité extérieur à l'Organization ne voit que ses projets.
10. Le créateur d'un Project en devient membre avec le rôle `editor`.
11. Les épingles sont personnelles.
12. La suppression est logique (`deletedAt`, `deletedBy`) ; un Project supprimé, ou dont l'Organization est supprimée, n'est plus visible.
13. Partager un Project avec une personne extérieure à l'Organization passe par une invitation par email avec un rôle de projet (`project.share`), sur le modèle des invitations d'organisation.
14. Une personne avec accès qui ne voit pas un Project peut demander à le voir ; les personnes ayant `project.share` sur ce Project sont prévenues, acceptent (avec un rôle de projet) ou refusent.

---

## Early access and contact

1. Une demande d'early access est rattachée à une adresse email ; une même adresse garde la même demande et le même code de parrainage.
2. Le profil déclaré doit appartenir à la whitelist de profils de l'instance.
3. Le lien de parrainage est construit à partir du modèle configuré pour l'instance (par exemple `https://acme.example/r/{code}`) ; sans modèle configuré, seul le code est exposé.
4. Le topic d'un message de contact doit appartenir à la whitelist de topics de l'instance.
5. L'admin invite, refuse ou supprime une demande (#522). Refuser (`declined`) n'envoie rien et ne se voit pas dans le formulaire public ; la demande peut encore être invitée plus tard. Une demande invitée ne se refuse plus (l'accès est déjà donné). Supprimer efface la demande et ses données personnelles ; un accès déjà donné reste sur le compte.
6. L'accès anticipé est facultatif : une instance ouverte (`signUpAccess: GRANTED`, par défaut) laisse entrer tout compte, avec ou sans demande.

---

## Authentication and authorization

Better Auth répond à :

> Qui est l'utilisateur ?

Pilo répond à :

> Dans quelle Organization agit-il et que peut-il faire ?

Ces responsabilités restent séparées.

Pilo construit un contexte métier autorisé avant l'exécution des use cases.

Une personne a au plus une photo (`avatarUrl`, ADR-027) : une image qu'elle envoie elle-même, que Pilo stocke sans ses métadonnées et sert à une adresse publique qui change à chaque envoi ; ou une adresse `https` (celle de l'application, ou celle d'un fournisseur de connexion), que Pilo ne lit jamais. L'un remplace l'autre. Supprimer le compte supprime la photo stockée. Un admin peut retirer une photo mais n'en envoie jamais à la place de la personne.

---

## Subscription

1. Une Organization peut avoir un abonnement à une offre `plan`, des abonnements ou achats d'offres `add_on`, et des achats uniques (`docs/CATALOG.md`).
2. Prix, droits, allocations et usage sont indépendants (ADR-008) : une offre peut n'avoir aucun usage mesuré, un achat unique ne crée pas d'abonnement.
3. Les offres sont créées via l'API admin de l'instance ; leurs noms commerciaux ne doivent pas être utilisés directement dans le métier.
4. Les capacités concrètes passent par les droits (entitlements) ; Pilo n'applique que ceux qui portent sur ses propres ressources.
5. Abonnements et achats existent sans paiement ; un prestataire de paiement les déclenchera plus tard sans changer le modèle.

Éviter :

```text
if plan === "PRO"
```

Préférer une vérification explicite de capacité ou de limite.

---

## Entitlements

Les Entitlements représentent ce qu'une Organization ou un utilisateur a réellement le droit d'utiliser.

Ils pourront notamment porter :

```text
nombre de projets
nombre de membres
accès à certains modèles
custom domains
fonctionnalités avancées
quotas
allocation de crédits d'usage
```

La modification des offres commerciales ne doit pas nécessiter de réécrire toute la logique produit.

---

# Crédits d'usage

## Definition

Une instance peut définir sa propre unité commerciale de consommation (pour Pilo : le « Acme Token »). Son nom et ses règles sont de la configuration d'instance, jamais du code.

Une unité commerciale n'est jamais assimilée à une métrique technique (par exemple un token LLM).

### Consommation technique

Une consommation technique est mesurée par le système du client qui la produit (pour Pilo : Core ou le fournisseur du modèle IA), puis remontée à Pilo par l'API runtime.

### Crédit d'usage

Un crédit d'usage est une unité commerciale propre au SaaS du client. Il peut représenter une part de plusieurs coûts réels (IA, fonctionnement du SaaS, déploiement/runtime…) ; la composition est propre à chaque client.

---

## Allocation

Chaque Organization dispose d'une quantité de crédits selon son abonnement.

Les quantités par plan sont configurées par le client via l'API admin. Aucune quantité n'est figée dans Pilo.

---

## Separation of responsibilities

```text
Systèmes du client
→ mesurent les consommations techniques réelles

Pilo
→ possède la logique commerciale des crédits (allocation, conversion, consommation)
```

Les systèmes du client n'ont pas à connaître l'allocation par plan, le pricing ou les règles de conversion.

Pilo n'invente pas de métriques techniques dont le système du client est la source de vérité.

---

## Usage model

Le modèle commercial suit l'ADR-008 : le catalogue (`docs/CATALOG.md`) décrit ce que le client achète et obtient, l'usage (`docs/USAGE.md`, étapes B et C livrées, Issues #40 et #42) ce qu'il consomme et couvre notamment :

- événements d'usage remontés par le client ;
- règles de conversion configurables et leur versioning ;
- crédits consommés ;
- quotas ;
- allocations ;
- reset périodique éventuel ;
- dépassements ;
- facturation additionnelle éventuelle ;
- déduplication ;
- idempotence ;
- ledger d'usage.

---

## Critical usage invariants

1. Un crédit d'usage n'est jamais assimilé à une métrique technique.
2. Les systèmes du client mesurent la consommation technique réelle.
3. Pilo possède la logique commerciale des crédits.
4. Les règles de conversion sont de la configuration d'instance et peuvent évoluer sans modifier le code.
5. Les consommations historiques restent traçables avec la règle tarifaire utilisée au moment du calcul.
6. Tant que `USAGE.md` n'est pas validé, aucun agent ne doit inventer une formule de conversion.

---

## Billing

1. Billing et crédits d'usage sont liés mais ne sont pas nécessairement la même chose.
2. Une allocation de crédits peut être comprise dans un abonnement.
3. Une consommation de crédits peut éventuellement déclencher du dépassement ou de la facturation additionnelle plus tard.
4. Ces règles commerciales ne sont pas encore fixées.
5. Le système doit donc éviter de supposer dès maintenant :
   - qu'un crédit a une valeur monétaire fixe ;
   - qu'un crédit correspond à un nombre fixe d'unités techniques ;
   - qu'un dépassement est automatiquement facturé.

---

## Usage

Pilo sera la source de vérité pour l'usage commercial du SaaS servi par l'instance.

La conception détaillée du domaine Usage est volontairement différée.

À ce stade, le système doit uniquement préserver les frontières permettant de mettre en place ultérieurement :

```text
raw technical usage
        ↓
real cost
        ↓
pricing rules (instance configuration)
        ↓
usage credits
        ↓
entitlements / billing
```

---

## Multi-tenancy

1. `organizationId` est la frontière principale de tenant.
2. Toute ressource appartenant à un tenant doit être explicitement scoped.
3. Un `organizationId` reçu d'un client ne constitue jamais une autorisation.
4. PostgreSQL RLS complète les contrôles applicatifs.
5. Aucun repository ne peut désactiver silencieusement l'isolation tenant.

---

## Persistence

1. Les lignes PostgreSQL ne sont pas les entités domaine.
2. Les schémas Drizzle appartiennent à l'infrastructure.
3. Un domaine ne lit ni n'écrit directement les tables privées d'un autre domaine.
4. Les interactions cross-domain sont explicites.

---

## Billing providers

1. Les modèles Stripe ou d'un futur fournisseur sont des modèles externes.
2. Pilo traduit ces concepts vers son propre modèle métier.
3. La logique produit ne dépend pas directement des objets d'un provider de paiement.
4. Les événements externes doivent être validés et traités de manière idempotente.
5. Le catalogue reste la déclaration commerciale : Pilo peut la **publier** chez le prestataire (un produit du prestataire par produit du catalogue, un prix par prix), mais la correspondance passe toujours par la même vérification que le lien manuel, et le catalogue ne porte jamais d'identifiant ni de vocabulaire du prestataire (ADR-023).
6. Publier est idempotent : les objets créés chez le prestataire sont marqués comme ceux de Pilo et retrouvés, jamais dupliqués, quand l'appel est répété ou qu'une tentative s'est arrêtée à mi-chemin.
7. Pilo ne modifie chez le prestataire que ce qu'il y a créé. Un prix que l'admin a lié à la main n'est jamais renommé, retiré ni remplacé à sa place.
8. Le prestataire suit le catalogue (nom, description, disponibilité d'un produit et de ses prix) par le worker ; billing lit le catalogue par ses cas d'usage publics, jamais par ses tables, et le catalogue ne connaît pas billing.
9. La gestion de la taxe (`none`, `provider_tax`, `merchant_of_record`) est un réglage de chaque configuration du prestataire, `none` par défaut. Elle ne vaut que pour les nouveaux checkouts : un abonnement garde ce que son propre checkout a demandé au prestataire.
10. Le prestataire est interrogé avant d'accepter `provider_tax` : une taxe non configurée sur le compte refuse le réglage, plutôt que d'échouer au checkout de l'acheteur.
11. Avec une gestion de la taxe, un prix ne se vend que si le prix du prestataire porte le comportement de taxe (`exclusive`, `inclusive`) de la configuration ; changer ce comportement republie les prix, sur demande explicite.
12. Les codes de taxe des produits sont des données de billing (un défaut pour l'application, un code propre à un produit), jamais du catalogue. Quand le prestataire est le vendeur, un produit n'est publié qu'avec un code qu'il accepte.
13. La taxe n'est jamais un revenu : l'encaissé du journal est hors taxe, et la taxe calculée par le prestataire est gardée à part.
14. Ce que le prestataire vend déjà peut être **importé** dans le catalogue (ADR-023 § 6) : un produit du catalogue par produit du prestataire, un prix par prix. Un prix n'est importable que si un prix du catalogue peut dire exactement la même chose ; ce que le catalogue ne sait pas dire (usage mesuré, paliers, montant choisi par l'acheteur, fraction d'unité mineure, période en jours ou en semaines, plusieurs devises) est refusé avec sa raison, jamais approché.
15. Un produit et un prix importés restent ceux de l'admin chez le prestataire : la correspondance est `MANUAL`, et Pilo ne les renomme, ne les retire ni ne les remplace jamais.
16. L'import écrit le catalogue par les cas d'usage du catalogue, jamais par ses tables, et exige le droit d'écrire le catalogue en plus de celui de configurer billing. Un produit importé est créé non offert et sans droits : rien ne devient achetable avant que l'admin ne le complète et ne l'active.
17. Importer est idempotent, et ne laisse jamais dans le catalogue une entrée sans sa correspondance : le prestataire est lu et comparé avant toute écriture, et ce qu'un prix en échec a créé est repris.

---

## Deletion

Les règles de suppression doivent être définies domaine par domaine.

Ne jamais implémenter une suppression physique en cascade uniquement parce que la base le permet.

Les conséquences métier, d'audit, de facturation et d'historique doivent être définies avant suppression.

Suppression d'un compte (#216, #404), par l'admin ou par la personne elle-même avec son mot de passe : même logique, mêmes effets. L'organisation PERSONAL du compte est supprimée (logiquement, `organization.deleted`), le compte quitte ses autres organisations (`member.removed`, avec la personne pour acteur quand elle supprime son propre compte, sans acteur quand c'est l'admin), ses demandes d'accès en attente sont annulées, puis le compte, ses sessions et ses moyens de connexion sont supprimés : son adresse peut se réinscrire. Ce qui bloque est refusé avec la liste des organisations concernées, jamais emporté en cascade : être propriétaire d'une organisation TEAM (même à plusieurs propriétaires : la personne quitte ou supprime d'abord l'organisation), ou avoir une organisation dont un abonnement payant est en cours.

Suppression d'une organisation (#512), par un propriétaire (`organization.delete`) ou par l'admin : logique, l'organisation disparaît pour tous ses membres, ses données et son historique de paiement restent, `organization.deleted` part (sans acteur quand c'est l'admin). Refusée tant qu'un abonnement payant est en cours ; un achat unique passé ne bloque pas. L'admin débloque ainsi la suppression d'un compte propriétaire d'une équipe.

---

## Auditability

Les opérations sensibles doivent pouvoir être auditées.

Exemples :

- changement de Membership ;
- changement de rôle ;
- modification de subscription ;
- attribution de crédits ;
- modification d'ownership ;
- ajustement manuel de crédits ;
- création et révocation de clés API ;
- modification des catalogues et réglages de l'instance ;
- actions admin futures ;
- opérations billing sensibles.

---

## General invariants

1. Pilo est la source de vérité du SaaS.
2. Les systèmes du client restent la source de vérité de leurs propres objets.
3. Les domaines ne contournent pas leurs frontières.
4. Les règles commerciales restent dans Pilo.
5. Les métriques techniques restent chez le système qui les produit.
6. Les intégrations externes ne deviennent jamais automatiquement le modèle métier.
7. Les opérations rejouables doivent être idempotentes et récupérables.
8. Les abstractions sont introduites lorsqu'un besoin réel apparaît.
9. Un agent ne doit pas inventer une règle métier absente de ce document.
10. Toute décision importante non encore définie doit être laissée explicitement ouverte plutôt que supposée.

---

## Déploiement et capacités d'exécution (ADR-012)

1. L'infrastructure de déploiement n'est pas un domaine de Pilo : Pilo ne déploie rien, ne connaît ni son hébergeur, ni ses hôtes, ni ses images.
2. Des capacités d'exécution peuvent être fournies par des composants déployés à l'extérieur ; Pilo n'interagit avec eux qu'au travers de protocoles explicites et versionnés.
3. Un composant déployé et une intégration métier configurée sont deux états distincts ; Pilo fait autorité sur le second et sur sa propre santé sémantique.
