# Vercel / Netlify

Suivez les déploiements de vos projets **Vercel** et de vos sites **Netlify** depuis Gladys : chaque projet devient un appareil qui affiche l'état de son dernier déploiement, une scène peut réagir quand un déploiement échoue ou passe en ligne, et un widget de tableau de bord résume le tout.

L'intégration utilise les API cloud de Vercel et de Netlify : Gladys doit avoir accès à internet. Elle fonctionne dans tous les pays.

## Installation

1. Dans Gladys, ouvrez **Intégrations**, puis le store des intégrations externes.
2. Cherchez **Vercel / Netlify** et cliquez sur **Installer**.
3. Attendez le démarrage du conteneur : l'intégration apparaît dans la liste.

## Configuration

Renseignez au moins l'un des deux jetons ; laissez l'autre vide pour ignorer cette plateforme.

- **Jeton d'accès Vercel** : sur Vercel, ouvrez [Account settings → Tokens](https://vercel.com/account/tokens) et créez un jeton. Sa portée doit inclure le compte ou l'équipe à suivre.
- **ID d'équipe Vercel** (facultatif) : pour un compte d'équipe, collez l'identifiant de l'équipe (`team_...`, dans **Settings → General** de l'équipe). Vide : votre compte personnel.
- **Jeton d'accès Netlify** : sur Netlify, ouvrez [User settings → Applications → Personal access tokens](https://app.netlify.com/user/applications#personal-access-tokens) et créez un jeton.
- **Intervalle de rafraîchissement** : fréquence de lecture des déploiements, en secondes (300 par défaut, une minute minimum).

Enregistrez, puis cliquez sur **Tester la connexion** : le message indique combien de projets chaque plateforme a renvoyés, ou pourquoi elle a échoué (jeton refusé, plateforme injoignable). L'état de connexion de l'intégration indique la même chose.

Les jetons sont conservés par Gladys et envoyés uniquement à l'API de leur plateforme ; ils n'apparaissent jamais dans les logs.

## Appareils

Ouvrez l'onglet **Découverte** : chaque projet Vercel et chaque site Netlify (100 par plateforme au plus) est listé sous le nom `Vercel – <projet>` ou `Netlify – <site>`. Ajoutez ceux que vous voulez suivre. Chaque appareil a deux fonctionnalités :

| Fonctionnalité    | Contenu                                                                            |
| ----------------- | ---------------------------------------------------------------------------------- |
| Deployment status | État du dernier déploiement : `queued`, `building`, `ready`, `error` ou `canceled` |
| Build duration    | Durée de construction du dernier déploiement terminé, en secondes                  |

Le dernier déploiement est le plus récent, de production ou de prévisualisation. Un projet renommé reste le même appareil.

## Scènes et tableaux de bord

### Déclencheurs de scène

- **État de déploiement modifié** : un projet a un nouveau déploiement, ou son dernier déploiement a changé d'état. Filtres : projet, plateforme, nouvel état (par exemple `error` seulement) et environnement (production, prévisualisation). Variables disponibles dans la scène : nom du projet, plateforme, nouvel et ancien état, environnement, URL du déploiement, branche Git, message du commit et ID du déploiement. Exemple : _quand un déploiement de production échoue, m'envoyer un message avec le message du commit_.
- **Plateforme injoignable** : Vercel ou Netlify ne répond plus, ou refuse le jeton (expiré, révoqué). Filtre : plateforme. Variables : plateforme, jeton refusé (oui/non), erreur. Il se déclenche une fois par panne, et seulement pour une plateforme qui a déjà répondu.

Les états lus au démarrage de l'intégration servent de référence : un redémarrage ne déclenche rien.

### Actions de scène

- **Rafraîchir les déploiements** : lit les deux plateformes tout de suite. Sorties : nombre de projets, en ligne, en cours et en échec.
- **Lire l'état du déploiement** : dernier déploiement d'un projet choisi, tel que lu au dernier rafraîchissement. Sorties : état, en ligne (oui/non), environnement, URL, branche, message du commit, date de création.
- **Lancer un déploiement** : lance un nouveau déploiement de production d'un projet choisi — un redéploiement du dernier déploiement de production sur Vercel, un nouveau build sur Netlify. Sortie : l'ID du nouveau déploiement. Le jeton doit avoir les droits d'écriture.

### Widget de tableau de bord

Le widget **Déploiements** affiche le nombre de projets en ligne, en cours et en échec, la liste des projets avec l'état et la branche de leur dernier déploiement (échecs en premier, dix projets au plus) et un bouton **Rafraîchir**. Son réglage **Plateforme** permet de n'afficher que Vercel ou que Netlify.

## Aide

Une question, un problème ? Posez-la sur le [forum de la communauté Gladys](https://community.gladysassistant.com) ou ouvrez une issue sur le [dépôt GitHub](https://github.com/prohand/gladys-vercel-netlify/issues).
