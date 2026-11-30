# Marées noires

Jeu de stratégie multijoueur au tour par tour dans le navigateur, inspiré de *The Battle of Polytopia*.
Trois cultes rivaux se disputent un archipel lovecraftien où dort le Kraken. Seuls leurs phares percent encore la brume.

Rendu 3D isométrique avec [Three.js](https://threejs.org) : tous les modèles sont générés en code, sans fichier d'image ni de modèle à charger.
Le serveur Node fait tourner le même moteur de règles que le navigateur et arbitre les parties en ligne.

## Lancer le jeu

```bash
npm install
npm run dev      # http://localhost:5174 — jeu + serveur multijoueur
```

| Script          | Rôle                                                                 |
| --------------- | -------------------------------------------------------------------- |
| `npm run dev`   | serveur Node (WebSocket `/ws`) + Vite en mode développement          |
| `npm start`     | construit `dist/` puis le sert avec le serveur multijoueur           |
| `npm run client`| Vite seul (solo uniquement, sans serveur)                            |
| `npm test`      | tests des règles et du serveur (`node:test`, sans navigateur)        |

Variables : `PORT` (5174 par défaut), `DB_FILE` (base SQLite, `server/data/marees.db` par défaut).
Node 22.5 ou plus récent est nécessaire (SQLite intégré à Node).

### Mettre le jeu en ligne (Render)

Le fichier `render.yaml` décrit un service web Node gratuit sur [Render](https://render.com) :

1. Sur Render, *New → Blueprint*, puis choisir le dépôt GitHub du jeu.
2. Render lit `render.yaml`, construit le jeu (`npm run build`) et lance le serveur (`npm run serve`).
3. Le jeu est servi sur l'adresse donnée par Render ; le lobby est à `/?en-ligne`.

En offre gratuite, le serveur s'endort après 15 minutes sans visite (une trentaine de secondes pour se réveiller) et son disque n'est pas conservé : le classement et les rejeux repartent de zéro à chaque redéploiement.

### Tester le multijoueur sur une seule machine

Chaque navigateur garde son identité (jeton dans `localStorage`). Pour être deux joueurs dans le même navigateur, ouvre deux onglets avec un profil différent :

- `http://localhost:5174/?en-ligne&profil=alice`
- `http://localhost:5174/?en-ligne&profil=bob`

## Jeu en ligne

| Fonction           | Où                         | Comment                                                                                       |
| ------------------ | -------------------------- | --------------------------------------------------------------------------------------------- |
| **Lobby**          | Menu → *Jouer en ligne*    | pseudo, liste des salons en direct, création d'un salon (carte, taille, 2 ou 3 cultes, IA, temps par tour), choix du culte, lancement par l'hôte |
| **Matchmaking**    | *Partie rapide*            | file d'attente qui réunit deux joueurs d'Elo proche (l'écart toléré s'élargit avec l'attente) ; l'IA joue le troisième culte |
| **Temps réel**     | en partie                  | chaque action passe par le serveur, qui la vérifie et la diffuse aussitôt à tous ; minuteur par tour (le serveur finit le tour d'un joueur absent) ; reconnexion automatique |
| **Classement Elo** | Menu → *Classement*        | Elo à plusieurs joueurs (chaque paire de joueurs humains compte comme un duel), K = 32, à partir de 1200 |
| **Rejeu**          | Menu → *Rejeux*, `?rejeu=ID` | chaque partie terminée est sauvegardée (graine + actions) et se rejoue action par action : lecture, pause, pas à pas, tour suivant, vitesse ×1 à ×8, vue de chaque culte ou toute la carte |
| **Spectateur**     | *Regarder* dans un salon   | on s'inscrit avant la partie, sans prendre de place (3 joueurs au plus, spectateurs en plus) ; un joueur éliminé devient spectateur ; vue au choix : toute la carte, ou la brume de chaque culte |

Le moteur est **déterministe** : même graine + mêmes actions = même partie. Le serveur garde la vraie partie et chaque navigateur rejoue les actions reçues sur sa copie. C'est aussi ce qui rend les rejeux et le mode spectateur exacts.

## Règles en bref

- **Huile** : chaque phare en produit autant que son niveau (+1 pour la capitale, +1 avec un atelier, +2 par ambassade).
- **Brume** : elle ne se lève qu'autour de tes fidèles et de tes phares.
- **Sanctuaires** : amène un fidèle sur un sanctuaire (ou un phare ennemi), attends le tour suivant, puis allume-y le feu de ton culte.
- **Récolte** : une troupe qui commence son tour sur une ressource de ton territoire la récolte (basalte, jardins de goémon, mines de jais, épaves, reliques ; nacre et bancs aveugles en bateau). Les points de lumière font grandir le phare.
- **Récompenses** : à chaque niveau, le phare offre un choix — atelier ou éclaireur, remparts ou trésor, rayonnement ou ferveur, monument ou avatar.
- **Compétences** : retranchement (défense du phare et des remparts), repli (bouger après avoir frappé), acharnement (frapper de nouveau après une victoire), éclaboussure (dégâts aux voisins). **Vétéran** après trois victoires : +5 PV et soin complet.
- **Cultes** : chacun a un savoir de départ, un avantage et une unité propre — Lanterne (vision +1, Porte-Fanal), Récif (bateaux plus rapides, Plongeur amphibie), Veilleurs Pâles (soins renforcés, Voilé invisible).
- **Ruines** : à fouiller pour de l'huile, un savoir oublié, un fidèle, une carte ou de la lumière.
- **Constructions** : ports, fanaux (petits phares), routes (vitesse doublée dans ton territoire), fumoirs et fonderies (points selon les ressources voisines).
- **Diplomatie** : paix (on ne peut plus s'attaquer ; la rompre coûte les fidèles présents chez l'autre), ambassades dans les capitales voisines.
- **Mer** : on embarque au port ; la barque devient navire noir puis nef abyssale.
- **Kraken** : au tour 5, puis tous les 4 tours, des remous annoncent une baie ; au tour suivant il y frappe et laisse des tentacules.
- **Cartes** : cinq types tirés au hasard, chacun avec son thème (Innsmouth, Montagnes hallucinées, Jardins de Yuggoth, Cimetière des navires, R'lyeh).
- **Victoire** : dernier culte allumé, Éveil du Dormeur, ou meilleur score au tour 30.

**Contrôles** : clic pour sélectionner, se déplacer ou attaquer · glisser pour déplacer la carte · molette ou pincement pour zoomer · `Entrée` fin du tour · `T` savoirs · `Tab` unité suivante · `Échap` désélectionner.

## Architecture

```
server/
├── index.js        # serveur HTTP (Vite en dev, dist/ en prod) + WebSocket /ws
├── lobby.js        # joueurs, salons, matchmaking, parties arbitrées, IA côté serveur
├── elo.js          # classement Elo à plusieurs joueurs
└── db.js           # SQLite : joueurs, Elo, parties terminées (rejeux)
src/
├── core/           # moteur de règles pur, partagé par le navigateur et le serveur
│   ├── data.js     # cultes, unités, savoirs, récompenses, équilibrage
│   ├── map.js      # génération des cinq types d'archipel
│   ├── game.js     # règles (déplacements, combat, économie, diplomatie, Kraken, tours)
│   ├── actions.js  # actions sérialisables : ce que le serveur vérifie et diffuse
│   ├── ai.js       # IA (un générateur d'actions)
│   └── rng.js      # aléatoire déterministe à graine
├── net/
│   ├── client.js   # connexion WebSocket, identité, reconnexion
│   └── online.js   # lobby, partie en ligne, spectateur, rejeu, classement
├── three/          # rendu 3D (scène, modèles, thèmes, styles des cultes, attaques)
├── ui/             # interface (panneaux, savoirs, sceaux)
├── session.js      # monte une partie à l'écran (rendu, interface, contrôles, fin)
└── main.js         # menu et partie solo
tests/              # règles, rejouabilité, serveur (salons, matchmaking, Elo, rejeux)
```
