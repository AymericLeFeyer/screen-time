<div align="center">

<img src="web/public/icon.svg" alt="" width="72" />

# Screen Time

**Tous tes écrans, au même endroit.**<br/>
iPhone, iPad, Mac, PlayStation et Plex : le temps passé, ce qui le prend, et l’heure à laquelle les écrans s’éteignent le soir.

[![Image Docker](https://github.com/aymericlefeyer/screen-time/actions/workflows/release.yml/badge.svg?branch=main)](https://github.com/aymericlefeyer/screen-time/actions/workflows/release.yml)
![Node ≥ 24](https://img.shields.io/badge/node-%E2%89%A5%2024-417e38?logo=nodedotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-2b4593?logo=typescript&logoColor=white)
![Auto-hébergé](https://img.shields.io/badge/auto--h%C3%A9berg%C3%A9-SQLite%20%2B%20Docker-2f7a4d?logo=docker&logoColor=white)
[![Vibe Design](https://img.shields.io/badge/Vibe%20Design-1.9.0-0ea5e9)](https://github.com/AymericLeFeyer/vibe-design)

<br/>

<img src=".github/assets/controle.png" alt="Centre de contrôle : scan rétinien de la journée, temps par catégorie et par appareil, indices du jour" width="900" />

</div>

## Ce que ça fait

<table>
<tr>
<td width="50%" valign="top">

### 👁️ Le centre de contrôle
Un scan rétinien de la journée : le temps par catégorie et par appareil autour de l’œil, la nuit sans écran, « En bref » qui compare à tes habitudes, et trois indices (sobriété, coupure, focus) dont la carte explique le calcul.

</td>
<td width="50%" valign="top">

### 🗂️ Chaque app à sa place
Travail, jeu, divertissement, messages et réseaux, utilitaires : chaque app se range dans une catégorie, que tu peux corriger, pour voir la part de chacune jour par jour.

</td>
</tr>
<tr>
<td valign="top">

### 🌙 L’heure où tout s’éteint
Dernier écran du soir, premier du matin : la coupure de la nuit et son évolution sur 30 jours.

</td>
<td valign="top">

### 🎮 PS5 et Plex aussi
Les sessions de jeu (via Home Assistant) et les visionnages Plex comptent avec le reste, avec leurs heures et leurs jours habituels.

</td>
</tr>
</table>

## En images

<table>
<tr>
<td width="50%"><img src=".github/assets/journee.png" alt="Journée : temps d’écran, parts par catégorie avec les apps qui pèsent le plus, nuit et frise par appareil" /></td>
<td width="50%"><img src=".github/assets/tendances.png" alt="Tendances sur 30 jours : temps par jour et par catégorie, répartition, heure d’extinction des écrans" /></td>
</tr>
<tr>
<td><img src=".github/assets/plex.png" alt="Plex : temps de visionnage par jour, heures et jours habituels" /></td>
<td><img src=".github/assets/ps5.png" alt="PS5 : temps de jeu par jour, heures habituelles et jeux joués" /></td>
</tr>
<tr>
<td><img src=".github/assets/controle-clair.png" alt="Centre de contrôle en thème clair" /></td>
<td><img src=".github/assets/apps.png" alt="Apps : chaque app rangée dans une catégorie, avec son temps sur 30 jours" /></td>
</tr>
</table>

<p align="center"><img src=".github/assets/mobile-controle.png" alt="Centre de contrôle sur mobile" width="300" /></p>

Thème sombre, clair ou celui du système ; sur téléphone, la navigation passe en bas de l’écran.

## Sources

- **Apple** : un agent sur le Mac (`agent/agent.ts`, lancé chaque minute par launchd : il envoie toutes les heures, ou tout de suite quand on clique sur Rafraîchir) lit les flux « Biome » de macOS :
  `ScreenTime.AppUsage` pour le Mac (le décompte officiel), `App.InFocus/remote/*` pour l'iPhone et l'iPad, que le Mac reçoit par iCloud
  quand « Partager entre les appareils » est activé dans Temps d'écran. Ces données arrivent avec quelques heures de retard.
  L'agent a besoin de l'« Accès complet au disque ».
- **Home Assistant** : l'historique d'entités (par exemple `media_player.*_ps5_console`) ; tant qu'une entité n'est pas éteinte, l'écran compte, et le titre (jeu, programme) devient l'« app ».
- **Plex** : les lectures en cours sur le serveur, relevées chaque minute, filtrées sur un compte.

Le total d'une journée est la réunion des sessions de tous les appareils : regarder Plex sur l'iPad ne compte qu'une fois.

## Installer l'agent sur le Mac

Dans Réglages, la commande à lancer est prête à copier :

```bash
bash agent/install.sh http://<serveur>:3250 <jeton>
```

puis donner l'« Accès complet au disque » à `~/Library/Application Support/screen-time/bin/node` (copie dédiée de Node).
Essai sans rien envoyer : `npm run agent -- --dry-run`. Désinstaller : `bash agent/install.sh --uninstall`.

## Développement

```bash
npm install
npm run dev        # API sur :3000
npm run dev:web    # interface (Vite)
npm test && npm run typecheck
```

Node 24+ exécute le TypeScript directement. Données dans `data/` (SQLite). Les tests n'utilisent que des données synthétiques.

Les captures de ce README se refont avec `npm run screenshots` : ~45 jours de données inventées (`server/seed.ts`) sur un serveur temporaire, sans appel à Home Assistant ni à Plex, photographiés par Playwright (Chromium ; `PW_CHANNEL=chrome` pour le navigateur de la machine).

## Déploiement

Chaque push sur `main` publie l'image `ghcr.io/aymericlefeyer/screen-time` ; la stack Dockhand `screen-time` (port 3250) la tire.
