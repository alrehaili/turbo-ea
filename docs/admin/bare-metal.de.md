# Linux-Server (ohne Docker)

Turbo EA benötigt kein Docker. Das Backend ist eine Python-Anwendung, das Frontend besteht aus statischen Dateien, und beides läuft direkt auf einem Linux-Server neben PostgreSQL und nginx. Diese Seite installiert diesen Stack Schritt für Schritt auf einem Server, wobei systemd das Backend am Laufen hält.

Wählen Sie diesen Weg, wenn Container auf dem Server nicht erlaubt oder nicht gewünscht sind. Wo Docker verfügbar ist, lässt sich [Docker Compose](../getting-started/setup.md) schneller installieren und aktualisieren, da die Images bereits gebaut und geprüft geliefert werden.

Die drei Konfigurationsdateien, die diese Seite verwendet, liegen im Repository unter [`deploy/bare-metal/`](https://github.com/<your-account>/turbo-ea/tree/main/deploy/bare-metal) und können direkt kopiert werden:

| Datei | Installiert als | Zweck |
|---|---|---|
| `turbo-ea.env.example` | `/etc/turbo-ea/turbo-ea.env` | Die Einstellungen des Backends |
| `turbo-ea-backend.service` | `/etc/systemd/system/turbo-ea-backend.service` | Führt das Backend als Dienst aus |
| `nginx-turbo-ea.conf` | `/etc/nginx/sites-available/turbo-ea` | HTTPS, Sicherheits-Header, die App und der Diagramm-Editor |

## Wie alles zusammenspielt

```mermaid
flowchart LR
    U[Browser] -->|HTTPS 443| N[nginx]
    N -->|/api/| B[Backend — uvicorn<br/>127.0.0.1:8000, one process]
    N -->|/drawio/| D["Diagram editor files<br/>/var/www/turbo-ea/drawio"]
    N -->|everything else| H["The built app<br/>/var/www/turbo-ea/html"]
    B --> P[(PostgreSQL<br/>localhost:5432)]
    B --> F[(backend/data<br/>uploads and extensions)]
```

Nur nginx ist aus dem Netzwerk erreichbar. Das Backend lauscht auf `127.0.0.1` und PostgreSQL auf `localhost`.

**Dies ist eine Produktionsinstallation, nicht die Entwicklungsumgebung.** Die Entwicklungsumgebung in [CONTRIBUTING](https://github.com/<your-account>/turbo-ea/blob/main/CONTRIBUTING.md) startet `uvicorn --reload` und den Vite-Entwicklungsserver (`npm run dev`), die ungebauten Quellcode ausliefern und für eine einzelne Person gedacht sind, die Code bearbeitet. Hier wird das Frontend einmal zu statischen Dateien gebaut, die nginx ausliefert, das Backend läuft ohne `--reload` als Dienst, und nginx ergänzt HTTPS, die Sicherheits-Header und den Diagramm-Editor.

## Voraussetzungen

| Komponente | Version | Hinweise |
|---|---|---|
| Linux | Ubuntu 24.04 LTS oder Debian 12 | Die folgenden Befehle verwenden `apt`. Systeme der RHEL-Familie funktionieren genauso mit `dnf` und ihren eigenen Paketnamen. |
| CPU, Arbeitsspeicher, Festplatte | 2 vCPU, 4 GB RAM, 20 GB Festplatte | Genug für den Anfang. Allein der Frontend-Build benötigt etwa 4 GB Arbeitsspeicher. |
| PostgreSQL | 18 | Die Version, die das Projekt testet und ausliefert. |
| Python | 3.11 oder höher | 3.12 empfohlen (Standard in Ubuntu 24.04). |
| Node.js | 24, mit npm 11 | Nur zum **Bauen** des Frontends; siehe [Auf einem anderen Rechner bauen](#building-on-another-machine). |
| nginx | 1.22 oder höher | Das Paket der Distribution genügt. |
| git | beliebig | Lädt den Code und den DrawIO-Editor. |
| TLS-Zertifikat | — | Von der Zertifizierungsstelle Ihrer Organisation oder von Let's Encrypt, wenn der Server aus dem Internet erreichbar ist. |

Jeder Befehl auf dieser Seite wird von einem Benutzer mit `sudo` ausgeführt.

## 1. Systempakete installieren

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

Unter Debian 12 ist das System-Python 3.11, was unterstützt wird.

## 2. Dienstkonto anlegen und Code abrufen

Das Backend läuft unter einem eigenen, unprivilegierten Konto `turboea`, dem der Code gehört und sonst nichts.

```bash
if id turboea >/dev/null 2>&1; then
    sudo usermod --home /opt/turbo-ea turboea
else
    sudo useradd --system --home-dir /opt/turbo-ea --shell /usr/sbin/nologin turboea
fi
sudo install -d -m 755 -o turboea -g turboea /opt/turbo-ea

sudo -u turboea -H git clone https://github.com/<your-account>/turbo-ea.git /opt/turbo-ea/src
```

Diese Befehle funktionieren auch, wenn bereits ein Konto `turboea` existiert, etwa aus einem früheren Versuch: Sie verlegen dessen Home-Verzeichnis nach `/opt/turbo-ea`, und `install -d` übergibt dieses Verzeichnis an `turboea`, auch wenn root es zuerst angelegt hat. Jeder Befehl auf dieser Seite, der als `turboea` läuft, verwendet `-H`, damit git, pip und npm ihre Caches in diesem Home-Verzeichnis ablegen.

Um ein bestimmtes Release statt des neuesten Codes zu installieren, checken Sie dessen Tag aus:

```bash
cd /opt/turbo-ea/src
sudo -u turboea -H git checkout vX.Y.Z
```

Der Rest dieser Seite geht davon aus, dass sich der Code in `/opt/turbo-ea/src` befindet. Wenn Sie einen anderen Ort wählen, passen Sie die Pfade in `turbo-ea-backend.service` entsprechend an.

!!! tip "Kein Internetzugang auf dem Server"
    Klonen Sie das Repository auf einem Rechner mit Zugang, kopieren Sie den Ordner nach `/opt/turbo-ea/src` und führen Sie dann `sudo chown -R turboea:turboea /opt/turbo-ea/src` aus. Die Schritte 4 und 6 laden ebenfalls Pakete herunter; siehe [Auf einem anderen Rechner bauen](#building-on-another-machine).

## 3. Datenbank anlegen

```bash
sudo -u postgres psql <<'SQL'
CREATE USER turboea WITH PASSWORD 'replace-with-a-strong-password';
CREATE DATABASE turboea OWNER turboea;
\c turboea
CREATE EXTENSION IF NOT EXISTS pgcrypto;
SQL
```

Legen Sie keine Tabellen an: Das Backend erstellt beim ersten Start das gesamte Schema. `pgcrypto` wird von einigen Schema-Upgrades verwendet. Wird es hier als PostgreSQL-Superuser angelegt, hängen diese Upgrades nie von den Rechten des Anwendungskontos ab.

Die Standardkonfiguration von PostgreSQL unter Ubuntu und Debian akzeptiert bereits Passwortverbindungen von `localhost`, und genau diese nutzt das Backend.

## 4. Backend installieren

```bash
cd /opt/turbo-ea/src/backend
sudo -u turboea -H python3 -m venv .venv
sudo -u turboea -H .venv/bin/pip install --upgrade pip
sudo -u turboea -H .venv/bin/pip install .
sudo -u turboea -H mkdir -p data
```

Der Ordner `data` enthält Dateianhänge, installierte Erweiterungen und Workspace-Transferpakete. Es ist der einzige Ordner, in den das Backend schreibt, und er muss zusammen mit der Datenbank gesichert werden.

## 5. Backend konfigurieren und starten

Installieren Sie die Einstellungsdatei, lesbar nur für root und die Gruppe `turboea`:

```bash
sudo install -d -m 750 -o root -g turboea /etc/turbo-ea
sudo install -m 640 -o root -g turboea \
    /opt/turbo-ea/src/deploy/bare-metal/turbo-ea.env.example /etc/turbo-ea/turbo-ea.env

# Generate the secret key
python3 -c "import secrets; print(secrets.token_urlsafe(64))"

sudo nano /etc/turbo-ea/turbo-ea.env
```

Setzen Sie mindestens diese Werte:

| Einstellung | Wert |
|---|---|
| `SECRET_KEY` | Der soeben erzeugte Wert. Das Backend startet nicht, solange der Platzhalter noch dort steht. |
| `ALLOWED_ORIGINS` | Die Adresse, die Benutzer in den Browser eingeben, zum Beispiel `https://ea.example.org`. Ohne abschließenden Schrägstrich. |
| `POSTGRES_PASSWORD` | Das in Schritt 3 gewählte Passwort. |
| `TURBO_EA_BOOTSTRAP_ADMIN_EMAIL` | Die E-Mail-Adresse des ersten Administrators. |
| `TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD` | Dessen erstes Passwort: mindestens 10 Zeichen, mit einem Großbuchstaben und einer Ziffer. |

!!! warning "Bewahren Sie eine Kopie von `SECRET_KEY` bei Ihren Backups auf"
    Der Schlüssel verschlüsselt gespeicherte Geheimnisse wie SSO-Client-Secrets und SMTP-Passwörter. Eine auf einem Server mit anderem Schlüssel wiederhergestellte Datenbank kann diese nicht mehr lesen.

!!! danger "`RESET_DB=true` löscht alle Daten"
    Lassen Sie `RESET_DB` und alle `SEED_*`-Einstellungen auf `false`. Mit `RESET_DB=true` löscht der nächste Start jede Tabelle.

Installieren und starten Sie dann den Dienst:

```bash
sudo install -m 644 /opt/turbo-ea/src/deploy/bare-metal/turbo-ea-backend.service \
    /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now turbo-ea-backend

sudo journalctl -u turbo-ea-backend -f        # Ctrl+C to stop following
curl -s http://127.0.0.1:8000/api/health      # {"status":"ok","version":"..."}
```

Der erste Start erstellt das Schema und dauert etwas. Sobald `/api/health` antwortet, ist das Backend bereit.

!!! note "Genau ein Backend-Prozess"
    Fügen Sie weder `--workers` hinzu, noch starten Sie eine zweite Kopie. Der Live-Update-Stream, die Anmelde-Ratenbegrenzung und der Berechtigungs-Cache liegen im Speicher des Prozesses, und die geplanten Jobs (Aufbewahrungsbereinigung, KPI-Snapshots, wiederkehrende Aufgaben) laufen darin. Ein zweiter Prozess würde die ersten drei aufteilen und jeden Job doppelt ausführen.

## 6. Frontend bauen und Diagramm-Editor installieren

```bash
cd /opt/turbo-ea/src/frontend
sudo -u turboea -H npm ci
sudo -u turboea -H NODE_OPTIONS=--max-old-space-size=4096 npm run build

sudo install -d -m 755 /var/www/turbo-ea
sudo rsync -a --delete dist/ /var/www/turbo-ea/html/
```

Der Diagramm-Editor ist DrawIO, ausgeliefert vom selben Server. `scripts/e2e/install-drawio.sh` lädt exakt die Version herunter, die das Docker-Image verwendet, und wendet dieselben Änderungen darauf an. Führen Sie das Skript als `turboea` aus und kopieren Sie das Ergebnis dann an seinen Platz:

```bash
cd /opt/turbo-ea/src
sudo -u turboea -H bash scripts/e2e/install-drawio.sh /opt/turbo-ea/drawio-build
sudo rsync -a --delete /opt/turbo-ea/drawio-build/ /var/www/turbo-ea/drawio/
```

## 7. nginx und HTTPS konfigurieren

Legen Sie das Zertifikat (mit Zwischenzertifikatskette) und den privaten Schlüssel ab:

```bash
sudo install -d -m 755 /etc/ssl/turbo-ea
sudo install -m 644 fullchain.pem /etc/ssl/turbo-ea/fullchain.pem
sudo install -m 600 privkey.pem   /etc/ssl/turbo-ea/privkey.pem
```

Installieren Sie die Site und ersetzen Sie `ea.example.org` durch den Namen des Servers:

```bash
sudo install -m 644 /opt/turbo-ea/src/deploy/bare-metal/nginx-turbo-ea.conf \
    /etc/nginx/sites-available/turbo-ea
sudo sed -i 's/ea\.example\.org/ea.your-company.org/g' /etc/nginx/sites-available/turbo-ea
sudo ln -s /etc/nginx/sites-available/turbo-ea /etc/nginx/sites-enabled/turbo-ea
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
```

Die Site-Datei bildet nach, was die Docker-Images ausliefern: dieselben Sicherheits-Header und dieselbe Content-Security-Policy, das Upload-Limit von 21 MB (2 GB für Workspace-Importe), die Einstellungen, die den Live-Update-Stream offen halten, und die Caching-Regeln für App und Editor. Kommentare in der Datei erklären jeden Teil.

!!! warning "Die nginx-Site bearbeiten"
    In nginx ersetzt ein `add_header` innerhalb eines `location` alle vom server-Block geerbten Header. Deshalb wiederholt jede location in der Datei den vollständigen Satz an Sicherheits-Headern. Eine von Ihnen hinzugefügte location muss dasselbe tun, sonst verlassen ihre Antworten den Server ganz ohne Sicherheits-Header.

Wenn ein Load Balancer oder ein anderer Reverse-Proxy vor diesem Server steht, entfernen Sie in der Site-Datei die Kommentarzeichen vor den `set_real_ip_from`-Zeilen und tragen Sie die Adresse des Proxys ein. Andernfalls sehen das Audit-Protokoll und die Anmelde-Ratenbegrenzung für jeden Benutzer die Adresse des Proxys.

Lassen Sie in der Firewall nur Web-Verkehr und SSH zu:

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
```

## 8. Erste Anmeldung

1. Öffnen Sie `https://ea.your-company.org` und melden Sie sich mit dem Bootstrap-Administrator an.
2. Ändern Sie Ihr Passwort: Öffnen Sie **Administration → Benutzer und Rollen**, klicken Sie in Ihrer eigenen Zeile auf das Bearbeiten-Symbol und geben Sie im Feld **Passwort** ein neues Passwort ein.
3. Entfernen Sie die Zeile `TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD` aus `/etc/turbo-ea/turbo-ea.env` und führen Sie dann `sudo systemctl restart turbo-ea-backend` aus. Der Bootstrap greift nur, solange kein Administrator existiert, aber das Passwort sollte nicht auf der Festplatte bleiben.
4. Legen Sie die übrigen Konten unter **Administration → Benutzer und Rollen** an (siehe [Benutzer und Rollen](users.md)) oder richten Sie Single Sign-On ein (siehe [Authentifizierung und SSO](sso.md)).
5. Um Benachrichtigungs-E-Mails und Links zum Zurücksetzen von Passwörtern zu versenden, konfigurieren Sie E-Mail unter **Administration → Einstellungen** (siehe [Allgemeine Einstellungen](settings.md#email)).

## 9. Installation prüfen

| Prüfung | Belegt |
|---|---|
| Eine Karte anlegen, die Seite neu laden, die Karte erneut öffnen. | Backend und Datenbank funktionieren. |
| Die Karte in zwei Browser-Tabs öffnen, in einem ändern und im anderen die Aktualisierung beobachten. | Der Live-Update-Stream passiert nginx. |
| Ein Diagramm anlegen, eine Form hinzufügen und speichern. | Der Diagramm-Editor wird korrekt ausgeliefert. |
| Einen Anhang zu einer Karte hochladen und wieder herunterladen. | Der Ordner `data` ist beschreibbar. |
| `curl -sI https://ea.your-company.org/` ausführen und in der Ausgabe nach `content-security-policy` suchen. | Die Sicherheits-Header werden gesendet. |

## Server ohne Internetzugang { #offline }

Turbo EA funktioniert ohne jede ausgehende Verbindung. Einige optionale Funktionen versuchen, das Internet zu erreichen; jede ist abgeschaltet oder meldet einfach, dass sie offline ist:

- **Update-Benachrichtigungen** prüfen täglich auf ein neueres Release. Schalten Sie sie unter [Administration → Einstellungen → Update-Benachrichtigungen](settings.md#update-notifications) ab.
- **Der Tab „Erweiterungs-Store“** zeigt einen Hinweis statt des Katalogs. Erweiterungen werden aus Dateien installiert; siehe [Erweiterungs-Store](extensions.md).
- **KI-Beschreibungsvorschläge** benötigen einen Modell-Endpunkt in Ihrem Netzwerk; lassen Sie andernfalls `AI_AUTO_CONFIGURE=false`. Siehe [KI-Funktionen](ai.md).
- **Webschriften** werden vom Browser von Google Fonts geladen, nicht vom Server. Ohne Zugang greift der Browser auf seine eigenen Schriften zurück.

### Auf einem anderen Rechner bauen { #building-on-another-machine }

Die Installation lädt Python-Pakete (Schritt 4), npm-Pakete und DrawIO (Schritt 6) herunter. Kann der Server diese Quellen nicht erreichen, führen Sie die Downloads auf einem verbundenen Linux-Rechner mit demselben Distributions-Release und derselben CPU-Architektur durch und kopieren die Ergebnisse herüber:

- **Backend:** Führen Sie Schritt 4 auf dem verbundenen Rechner im selben Pfad (`/opt/turbo-ea/src/backend`) aus und kopieren Sie dann `.venv` herüber. Eine virtuelle Umgebung funktioniert nur an dem Pfad, an dem sie erstellt wurde.
- **Frontend:** Führen Sie `npm ci` und `npm run build` aus und kopieren Sie dann `frontend/dist/` nach `/var/www/turbo-ea/html/` auf dem Server. Der Server benötigt dann kein Node.js.
- **Diagramm-Editor:** Führen Sie `install-drawio.sh` aus und kopieren Sie den entstandenen Ordner nach `/var/www/turbo-ea/drawio/`.

## Backups

Sichern Sie zwei Dinge und bewahren Sie `SECRET_KEY` dabei auf:

1. **Die Datenbank.**
2. **Den Ordner `data`** (`/opt/turbo-ea/src/backend/data`): Anhänge, installierte Erweiterungen und Transferpakete, die nicht in der Datenbank liegen.

Ein nächtlicher Job mit 14 Tagen Aufbewahrung:

```bash
sudo install -d -m 700 -o postgres /var/backups/turbo-ea
sudo tee /etc/cron.d/turbo-ea-backup >/dev/null <<'CRON'
30 2 * * * postgres pg_dump -Fc turboea > /var/backups/turbo-ea/db-$(date +\%F).dump
40 2 * * * root tar -czf /var/backups/turbo-ea/data-$(date +\%F).tar.gz -C /opt/turbo-ea/src/backend data
50 2 * * * root find /var/backups/turbo-ea -type f -mtime +14 -delete
CRON
```

Kopieren Sie die Backups zusätzlich auf einen anderen Rechner; ein Backup auf demselben Datenträger überlebt den Datenträger nicht.

Testen Sie eine Wiederherstellung, bevor echte Daten eingespielt werden, und danach regelmäßig:

```bash
sudo -u postgres createdb turboea_restore_test
sudo -u postgres pg_restore -d turboea_restore_test /var/backups/turbo-ea/db-YYYY-MM-DD.dump
sudo -u postgres psql -d turboea_restore_test -c 'SELECT count(*) FROM cards;'
sudo -u postgres dropdb turboea_restore_test
```

Für eine echte Wiederherstellung: Stoppen Sie das Backend, löschen Sie die Datenbank `turboea` und legen Sie sie wie in Schritt 3 neu an, spielen Sie den Dump mit `pg_restore -d turboea` ein, entpacken Sie das `data`-Archiv zurück nach `/opt/turbo-ea/src/backend/` und starten Sie das Backend. Mehr zur Wiederherstellung unter [Betrieb & Upgrades](operations.md#rollback-and-recovery).

## Upgrade

Lesen Sie zuerst das Changelog aller Versionen zwischen der installierten und der Zielversion. Dann:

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

Das Backend wendet Schema-Upgrades beim Start an, bevor es Anfragen bedient; siehe [So funktionieren Upgrades](operations.md#how-upgrades-work-alembic-migrations).

!!! warning "Mit dem Backup zurückrollen, nicht mit älterem Code"
    Älterer Code darf niemals gegen eine Datenbank laufen, die neuerer Code bereits aktualisiert hat. Um zurückzugehen, stellen Sie `before-upgrade.dump` und das Datenarchiv wieder her, checken Sie dann das vorherige Tag aus und wiederholen Sie die Schritte 3 und 4.

## Fehlerbehebung

| Symptom | Wo nachsehen |
|---|---|
| Das Backend startet nicht | `sudo journalctl -u turbo-ea-backend -n 100`. Die letzten Zeilen nennen das Problem: meist das Datenbankpasswort, der Platzhalter von `SECRET_KEY` oder die Regeln für das Bootstrap-Passwort. |
| `502 Bad Gateway` | Das Backend läuft nicht: `systemctl status turbo-ea-backend`. |
| Die Anmeldung führt zurück zur Anmeldeseite | `ALLOWED_ORIGINS` muss exakt mit der Adresse des Browsers übereinstimmen, einschließlich `https://` und eines eventuellen Ports. |
| Der Diagramm-Editor bleibt leer | `/var/www/turbo-ea/drawio/index.html` fehlt: Wiederholen Sie den DrawIO-Teil von Schritt 6. |
| Änderungen anderer Benutzer erscheinen erst nach einem Neuladen | Die location `/api/` muss `proxy_buffering off` behalten. |
| Ein Upload schlägt mit `413` fehl | Die Datei überschreitet das Anhangslimit von 20 MB. |
| `npm ci` lehnt die Lock-Datei ab | npm ist älter als 11. Installieren Sie Node.js 24, das npm 11 mitbringt. |
| Der Frontend-Build bricht mit einem Speichermangel-Fehler ab | Behalten Sie `NODE_OPTIONS=--max-old-space-size=4096` bei und stellen Sie sicher, dass der Rechner 4 GB freien Speicher hat. |

## Nicht auf dieser Seite behandelt

- **Der MCP-Server**, mit dem KI-Assistenten mit Turbo-EA-Daten arbeiten können, ist ein separater Dienst in `mcp-server/`. Er ist optional; siehe [MCP-Integration](mcp.md).
- **Das Veröffentlichen von Diagrammen auf anderen Websites** benötigt zusätzliche nginx-locations (`/embed/`, `/drawio-embed/`) mit eigenen Einbettungsregeln. Die Site-Datei beschränkt das Einbetten auf den Server selbst.
- **Mehrere Server oder Hochverfügbarkeit.** Das Backend läuft bewusst als ein Prozess; für Redundanz verlassen Sie sich auf PostgreSQL-Replikation und wiederherstellbare Backups statt auf weitere Backend-Kopien.
