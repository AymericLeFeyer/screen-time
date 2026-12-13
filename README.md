# Screen Time

Le temps d'écran de tous mes appareils, au même endroit : iPhone, iPad et Mac (le temps d'écran d'Apple), PlayStation (via Home Assistant) et Plex.
Chaque app se range dans une catégorie (travail, jeu, divertissement, réseaux sociaux…) pour voir la part de chacune, jour par jour, et l'heure à laquelle les écrans s'éteignent le soir.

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

## Déploiement

Chaque push sur `main` publie l'image `ghcr.io/aymericlefeyer/screen-time` ; la stack Dockhand `screen-time` (port 3250) la tire.
