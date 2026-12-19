# Dernière Lueur

**▶ Jouer :** https://cheick.dev/game/derniere-lueur/ · présentation : https://cheick.dev/game/derniere-lueur/about · miroirs : https://cheickouedraogo.github.io/derniere-lueur/ et https://derniere-lueur.vercel.app/

Jeu de survie en 2.5D (isométrique) dans le navigateur. Le jour, tu explores une île noyée dans le brouillard pour ramener du bois, de la pierre, des cristaux et surtout **de l'huile**. La nuit, tu montes dans le phare et tu diriges son faisceau pour brûler les monstres qui l'attaquent. Si le phare tombe, la partie est perdue. Chaque nuit est plus dure que la précédente et la partie ne s'arrête qu'à ta défaite.

Le jeu est fait avec TypeScript et Canvas 2D, sans moteur de jeu. Les graphismes sont dessinés par le code et tout le son est synthétisé avec WebAudio : il n'y a aucune image ni aucun fichier audio.

## Son et musique

- **Musique générative** : elle est composée en direct par un séquenceur et change d'ambiance avec la partie (menu, jour, crépuscule, nuit, boss). La nuit, elle s'intensifie avec le nombre de monstres et l'état du phare : battement de cœur plus pressé, percussions, arpèges.
- **Ambiance** : vagues, vent et grillons la nuit, bourdonnement du faisceau qui monte quand on le concentre.
- **Bruitages** pour chaque action : pas, coups, récolte, coffre, sanctuaire, survivant sauvé, portail qui s'ouvre…
- Volumes de la musique et des effets réglables dans le menu pause (Échap), coupure totale avec M.

## Lancer

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # version statique dans dist/
```

Il se joue au clavier et à la souris. Sur téléphone ou tablette, un message indique que le jeu n'est pas jouable.

## Commandes

| Touche | Action |
| --- | --- |
| ZQSD / WASD / flèches | Se déplacer (selon la position des touches, AZERTY comme QWERTY) |
| Rester immobile près d'une ressource | Récolte automatique |
| Clic gauche | Frapper à l'épée de près, tirer à l'arc de loin · dans le phare : concentrer le faisceau |
| Souris (dans le phare) | Viser avec le faisceau |
| E | Interagir : monter dans le phare ou en descendre (seule touche pour en sortir), ouvrir un coffre, sauver un survivant… |
| Espace | Roulade |
| 1 à 5 | Choisir une construction · clic pour la poser · clic droit pour annuler |
| Clic droit | Démolir (rend une partie des ressources) |
| F | Réparer le bâtiment sous la souris |
| Tab | Panneau des survivants |
| N | Passer directement au crépuscule |
| H · M · Échap | Aide · son · pause |

## Mécaniques

- **Huile et lumière** : le phare brûle de l'huile pendant la nuit. Plus le réservoir est plein, plus sa lumière porte loin. Réservoir vide = phare éteint, et les ombres deviennent invincibles. Pour remplir le réservoir, il suffit de passer près du phare avec de l'huile sur soi.
- **Faisceau** : depuis le phare, tu vises avec la souris et le faisceau brûle les monstres. Garder le clic enfoncé le concentre : il fait plus de dégâts mais brûle plus d'huile.
- **Expéditions** : le brouillard cache le reste de l'île. On y trouve des nappes d'huile, des coffres, des réserves, des sanctuaires et des camps de survivants. Plus tu vas loin, plus le retour avant la nuit est risqué.
- **Bénédictions** : une carte à choisir parmi 3 à chaque aube, ainsi qu'avec les coffres, les sanctuaires et les boss. Il y en a 25, réparties en trois raretés. Une nouvelle donne coûte des cristaux.
- **Survivants** : on les sauve dans les camps, puis on leur donne un métier dans le panneau (Tab). Une icône au-dessus de leur tête indique ce qu'ils font, et le panneau affiche leur bilan :
  - 🪓 bûcheron et ⛏️ mineur
  - 🛢️ huilier, qui remplit le réservoir du phare
  - 🔦 gardien du faisceau
  - 🏹 archer
  - 🔧 réparateur
- **Arc** : à pied, un clic frappe à l'épée si un monstre est au contact, sinon tire une flèche vers la souris.
- **Séries** : chaque monstre abattu moins de 3 s après le précédent fait monter la série. Tous les 5, elle rapporte de l'huile et un cristal.
- **Élites** : dès la nuit 3, certains monstres arrivent entourés d'un halo doré. Ils sont plus coriaces et plus rapides, et lâchent 2 cristaux et 6 huile.
- **Interface** : cadran réduit en haut, jauges (huile, phare, vie) en bas à gauche, barre de construction qui affiche combien de bâtiments tu peux encore poser (×N), s'efface la nuit et disparaît dans le phare. Une astuce ne revient plus une fois le geste appris.
- **Fiches « Nouveau »** : chaque nouveauté (monstre, bâtiment, lieu, mécanique) est expliquée dans une fiche qui met le jeu en pause. On peut les faire réapparaître depuis l'aide.
- **Monstres** : un nouveau type apparaît régulièrement, et chacun a sa parade :
  - ombres, vulnérables seulement à la lumière
  - papillons volants
  - creuseurs qui passent sous les murs
  - kamikazes
  - porte-boucliers à prendre de dos
  - faux arbres
  - boss
- **Constructions** :
  - mur
  - torche
  - pointes
  - tourelle
  - rempart de pierre

  Elles se débloquent au fil des jours. Les murs bloquent les monstres mais pas toi : tu peux traverser tes propres constructions (en ralentissant), donc impossible de t'enfermer. Pour améliorer un bâtiment jusqu'au niveau 3, on reclique dessus avec le même outil : murs plus solides, torches qui brûlent et que les papillons ne peuvent plus éteindre, tourelles qui tirent sur deux cibles. Chaque coup reçu par le phare fait fuir de l'huile, et une nuit sans aucun coup rapporte des cristaux.

## Succès et classement

- **22 succès** (dont un secret) : survivre à 5, 10 ou 20 nuits, vaincre des boss, réussir des nuits parfaites, sauver des survivants, explorer l'île… Ils s'affichent en jeu dès qu'on les débloque et se consultent depuis le menu.
- **Classement** des 10 meilleures parties, avec le nom du joueur. Score = 1000 par nuit survécue + 10 par monstre + 150 par survivant sauvé + 500 par boss + 5 par construction.

## Sauvegarde

La partie est enregistrée automatiquement dans le `localStorage` du navigateur : toutes les 5 secondes, à la pause et quand l'onglet est fermé. Le record, le classement, les succès et les réglages du son y sont conservés à part.

## Structure

```
src/
  config.ts   équilibrage : bâtiments, monstres, cartes, métiers
  world.ts    génération procédurale de l'île
  flow.ts     champs de flux (Dijkstra) pour le déplacement des monstres
  game.ts     simulation : cycle jour/nuit, huile, faisceau, IA, combats
  render.ts   rendu isométrique, brouillard et éclairage de nuit
  ui.ts       interface HTML (HUD, cartes, survivants, menus)
  achievements.ts  succès, score et classement
  audio.ts    bruitages, ambiance et musique générative (WebAudio)
  save.ts     sauvegarde locale
  main.ts     boucle de jeu, états et entrées
```
