# Serveur Linux (sans Docker)

Turbo EA n'a pas besoin de Docker. Le backend est une application Python, le frontend est un ensemble de fichiers statiques, et les deux s'exécutent directement sur un serveur Linux, aux côtés de PostgreSQL et de nginx. Cette page installe cette pile sur un seul serveur, étape par étape, avec systemd pour maintenir le backend en fonctionnement.

Choisissez cette voie lorsque les conteneurs sont interdits ou non souhaités sur le serveur. Là où Docker est disponible, [Docker Compose](../getting-started/setup.md) est plus rapide à installer et à mettre à niveau, car les images arrivent déjà construites et vérifiées.

Les trois fichiers de configuration utilisés par cette page se trouvent dans [`deploy/bare-metal/`](https://github.com/<your-account>/turbo-ea/tree/main/deploy/bare-metal) dans le dépôt, prêts à être copiés :

| Fichier | Installé comme | Rôle |
|---|---|---|
| `turbo-ea.env.example` | `/etc/turbo-ea/turbo-ea.env` | Les paramètres du backend |
| `turbo-ea-backend.service` | `/etc/systemd/system/turbo-ea-backend.service` | Exécute le backend comme service |
| `nginx-turbo-ea.conf` | `/etc/nginx/sites-available/turbo-ea` | HTTPS, en-têtes de sécurité, l'application et l'éditeur de diagrammes |

## Comment les éléments s'articulent

```mermaid
flowchart LR
    U[Browser] -->|HTTPS 443| N[nginx]
    N -->|/api/| B[Backend — uvicorn<br/>127.0.0.1:8000, one process]
    N -->|/drawio/| D["Diagram editor files<br/>/var/www/turbo-ea/drawio"]
    N -->|everything else| H["The built app<br/>/var/www/turbo-ea/html"]
    B --> P[(PostgreSQL<br/>localhost:5432)]
    B --> F[(backend/data<br/>uploads and extensions)]
```

Seul nginx est accessible depuis le réseau. Le backend écoute sur `127.0.0.1` et PostgreSQL sur `localhost`.

**Il s'agit d'une installation de production, pas de l'environnement de développement.** L'environnement de développement décrit dans [CONTRIBUTING](https://github.com/<your-account>/turbo-ea/blob/main/CONTRIBUTING.md) lance `uvicorn --reload` et le serveur de développement Vite (`npm run dev`), qui servent le code source non compilé et sont destinés à une personne qui modifie le code. Ici, le frontend est compilé une fois en fichiers statiques servis par nginx, le backend s'exécute comme service sans `--reload`, et nginx ajoute HTTPS, les en-têtes de sécurité et l'éditeur de diagrammes.

## Prérequis

| Composant | Version | Remarques |
|---|---|---|
| Linux | Ubuntu 24.04 LTS ou Debian 12 | Les commandes ci-dessous utilisent `apt`. Les systèmes de la famille RHEL fonctionnent de la même façon avec `dnf` et leurs propres noms de paquets. |
| CPU, mémoire, disque | 2 vCPU, 4 Go de RAM, 20 Go de disque | Suffisant pour démarrer. La compilation du frontend à elle seule nécessite environ 4 Go de mémoire. |
| PostgreSQL | 18 | La version que le projet teste et livre. |
| Python | 3.11 ou ultérieur | 3.12 recommandé (version par défaut d'Ubuntu 24.04). |
| Node.js | 24, avec npm 11 | Uniquement pour **compiler** le frontend ; voir [Compiler sur une autre machine](#building-on-another-machine). |
| nginx | 1.22 ou ultérieur | Le paquet de la distribution suffit. |
| git | n'importe laquelle | Récupère le code et l'éditeur DrawIO. |
| Certificat TLS | — | Fourni par l'autorité de certification de votre organisation, ou par Let's Encrypt si le serveur est joignable depuis Internet. |

Chaque commande de cette page est exécutée par un utilisateur disposant de `sudo`.

## 1. Installer les paquets système

```bash
sudo apt update
sudo apt install -y git nginx python3 python3-venv python3-dev build-essential \
    curl ca-certificates rsync

# PostgreSQL 18, from the PostgreSQL project's own repository
sudo apt install -y postgresql-common
sudo /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y
sudo apt install -y postgresql-18

# Node.js 24 (only needed to build the frontend)
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt install -y nodejs
node --version   # v24.x
npm --version    # 11.x
```

Sous Debian 12, le Python du système est en version 3.11, ce qui est pris en charge.

## 2. Créer le compte de service et récupérer le code

Le backend s'exécute sous son propre compte non privilégié, `turboea`, qui possède le code et rien d'autre.

```bash
if id turboea >/dev/null 2>&1; then
    sudo usermod --home /opt/turbo-ea turboea
else
    sudo useradd --system --home-dir /opt/turbo-ea --shell /usr/sbin/nologin turboea
fi
sudo install -d -m 755 -o turboea -g turboea /opt/turbo-ea

sudo -u turboea -H git clone https://github.com/<your-account>/turbo-ea.git /opt/turbo-ea/src
```

Ces commandes fonctionnent aussi lorsqu'un compte `turboea` existe déjà, par exemple après une tentative précédente : elles déplacent son répertoire personnel vers `/opt/turbo-ea`, et `install -d` attribue ce répertoire à `turboea` même si root l'a créé en premier. Chaque commande de cette page exécutée en tant que `turboea` utilise `-H`, afin que git, pip et npm gardent leurs caches dans ce répertoire personnel.

Pour installer une version précise plutôt que le code le plus récent, récupérez son tag :

```bash
cd /opt/turbo-ea/src
sudo -u turboea -H git checkout vX.Y.Z
```

Le reste de cette page suppose que le code se trouve dans `/opt/turbo-ea/src`. Si vous choisissez un autre emplacement, adaptez les chemins dans `turbo-ea-backend.service`.

!!! tip "Pas d'accès à Internet sur le serveur"
    Clonez le dépôt sur une machine qui y a accès, copiez le dossier vers `/opt/turbo-ea/src`, puis exécutez `sudo chown -R turboea:turboea /opt/turbo-ea/src`. Les étapes 4 et 6 téléchargent aussi des paquets ; voir [Compiler sur une autre machine](#building-on-another-machine).

## 3. Créer la base de données

```bash
sudo -u postgres psql <<'SQL'
CREATE USER turboea WITH PASSWORD 'replace-with-a-strong-password';
CREATE DATABASE turboea OWNER turboea;
\c turboea
CREATE EXTENSION IF NOT EXISTS pgcrypto;
SQL
```

Ne créez aucune table : le backend crée tout le schéma au premier démarrage. `pgcrypto` est utilisé par certaines mises à niveau du schéma. Le créer ici, en tant que superutilisateur PostgreSQL, garantit que ces mises à niveau ne dépendent jamais des privilèges du compte applicatif.

La configuration par défaut de PostgreSQL sur Ubuntu et Debian accepte déjà les connexions par mot de passe depuis `localhost`, ce que le backend utilise.

## 4. Installer le backend

```bash
cd /opt/turbo-ea/src/backend
sudo -u turboea -H python3 -m venv .venv
sudo -u turboea -H .venv/bin/pip install --upgrade pip
sudo -u turboea -H .venv/bin/pip install .
sudo -u turboea -H mkdir -p data
```

Le dossier `data` contient les pièces jointes, les extensions installées et les paquets de transfert d'espace de travail. C'est le seul dossier dans lequel le backend écrit, et il doit être sauvegardé avec la base de données.

## 5. Configurer et démarrer le backend

Installez le fichier de paramètres, lisible uniquement par root et par le groupe `turboea` :

```bash
sudo install -d -m 750 -o root -g turboea /etc/turbo-ea
sudo install -m 640 -o root -g turboea \
    /opt/turbo-ea/src/deploy/bare-metal/turbo-ea.env.example /etc/turbo-ea/turbo-ea.env

# Generate the secret key
python3 -c "import secrets; print(secrets.token_urlsafe(64))"

sudo nano /etc/turbo-ea/turbo-ea.env
```

Définissez au minimum ces valeurs :

| Paramètre | Valeur |
|---|---|
| `SECRET_KEY` | La valeur qui vient d'être générée. Le backend refuse de démarrer tant que la valeur par défaut est présente. |
| `ALLOWED_ORIGINS` | L'adresse que les utilisateurs saisissent dans le navigateur, par exemple `https://ea.example.org`. Sans barre oblique finale. |
| `POSTGRES_PASSWORD` | Le mot de passe choisi à l'étape 3. |
| `TURBO_EA_BOOTSTRAP_ADMIN_EMAIL` | L'adresse e-mail du premier administrateur. |
| `TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD` | Son premier mot de passe : au moins 10 caractères, avec une majuscule et un chiffre. |

!!! warning "Conservez une copie de `SECRET_KEY` avec vos sauvegardes"
    La clé chiffre les secrets stockés, tels que les secrets client SSO et les mots de passe SMTP. Une base restaurée sur un serveur avec une autre clé ne peut pas les relire.

!!! danger "`RESET_DB=true` supprime toutes les données"
    Laissez `RESET_DB` et tous les paramètres `SEED_*` à `false`. Avec `RESET_DB=true`, le prochain démarrage supprime chaque table.

Installez ensuite le service et démarrez-le :

```bash
sudo install -m 644 /opt/turbo-ea/src/deploy/bare-metal/turbo-ea-backend.service \
    /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now turbo-ea-backend

sudo journalctl -u turbo-ea-backend -f        # Ctrl+C to stop following
curl -s http://127.0.0.1:8000/api/health      # {"status":"ok","version":"..."}
```

Le premier démarrage crée le schéma, ce qui prend un peu de temps. Lorsque `/api/health` répond, le backend est prêt.

!!! note "Exactement un processus backend"
    N'ajoutez pas `--workers` et ne lancez pas une seconde copie. Le flux de mises à jour en direct, le limiteur de débit des connexions et le cache des permissions résident dans la mémoire du processus, et les tâches planifiées (nettoyage de rétention, instantanés de KPI, tâches récurrentes) s'y exécutent. Un second processus scinderait les trois premiers et exécuterait chaque tâche deux fois.

## 6. Compiler le frontend et installer l'éditeur de diagrammes

```bash
cd /opt/turbo-ea/src/frontend
sudo -u turboea -H npm ci
sudo -u turboea -H NODE_OPTIONS=--max-old-space-size=4096 npm run build

sudo install -d -m 755 /var/www/turbo-ea
sudo rsync -a --delete dist/ /var/www/turbo-ea/html/
```

L'éditeur de diagrammes est DrawIO, servi depuis le même serveur. `scripts/e2e/install-drawio.sh` télécharge exactement la version utilisée par l'image Docker et lui applique les mêmes modifications. Exécutez-le en tant que `turboea`, puis copiez le résultat à sa place :

```bash
cd /opt/turbo-ea/src
sudo -u turboea -H bash scripts/e2e/install-drawio.sh /opt/turbo-ea/drawio-build
sudo rsync -a --delete /opt/turbo-ea/drawio-build/ /var/www/turbo-ea/drawio/
```

## 7. Configurer nginx et HTTPS

Placez le certificat (avec sa chaîne intermédiaire) et la clé privée :

```bash
sudo install -d -m 755 /etc/ssl/turbo-ea
sudo install -m 644 fullchain.pem /etc/ssl/turbo-ea/fullchain.pem
sudo install -m 600 privkey.pem   /etc/ssl/turbo-ea/privkey.pem
```

Installez le site en remplaçant `ea.example.org` par le nom du serveur :

```bash
sudo install -m 644 /opt/turbo-ea/src/deploy/bare-metal/nginx-turbo-ea.conf \
    /etc/nginx/sites-available/turbo-ea
sudo sed -i 's/ea\.example\.org/ea.your-company.org/g' /etc/nginx/sites-available/turbo-ea
sudo ln -s /etc/nginx/sites-available/turbo-ea /etc/nginx/sites-enabled/turbo-ea
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
```

Le fichier du site reproduit ce que servent les images Docker : les mêmes en-têtes de sécurité et la même Content-Security-Policy, la limite de téléversement de 21 Mo (2 Go pour les imports d'espace de travail), les réglages qui maintiennent ouvert le flux de mises à jour en direct, et les règles de cache pour l'application et l'éditeur. Des commentaires dans le fichier expliquent chaque partie.

!!! warning "Modifier le site nginx"
    Dans nginx, un `add_header` à l'intérieur d'un `location` remplace tous les en-têtes hérités du bloc server. C'est pourquoi chaque location du fichier répète l'ensemble complet des en-têtes de sécurité. Une location que vous ajoutez doit faire de même, sinon ses réponses partent sans aucun en-tête de sécurité.

Si un répartiteur de charge ou un autre reverse proxy se trouve devant ce serveur, décommentez les lignes `set_real_ip_from` dans le fichier du site et indiquez l'adresse du proxy. Sinon, le journal d'audit et la limitation de débit des connexions voient l'adresse du proxy pour chaque utilisateur.

N'autorisez que le trafic web et SSH dans le pare-feu :

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
```

## 8. Première connexion

1. Ouvrez `https://ea.your-company.org` et connectez-vous avec l'administrateur d'amorçage.
2. Changez votre mot de passe : ouvrez **Administration → Utilisateurs et rôles**, cliquez sur l'icône de modification de votre propre ligne et saisissez un nouveau mot de passe dans le champ **Mot de passe**.
3. Supprimez la ligne `TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD` de `/etc/turbo-ea/turbo-ea.env`, puis exécutez `sudo systemctl restart turbo-ea-backend`. L'amorçage n'agit que tant qu'aucun administrateur n'existe, mais le mot de passe ne doit pas rester sur le disque.
4. Créez les autres comptes sous **Administration → Utilisateurs et rôles** (voir [Utilisateurs et rôles](users.md)), ou connectez l'authentification unique (voir [Authentification et SSO](sso.md)).
5. Pour envoyer des e-mails de notification et des liens de réinitialisation de mot de passe, configurez l'e-mail sous **Administration → Paramètres** (voir [Paramètres généraux](settings.md#email)).

## 9. Vérifier l'installation

| Vérification | Ce qu'elle prouve |
|---|---|
| Créer une fiche, recharger la page, rouvrir la fiche. | Le backend et la base de données fonctionnent. |
| Ouvrir la fiche dans deux onglets du navigateur, la modifier dans l'un et observer la mise à jour de l'autre. | Le flux de mises à jour en direct traverse nginx. |
| Créer un diagramme, ajouter une forme et enregistrer. | L'éditeur de diagrammes est servi correctement. |
| Téléverser une pièce jointe sur une fiche, puis la télécharger. | Le dossier `data` est accessible en écriture. |
| Exécuter `curl -sI https://ea.your-company.org/` et chercher `content-security-policy` dans la sortie. | Les en-têtes de sécurité sont envoyés. |

## Serveurs sans accès à Internet { #offline }

Turbo EA fonctionne sans aucune connexion sortante. Quelques fonctionnalités facultatives tentent d'atteindre Internet ; chacune est désactivée ou signale simplement qu'elle est hors ligne :

- **Les notifications de mise à jour** vérifient chaque jour la présence d'une version plus récente. Désactivez-les sous [Administration → Paramètres → Notifications de mise à jour](settings.md#update-notifications).
- **L'onglet Boutique d'extensions** affiche une indication à la place du catalogue. Les extensions s'installent à partir de fichiers ; voir [Boutique d'extensions](extensions.md).
- **Les suggestions de description par IA** nécessitent un point de terminaison de modèle sur votre réseau ; laissez sinon `AI_AUTO_CONFIGURE=false`. Voir [Fonctionnalités IA](ai.md).
- **Les polices web** sont chargées depuis Google Fonts par le navigateur, non par le serveur. Sans accès, le navigateur utilise ses propres polices.

### Compiler sur une autre machine { #building-on-another-machine }

L'installation télécharge des paquets Python (étape 4), des paquets npm et DrawIO (étape 6). Lorsque le serveur ne peut pas atteindre ces sources, effectuez les téléchargements sur une machine Linux connectée, avec la même version de distribution et la même architecture de processeur, puis copiez les résultats :

- **Backend :** exécutez l'étape 4 sur la machine connectée au même chemin (`/opt/turbo-ea/src/backend`), puis copiez `.venv`. Un environnement virtuel ne fonctionne qu'au chemin où il a été créé.
- **Frontend :** exécutez `npm ci` et `npm run build`, puis copiez `frontend/dist/` vers `/var/www/turbo-ea/html/` sur le serveur. Le serveur n'a alors pas besoin de Node.js.
- **Éditeur de diagrammes :** exécutez `install-drawio.sh` et copiez le dossier obtenu vers `/var/www/turbo-ea/drawio/`.

## Sauvegardes

Sauvegardez deux éléments, et conservez `SECRET_KEY` avec eux :

1. **La base de données.**
2. **Le dossier `data`** (`/opt/turbo-ea/src/backend/data`) : pièces jointes, extensions installées et paquets de transfert qui ne sont pas dans la base de données.

Une tâche nocturne, avec 14 jours de rétention :

```bash
sudo install -d -m 700 -o postgres /var/backups/turbo-ea
sudo tee /etc/cron.d/turbo-ea-backup >/dev/null <<'CRON'
30 2 * * * postgres pg_dump -Fc turboea > /var/backups/turbo-ea/db-$(date +\%F).dump
40 2 * * * root tar -czf /var/backups/turbo-ea/data-$(date +\%F).tar.gz -C /opt/turbo-ea/src/backend data
50 2 * * * root find /var/backups/turbo-ea -type f -mtime +14 -delete
CRON
```

Copiez aussi les sauvegardes sur une autre machine ; une sauvegarde sur le même disque ne survit pas au disque.

Testez une restauration avant que des données réelles n'arrivent, puis périodiquement :

```bash
sudo -u postgres createdb turboea_restore_test
sudo -u postgres pg_restore -d turboea_restore_test /var/backups/turbo-ea/db-YYYY-MM-DD.dump
sudo -u postgres psql -d turboea_restore_test -c 'SELECT count(*) FROM cards;'
sudo -u postgres dropdb turboea_restore_test
```

Pour restaurer réellement : arrêtez le backend, supprimez et recréez la base `turboea` comme à l'étape 3, restaurez-y le dump avec `pg_restore -d turboea`, extrayez l'archive `data` dans `/opt/turbo-ea/src/backend/`, puis démarrez le backend. Plus de détails sur la reprise dans [Exploitation et mises à niveau](operations.md#rollback-and-recovery).

## Mise à niveau

Lisez d'abord le changelog de chaque version comprise entre la version installée et la version cible. Puis :

```bash
# 1. Back up
sudo -u postgres pg_dump -Fc turboea > /var/backups/turbo-ea/before-upgrade.dump
sudo tar -czf /var/backups/turbo-ea/data-before-upgrade.tar.gz -C /opt/turbo-ea/src/backend data

# 2. Fetch the new version
cd /opt/turbo-ea/src
sudo -u turboea -H git fetch --tags
sudo -u turboea -H git checkout vX.Y.Z

# 3. Backend: install, restart, watch the schema upgrade
cd backend
sudo -u turboea -H .venv/bin/pip install .
sudo systemctl restart turbo-ea-backend
sudo journalctl -u turbo-ea-backend -f

# 4. Frontend and editor: rebuild and copy
cd ../frontend
sudo -u turboea -H npm ci
sudo -u turboea -H NODE_OPTIONS=--max-old-space-size=4096 npm run build
sudo rsync -a --delete dist/ /var/www/turbo-ea/html/
cd ..
sudo -u turboea -H bash scripts/e2e/install-drawio.sh /opt/turbo-ea/drawio-build
sudo rsync -a --delete /opt/turbo-ea/drawio-build/ /var/www/turbo-ea/drawio/
```

Le backend applique les mises à niveau du schéma à son démarrage, avant de traiter les requêtes ; voir [Fonctionnement des mises à niveau](operations.md#how-upgrades-work-alembic-migrations).

!!! warning "Revenir en arrière avec la sauvegarde, pas avec un code plus ancien"
    Un code plus ancien ne doit jamais s'exécuter sur une base de données qu'un code plus récent a déjà mise à niveau. Pour revenir en arrière, restaurez `before-upgrade.dump` et l'archive des données, puis récupérez le tag précédent et recommencez les étapes 3 et 4.

## Dépannage

| Symptôme | Où regarder |
|---|---|
| Le backend ne démarre pas | `sudo journalctl -u turbo-ea-backend -n 100`. Les dernières lignes nomment le problème : le plus souvent le mot de passe de la base, la valeur par défaut de `SECRET_KEY` ou les règles du mot de passe d'amorçage. |
| `502 Bad Gateway` | Le backend ne s'exécute pas : `systemctl status turbo-ea-backend`. |
| La connexion ramène à la page de connexion | `ALLOWED_ORIGINS` doit correspondre exactement à l'adresse du navigateur, y compris `https://` et le port éventuel. |
| L'éditeur de diagrammes reste vide | `/var/www/turbo-ea/drawio/index.html` est absent : refaites la partie DrawIO de l'étape 6. |
| Les modifications des autres utilisateurs n'apparaissent qu'après un rechargement | La location `/api/` doit conserver `proxy_buffering off`. |
| Un téléversement échoue avec `413` | Le fichier dépasse la limite de 20 Mo pour les pièces jointes. |
| `npm ci` refuse le fichier de verrouillage | npm est antérieur à la version 11. Installez Node.js 24, qui fournit npm 11. |
| La compilation du frontend s'arrête sur une erreur de mémoire insuffisante | Conservez `NODE_OPTIONS=--max-old-space-size=4096` et assurez-vous que la machine dispose de 4 Go de mémoire libre. |

## Non couvert par cette page

- **Le serveur MCP**, qui permet aux assistants IA de travailler avec les données de Turbo EA, est un service distinct dans `mcp-server/`. Il est facultatif ; voir [Intégration MCP](mcp.md).
- **La publication de diagrammes sur d'autres sites web** nécessite des locations nginx supplémentaires (`/embed/`, `/drawio-embed/`) avec leurs propres règles d'intégration. Le fichier du site limite l'intégration au serveur lui-même.
- **Plusieurs serveurs ou haute disponibilité.** Le backend s'exécute volontairement comme un seul processus ; pour la redondance, appuyez-vous sur la réplication PostgreSQL et des sauvegardes restaurables plutôt que sur davantage de copies du backend.
