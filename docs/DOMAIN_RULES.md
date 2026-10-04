# Pilo Platform — Domain Rules

> Règles métier et invariants de `pilo-platform`.

## Organization

1. Une Organization est le tenant principal de Pilo.
2. Les ressources SaaS appartenant à un client sont rattachées à une Organization.
3. L'accès aux ressources d'une Organization passe par une Membership ou un mécanisme privilégié explicite.
4. Une identité utilisateur seule ne donne pas accès aux ressources d'une Organization.

---

## Membership

1. Une Membership relie un User à une Organization.
2. Les rôles et permissions sont évalués dans le contexte d'une Organization.
3. Une Membership ne doit jamais donner implicitement accès à une autre Organization.

---

## Project

1. Un Project appartient à exactement une Organization.
2. Le Project est une entité Platform.
3. Platform est la source de vérité pour :
   - ownership ;
   - organization ;
   - metadata SaaS ;
   - statut de provisioning ;
   - référence vers l'App Core.
4. Un Project référence au maximum une App Core.
5. La référence Core est stockée via `coreAppId`.
6. `coreAppId` est une référence externe, pas une copie du modèle Core.
7. Platform ne doit pas répliquer les détails internes du lifecycle Core uniquement pour faciliter les lectures.
8. La création d'un Project peut déclencher l'initialisation de son App Core.
9. Le provisioning Project → Core doit être idempotent et retry-safe.
10. Un échec de provisioning doit laisser un état Platform récupérable.

Statuts initiaux :

```text
provisioning
ready
provisioning_failed
archived
```

Les états internes Core tels que :

```text
generating
building
testing
publishing
migration_pending
```

n'appartiennent pas au Project Platform.

---

## Platform / Core boundary

Platform possède le SaaS Pilo.

Core possède les applications générées et leur lifecycle.

Platform peut appeler Core lorsqu'un invariant Platform le nécessite.

Exemple :

```text
create Project
    ↓
initialize Core App
    ↓
store coreAppId
```

Platform ne doit pas devenir un proxy générique devant Core.

Les concepts suivants restent Core :

- chat ;
- génération ;
- code ;
- commits ;
- versions ;
- publication ;
- migrations applicatives ;
- runtime ;
- données internes des Apps générées.

---

## Authentication and authorization

Better Auth répond à :

> Qui est l'utilisateur ?

Platform répond à :

> Dans quelle Organization agit-il et que peut-il faire ?

Ces responsabilités restent séparées.

Platform construit un contexte métier autorisé avant l'exécution des use cases.

---

## Subscription

1. Une Organization peut avoir un abonnement Pilo.
2. L'abonnement détermine notamment les capacités et ressources commerciales disponibles.
3. Les noms commerciaux des plans ne doivent pas être utilisés directement partout dans le métier.
4. Les capacités concrètes passent par le système d'Entitlements.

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
allocation de Acme Tokens
```

La modification des offres commerciales ne doit pas nécessiter de réécrire toute la logique produit.

---

# Acme Tokens

## Definition

Pilo possède sa propre unité de consommation :

```text
Acme Token
```

Un Acme Token n'est pas un token LLM.

Les deux notions doivent rester strictement distinctes.

### Technical token

Un token provenant d'un modèle IA représente une consommation technique mesurée par Core ou par le fournisseur du modèle.

### Acme Token

Un Acme Token est une unité commerciale propre à Pilo.

Il représente une part de la consommation globale de la plateforme.

---

## Allocation

Chaque utilisateur ou Organization dispose d'un nombre de Acme Tokens selon son abonnement.

La quantité allouée par plan sera déterminée ultérieurement selon notamment :

- le marché ;
- les offres concurrentes ;
- les usages réels ;
- les coûts réels de Pilo ;
- la marge cible ;
- le positionnement commercial.

Aucune quantité définitive n'est figée à ce stade.

---

## Composition économique

Le coût représenté par les Acme Tokens devra prendre en compte plusieurs catégories de coûts réels.

Au minimum :

```text
AI / Core usage
+
SaaS platform cost
+
deployment / runtime cost
```

D'autres catégories pourront être ajoutées si elles représentent une consommation réelle du produit.

---

## AI / Core cost

Core est responsable de mesurer la consommation technique liée à l'exécution des modèles et opérations de génération.

Cela peut inclure :

- input tokens ;
- output tokens ;
- cached tokens ;
- model utilisé ;
- provider ;
- appels IA ;
- autres ressources techniques liées à la génération.

Core ne définit pas la valeur commerciale d'un Acme Token.

---

## SaaS cost

Le modèle Acme Token pourra intégrer une part du coût de fonctionnement de la plateforme SaaS.

Cela peut inclure notamment :

- services Platform ;
- base de données ;
- stockage ;
- réseau ;
- services tiers ;
- observabilité ;
- services de support nécessaires au fonctionnement du produit.

La méthode exacte de répartition sera définie ultérieurement.

---

## Deployment and runtime cost

Le coût des Apps créées et exécutées par Pilo pourra également participer au calcul.

Cela peut inclure :

- sandbox ;
- build ;
- CPU ;
- mémoire ;
- stockage ;
- trafic ;
- deployment ;
- hosting ;
- durée d'exécution.

La formule exacte sera définie ultérieurement.

---

## Separation of responsibilities

La séparation suivante est obligatoire :

```text
Core
→ mesure les consommations techniques réelles

