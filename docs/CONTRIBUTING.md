# Platform — Contribution Workflow

## Mandatory workflow

Toute modification du repository suit obligatoirement ce workflow :

```text
Issue
  ↓
Branch
  ↓
Implementation
  ↓
Tests
  ↓
Commits
  ↓
Merge Request
  ↓
Review
  ↓
Merge
```

Aucun changement ne doit être développé directement sur `main`.

Aucun agent ne doit merger lui-même une Merge Request sauf instruction explicite.

---

## 1. Issue first

Avant de commencer à coder, créer ou identifier une Issue correspondant au travail à réaliser.

L'Issue est la source de vérité pour la tâche.

Elle doit au minimum contenir :

- contexte ;
- objectif ;
- scope ;
- critères d'acceptation ;
- contraintes connues ;
- dépendances éventuelles.

Pour les tâches issues de `platform_needs.md`, l'agent doit :

1. analyser le besoin ;
2. créer l'Issue correspondante ;
3. référencer le besoin concerné ;
4. seulement ensuite commencer l'implémentation.

Une tâche suffisamment large doit être découpée en plusieurs Issues plutôt qu'en une modification massive.

---

## 2. Branch

Créer une branche depuis `main` après création de l'Issue.

Convention :

```text
<type>/<issue-id>-<short-description>
```

Exemples :

```text
feat/123-create-project
fix/184-project-tenant-isolation
chore/201-add-commitlint
refactor/231-project-repository
```

Ne jamais travailler directement sur :

```text
main
```

---

## 3. Implementation

Avant d'écrire du code, lire :

```text
CLAUDE.md
docs/ARCHITECTURE.md
docs/DOMAIN_RULES.md
docs/STACK.md
docs/TESTING.md
docs/SECURITY.md
docs/API.md
docs/DEPLOY.md
```

L'implémentation doit rester dans le scope de l'Issue.

Ne pas ajouter des fonctionnalités adjacentes non demandées uniquement parce qu'elles semblent utiles.

---

## 4. Commits

Les commits suivent Conventional Commits.

Formats autorisés :

```text
feat(scope): description
fix(scope): description
refactor(scope): description
test(scope): description
docs(scope): description
chore(scope): description
build(scope): description
ci(scope): description
perf(scope): description
```

Le scope est le nom d'un package (`api`, `worker`, `migrate`, `database`, `projects`…) ou `repo`, `ci`, `deps`, `docs`. Un nouveau package ajoute son scope dans `commitlint.config.mjs` (vérifié par `tools/architecture`).

Exemples :

```text
feat(projects): add project creation
fix(identity): enforce organization membership
test(projects): cover tenant isolation
docs(deploy): document provider migration
chore(repo): configure commitlint
```

Les commits doivent représenter une modification cohérente.

Éviter :

```text
update
fix stuff
changes
wip
final
try again
```

---

## 5. Commit validation

Les messages de commit sont validés automatiquement avec :

```text
commitlint
```

et un hook Git :

```text
commit-msg
```

Un commit non conforme doit être refusé localement.

La CI doit également vérifier les commits afin que le contrôle ne dépende pas uniquement des hooks locaux.

---

## 6. Merge Request

Une fois l'implémentation terminée, l'agent crée une Merge Request.

La MR doit référencer l'Issue correspondante.

Elle doit contenir au minimum :

### Summary

Ce qui a été implémenté.

### Why

Pourquoi ce changement est nécessaire.

### Changes

Principales modifications techniques.

### Database

Indiquer :

- aucune modification ;
- ou migrations ajoutées.

### API

Indiquer :

- nouveaux endpoints ;
- endpoints modifiés ;
- changement OpenAPI éventuel.

### Tests

Lister les tests ajoutés et exécutés.

### Risks

Risques ou implications particulières.

### Issue

Référence de l'Issue.

---

## 7. Never merge directly

Les agents ne doivent jamais :

```text
push directement sur main
merge une MR automatiquement
force-push main
contourner les protections de branche
```

Le workflow s'arrête à :

```text
Merge Request ready for review
```

Le merge nécessite une validation séparée.

---

## 8. Definition of done before MR

Avant de créer la Merge Request :

```text
lint
typecheck
unit tests
integration tests
build
```

doivent passer lorsque pertinents.

Vérifier également :

- migrations ;
- OpenAPI ;
- architecture boundaries ;
- tenant isolation ;
- absence de secrets ;
- absence de dépendances circulaires.

---

## 9. Branch protection

`main` doit être protégée au niveau du gestionnaire Git.

Configuration cible :

- direct push interdit ;
- Merge Request obligatoire ;
- pipeline obligatoire ;
- branche à jour avant merge si nécessaire ;
- au moins une review humaine ;
- suppression automatique de la branche après merge.

La protection serveur reste la vraie garantie.

Les règles documentaires et hooks locaux sont des protections supplémentaires.

---

## 10. Agent workflow

Pour chaque nouvelle tâche :

```text
1. Read task
2. Read repository documentation
3. Inspect existing code
4. Create Issue
5. Create branch from main
6. Implement
7. Test
8. Commit using Conventional Commits
9. Push branch
10. Create Merge Request
11. Report result
12. Stop
```

L'agent ne merge pas la MR.

---

## Principle

```text
No Issue
→ No implementation

No branch
→ No code change

No tests
→ No Merge Request

No review
→ No merge
```