Platform
→ possède la logique commerciale Acme Tokens
```

Core ne doit pas connaître :

- le nombre de Acme Tokens attribué à un abonnement ;
- le pricing commercial ;
- la marge ;
- les règles de conversion finales ;
- le coût facturé au client.

Platform ne doit pas inventer les métriques techniques lorsque Core en est la source de vérité.

---

## Future usage model

Le détail du calcul fera l'objet d'un document séparé :

```text
USAGE.md
```

Ce document définira notamment :

- événements d'usage ;
- métriques remontées par Core ;
- coût réel ;
- règles de conversion ;
- versioning du pricing ;
- Acme Tokens consommés ;
- quotas ;
- allocations ;
- reset périodique éventuel ;
- dépassements ;
- facturation additionnelle éventuelle ;
- marge ;
- déduplication ;
- idempotence ;
- ledger d'usage.

Aucune formule définitive ne doit être introduite avant cette décision.

---

## Critical Acme Token invariants

1. Un Acme Token n'est jamais assimilé à un token LLM.
2. Core mesure la consommation technique réelle.
3. Platform possède la logique commerciale des Acme Tokens.
4. La formule de conversion ne doit pas être codée en dur dans Core.
5. L'allocation de tokens dépendra des plans et pourra évoluer.
6. Les coûts IA ne sont qu'une composante du coût Pilo.
7. Les coûts SaaS peuvent participer au calcul.
8. Les coûts de déploiement/runtime peuvent participer au calcul.
9. La formule commerciale doit pouvoir évoluer sans modifier Core.
10. Les consommations historiques devront être traçables avec la règle tarifaire utilisée au moment du calcul.
11. Les règles de calcul détaillées seront définies dans `USAGE.md`.
12. Tant que `USAGE.md` n'est pas validé, aucun agent ne doit inventer une formule arbitraire de Acme Tokens.

---

## Billing

1. Billing et Acme Tokens sont liés mais ne sont pas nécessairement la même chose.
2. Une allocation de tokens peut être comprise dans un abonnement.
3. Une consommation de tokens peut éventuellement déclencher du dépassement ou de la facturation additionnelle plus tard.
4. Ces règles commerciales ne sont pas encore fixées.
5. Le système doit donc éviter de supposer dès maintenant :
   - qu'un token a une valeur monétaire fixe ;
   - qu'un token correspond à un nombre fixe de tokens LLM ;
   - qu'un dépassement est automatiquement facturé.

---

## Usage

Platform sera la source de vérité pour l'usage commercial Pilo.

La conception détaillée du domaine Usage est volontairement différée.

À ce stade, le système doit uniquement préserver les frontières permettant de mettre en place ultérieurement :

```text
raw technical usage
        ↓
real cost
        ↓
Pilo pricing rules
        ↓
Acme Tokens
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
2. Platform traduit ces concepts vers son propre modèle métier.
3. La logique produit ne dépend pas directement des objets d'un provider de paiement.
4. Les événements externes doivent être validés et traités de manière idempotente.

---

## Deletion

Les règles de suppression doivent être définies domaine par domaine.

Ne jamais implémenter une suppression physique en cascade uniquement parce que la base le permet.

Les conséquences métier, d'audit, de facturation et d'historique doivent être définies avant suppression.

---

## Auditability

Les opérations sensibles doivent pouvoir être auditées.

Exemples :

- changement de Membership ;
- changement de rôle ;
- modification de subscription ;
- attribution de crédits/tokens ;
- modification d'ownership ;
- ajustement manuel de Acme Tokens ;
- actions admin futures ;
- opérations billing sensibles.

---

## General invariants

1. Platform est la source de vérité du SaaS.
2. Core est la source de vérité du lifecycle des Apps générées.
3. Les domaines ne contournent pas leurs frontières.
4. Les règles commerciales restent dans Platform.
5. Les métriques techniques restent chez le système qui les produit.
6. Les intégrations externes ne deviennent jamais automatiquement le modèle métier.
7. Les workflows distribués doivent être idempotents et récupérables.
8. Les abstractions sont introduites lorsqu'un besoin réel apparaît.
9. Un agent ne doit pas inventer une règle métier absente de ce document.
10. Toute décision importante non encore définie doit être laissée explicitement ouverte plutôt que supposée.