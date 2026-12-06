# Linux-server (uden Docker)

Turbo EA behøver ikke Docker. Backenden er et Python-program, frontenden er en samling statiske filer, og begge kører direkte på en Linux-server ved siden af PostgreSQL og nginx. Denne side installerer den stak på én server, trin for trin, med systemd til at holde backenden kørende.

Vælg denne vej, når containere ikke er tilladt eller ønsket på serveren. Hvor Docker er tilgængeligt, er [Docker Compose](../getting-started/setup.md) hurtigere at installere og opgradere, fordi imagene kommer færdigbyggede og kontrollerede.

De tre konfigurationsfiler, som denne side bruger, ligger i [`deploy/bare-metal/`](https://github.com/<your-account>/turbo-ea/tree/main/deploy/bare-metal) i repositoriet, klar til at blive kopieret:

| Fil | Installeres som | Formål |
|---|---|---|
| `turbo-ea.env.example` | `/etc/turbo-ea/turbo-ea.env` | Backendens indstillinger |
| `turbo-ea-backend.service` | `/etc/systemd/system/turbo-ea-backend.service` | Kører backenden som en tjeneste |
| `nginx-turbo-ea.conf` | `/etc/nginx/sites-available/turbo-ea` | HTTPS, sikkerhedsheadere, appen og diagrameditoren |

## Hvordan det hænger sammen

```mermaid
flowchart LR
    U[Browser] -->|HTTPS 443| N[nginx]
    N -->|/api/| B[Backend — uvicorn<br/>127.0.0.1:8000, one process]
    N -->|/drawio/| D["Diagram editor files<br/>/var/www/turbo-ea/drawio"]
    N -->|everything else| H["The built app<br/>/var/www/turbo-ea/html"]
    B --> P[(PostgreSQL<br/>localhost:5432)]
    B --> F[(backend/data<br/>uploads and extensions)]
```

Kun nginx er tilgængelig fra netværket. Backenden lytter på `127.0.0.1` og PostgreSQL på `localhost`.

**Dette er en produktionsinstallation, ikke udviklingsopsætningen.** Udviklingsopsætningen i [CONTRIBUTING](https://github.com/<your-account>/turbo-ea/blob/main/CONTRIBUTING.md) kører `uvicorn --reload` og Vites udviklingsserver (`npm run dev`), som leverer ubygget kildekode og er beregnet til én person, der redigerer kode. Her bygges frontenden én gang til statiske filer, som nginx leverer, backenden kører som en tjeneste uden `--reload`, og nginx tilføjer HTTPS, sikkerhedsheadere og diagrameditoren.

## Krav

| Komponent | Version | Noter |
|---|---|---|
| Linux | Ubuntu 24.04 LTS eller Debian 12 | Kommandoerne nedenfor bruger `apt`. RHEL-familien fungerer på samme måde med `dnf` og deres egne pakkenavne. |
| CPU, hukommelse, disk | 2 vCPU, 4 GB RAM, 20 GB disk | Nok til at komme i gang. Frontend-buildet alene kræver omkring 4 GB hukommelse. |
| PostgreSQL | 18 | Den version, projektet tester og leverer med. |
| Python | 3.11 eller nyere | 3.12 anbefales (standard i Ubuntu 24.04). |
| Node.js | 24, med npm 11 | Kun til at **bygge** frontenden; se [Bygning på en anden maskine](#building-on-another-machine). |
| nginx | 1.22 eller nyere | Distributionens egen pakke er nok. |
| git | en hvilken som helst | Henter koden og DrawIO-editoren. |
| TLS-certifikat | — | Fra din organisations certifikatudsteder eller Let's Encrypt, hvis serveren kan nås fra internettet. |

Hver kommando på denne side køres af en bruger med `sudo`.

## 1. Installér systempakkerne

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

På Debian 12 er systemets Python 3.11, som understøttes.

## 2. Opret tjenestekontoen og hent koden

Backenden kører under sin egen upriviligerede konto, `turboea`, som ejer koden og intet andet.

```bash
if id turboea >/dev/null 2>&1; then
    sudo usermod --home /opt/turbo-ea turboea
else
    sudo useradd --system --home-dir /opt/turbo-ea --shell /usr/sbin/nologin turboea
fi
sudo install -d -m 755 -o turboea -g turboea /opt/turbo-ea

sudo -u turboea -H git clone https://github.com/<your-account>/turbo-ea.git /opt/turbo-ea/src
```

Disse kommandoer virker også, når en `turboea`-konto allerede findes, for eksempel fra et tidligere forsøg: de flytter dens hjemmemappe til `/opt/turbo-ea`, og `install -d` giver `turboea` ejerskab af mappen, også hvis root oprettede den først. Hver kommando på denne side, der kører som `turboea`, bruger `-H`, så git, pip og npm gemmer deres cache i den hjemmemappe.

For at installere en bestemt udgivelse frem for den nyeste kode, tjek dens tag ud:

```bash
cd /opt/turbo-ea/src
sudo -u turboea -H git checkout vX.Y.Z
```

Resten af denne side forudsætter, at koden ligger i `/opt/turbo-ea/src`. Vælger du et andet sted, skal stierne i `turbo-ea-backend.service` ændres tilsvarende.

!!! tip "Ingen internetadgang på serveren"
    Klon repositoriet på en maskine med adgang, kopiér mappen til `/opt/turbo-ea/src`, og kør derefter `sudo chown -R turboea:turboea /opt/turbo-ea/src`. Trin 4 og 6 henter også pakker; se [Bygning på en anden maskine](#building-on-another-machine).

## 3. Opret databasen

```bash
sudo -u postgres psql <<'SQL'
CREATE USER turboea WITH PASSWORD 'replace-with-a-strong-password';
CREATE DATABASE turboea OWNER turboea;
\c turboea
CREATE EXTENSION IF NOT EXISTS pgcrypto;
SQL
```

Opret ingen tabeller: Backenden opretter hele skemaet første gang, den starter. `pgcrypto` bruges af nogle skemaopgraderinger. Når den oprettes her som PostgreSQL-superbruger, afhænger disse opgraderinger aldrig af applikationskontoens rettigheder.

PostgreSQLs standardkonfiguration på Ubuntu og Debian accepterer allerede adgangskodeforbindelser fra `localhost`, hvilket er det, backenden bruger.

## 4. Installér backenden

```bash
cd /opt/turbo-ea/src/backend
sudo -u turboea -H python3 -m venv .venv
sudo -u turboea -H .venv/bin/pip install --upgrade pip
sudo -u turboea -H .venv/bin/pip install .
sudo -u turboea -H mkdir -p data
```

Mappen `data` rummer filvedhæftninger, installerede udvidelser og overførselspakker til arbejdsområdet. Det er den eneste mappe, backenden skriver til, og den skal sikkerhedskopieres sammen med databasen.

## 5. Konfigurér og start backenden

Installér indstillingsfilen, læsbar kun for root og gruppen `turboea`:

```bash
sudo install -d -m 750 -o root -g turboea /etc/turbo-ea
sudo install -m 640 -o root -g turboea \
    /opt/turbo-ea/src/deploy/bare-metal/turbo-ea.env.example /etc/turbo-ea/turbo-ea.env

# Generate the secret key
python3 -c "import secrets; print(secrets.token_urlsafe(64))"

sudo nano /etc/turbo-ea/turbo-ea.env
```

Angiv mindst disse værdier:

| Indstilling | Værdi |
|---|---|
| `SECRET_KEY` | Den netop genererede værdi. Backenden nægter at starte, så længe pladsholderen står der. |
| `ALLOWED_ORIGINS` | Den adresse, brugerne skriver i browseren, for eksempel `https://ea.example.org`. Uden efterfølgende skråstreg. |
| `POSTGRES_PASSWORD` | Den adgangskode, der blev valgt i trin 3. |
| `TURBO_EA_BOOTSTRAP_ADMIN_EMAIL` | Den første administrators e-mailadresse. |
| `TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD` | Vedkommendes første adgangskode: mindst 10 tegn, med et stort bogstav og et ciffer. |

!!! warning "Opbevar en kopi af `SECRET_KEY` sammen med dine sikkerhedskopier"
    Nøglen krypterer lagrede hemmeligheder som SSO-klienthemmeligheder og SMTP-adgangskoder. En database, der gendannes på en server med en anden nøgle, kan ikke læse dem igen.

!!! danger "`RESET_DB=true` sletter alle data"
    Lad `RESET_DB` og alle `SEED_*`-indstillinger stå på `false`. Med `RESET_DB=true` sletter næste start alle tabeller.

Installér og start derefter tjenesten:

```bash
sudo install -m 644 /opt/turbo-ea/src/deploy/bare-metal/turbo-ea-backend.service \
    /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now turbo-ea-backend

sudo journalctl -u turbo-ea-backend -f        # Ctrl+C to stop following
curl -s http://127.0.0.1:8000/api/health      # {"status":"ok","version":"..."}
```

Den første start opretter skemaet, hvilket tager lidt tid. Når `/api/health` svarer, er backenden klar.

!!! note "Præcis én backend-proces"
    Tilføj ikke `--workers`, og kør ikke en anden kopi. Strømmen med liveopdateringer, hastighedsbegrænsningen for logind og tilladelsescachen ligger i processens hukommelse, og de planlagte jobs (oprydning efter opbevaringsregler, KPI-snapshots, tilbagevendende opgaver) kører inde i den. En anden proces ville dele de tre første op og køre hvert job to gange.

## 6. Byg frontenden og installér diagrameditoren

```bash
cd /opt/turbo-ea/src/frontend
sudo -u turboea -H npm ci
sudo -u turboea -H NODE_OPTIONS=--max-old-space-size=4096 npm run build

sudo install -d -m 755 /var/www/turbo-ea
sudo rsync -a --delete dist/ /var/www/turbo-ea/html/
```

Diagrameditoren er DrawIO, leveret fra den samme server. `scripts/e2e/install-drawio.sh` henter præcis den version, Docker-imaget bruger, og anvender de samme ændringer på den. Kør det som `turboea`, og kopiér derefter resultatet på plads:

```bash
cd /opt/turbo-ea/src
sudo -u turboea -H bash scripts/e2e/install-drawio.sh /opt/turbo-ea/drawio-build
sudo rsync -a --delete /opt/turbo-ea/drawio-build/ /var/www/turbo-ea/drawio/
```

## 7. Konfigurér nginx og HTTPS

Placér certifikatet (med dets mellemliggende kæde) og den private nøgle:

```bash
sudo install -d -m 755 /etc/ssl/turbo-ea
sudo install -m 644 fullchain.pem /etc/ssl/turbo-ea/fullchain.pem
sudo install -m 600 privkey.pem   /etc/ssl/turbo-ea/privkey.pem
```

Installér sitet, og erstat `ea.example.org` med serverens navn:

```bash
sudo install -m 644 /opt/turbo-ea/src/deploy/bare-metal/nginx-turbo-ea.conf \
    /etc/nginx/sites-available/turbo-ea
sudo sed -i 's/ea\.example\.org/ea.your-company.org/g' /etc/nginx/sites-available/turbo-ea
sudo ln -s /etc/nginx/sites-available/turbo-ea /etc/nginx/sites-enabled/turbo-ea
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
```

Site-filen gengiver det, Docker-imagene leverer: de samme sikkerhedsheadere og den samme Content-Security-Policy, uploadgrænsen på 21 MB (2 GB til import af arbejdsområder), de indstillinger, der holder strømmen med liveopdateringer åben, og cachereglerne for appen og editoren. Kommentarer i filen forklarer hver del.

!!! warning "Redigering af nginx-sitet"
    I nginx erstatter en `add_header` inde i en `location` alle headere, der er nedarvet fra server-blokken. Derfor gentager hver location i filen hele sættet af sikkerhedsheadere. En location, du tilføjer, skal gøre det samme, ellers forlader dens svar serveren helt uden sikkerhedsheadere.

Hvis en load balancer eller en anden reverse proxy står foran denne server, så fjern kommentartegnene fra `set_real_ip_from`-linjerne i site-filen, og angiv proxyens adresse. Ellers ser revisionsloggen og hastighedsbegrænsningen for logind proxyens adresse for hver bruger.

Tillad kun webtrafik og SSH gennem firewallen:

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
```

## 8. Første logind

1. Åbn `https://ea.your-company.org`, og log ind med bootstrap-administratoren.
2. Skift din adgangskode: åbn **Administration → Brugere og roller**, klik på redigeringsikonet i din egen række, og indtast en ny adgangskode i feltet **Adgangskode**.
3. Fjern linjen `TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD` fra `/etc/turbo-ea/turbo-ea.env`, og kør derefter `sudo systemctl restart turbo-ea-backend`. Bootstrap virker kun, så længe der ikke findes nogen administrator, men adgangskoden bør ikke blive liggende på disken.
4. Opret de øvrige konti under **Administration → Brugere og roller** (se [Brugere og roller](users.md)), eller tilslut single sign-on (se [Autentificering og SSO](sso.md)).
5. For at sende notifikationsmails og links til nulstilling af adgangskode skal du konfigurere e-mail under **Administration → Indstillinger** (se [Generelle indstillinger](settings.md#email)).

## 9. Kontrollér installationen

| Kontrol | Beviser |
|---|---|
| Opret et kort, genindlæs siden, åbn kortet igen. | Backenden og databasen fungerer. |
| Åbn kortet i to browserfaner, ændr det i den ene, og se den anden opdatere. | Strømmen med liveopdateringer passerer nginx. |
| Opret et diagram, tilføj en figur, og gem. | Diagrameditoren leveres korrekt. |
| Upload en vedhæftning til et kort, og download den derefter. | Mappen `data` er skrivbar. |
| Kør `curl -sI https://ea.your-company.org/`, og led efter `content-security-policy` i outputtet. | Sikkerhedsheaderne sendes. |

## Servere uden internetadgang { #offline }

Turbo EA fungerer uden nogen udgående forbindelse. Nogle få valgfrie funktioner forsøger at nå internettet, og hver af dem er slået fra eller melder blot, at den er offline:

- **Opdateringsnotifikationer** tjekker dagligt for en nyere udgivelse. Slå dem fra under [Administration → Indstillinger → Opdateringsnotifikationer](settings.md#update-notifications).
- **Fanen Udvidelsesbutik** viser et tip i stedet for kataloget. Udvidelser installeres fra filer; se [Udvidelsesbutik](extensions.md).
- **AI-forslag til beskrivelser** kræver et modelendepunkt på dit netværk; lad ellers `AI_AUTO_CONFIGURE=false` stå. Se [AI-funktioner](ai.md).
- **Webskrifttyper** indlæses fra Google Fonts af browseren, ikke af serveren. Uden adgang falder browseren tilbage på sine egne skrifttyper.

### Bygning på en anden maskine { #building-on-another-machine }

Installationen henter Python-pakker (trin 4), npm-pakker og DrawIO (trin 6). Når serveren ikke kan nå disse kilder, så udfør downloadene på en tilsluttet Linux-maskine med samme distributionsudgave og CPU-arkitektur, og kopiér resultaterne over:

- **Backend:** Kør trin 4 på den tilsluttede maskine med samme sti (`/opt/turbo-ea/src/backend`), og kopiér derefter `.venv` over. Et virtuelt miljø virker kun på den sti, hvor det blev oprettet.
- **Frontend:** Kør `npm ci` og `npm run build`, og kopiér derefter `frontend/dist/` til `/var/www/turbo-ea/html/` på serveren. Serveren har så ikke brug for Node.js.
- **Diagrameditor:** Kør `install-drawio.sh`, og kopiér den resulterende mappe til `/var/www/turbo-ea/drawio/`.

## Sikkerhedskopier

Tag sikkerhedskopi af to ting, og opbevar `SECRET_KEY` sammen med dem:

1. **Databasen.**
2. **Mappen `data`** (`/opt/turbo-ea/src/backend/data`): vedhæftninger, installerede udvidelser og overførselspakker, som ikke er i databasen.

Et natligt job, der beholder 14 dage:

```bash
sudo install -d -m 700 -o postgres /var/backups/turbo-ea
sudo tee /etc/cron.d/turbo-ea-backup >/dev/null <<'CRON'
30 2 * * * postgres pg_dump -Fc turboea > /var/backups/turbo-ea/db-$(date +\%F).dump
40 2 * * * root tar -czf /var/backups/turbo-ea/data-$(date +\%F).tar.gz -C /opt/turbo-ea/src/backend data
50 2 * * * root find /var/backups/turbo-ea -type f -mtime +14 -delete
CRON
```

Kopiér også sikkerhedskopierne til en anden maskine; en sikkerhedskopi på den samme disk overlever ikke disken.

Test en gendannelse, før rigtige data kommer ind, og jævnligt derefter:

```bash
sudo -u postgres createdb turboea_restore_test
sudo -u postgres pg_restore -d turboea_restore_test /var/backups/turbo-ea/db-YYYY-MM-DD.dump
sudo -u postgres psql -d turboea_restore_test -c 'SELECT count(*) FROM cards;'
sudo -u postgres dropdb turboea_restore_test
```

For at gendanne for alvor: Stop backenden, slet og genopret databasen `turboea` som i trin 3, gendan dumpet i den med `pg_restore -d turboea`, udpak `data`-arkivet tilbage i `/opt/turbo-ea/src/backend/`, og start backenden. Mere om genopretning under [Drift og opgraderinger](operations.md#rollback-and-recovery).

## Opgradering

Læs først changeloggen for hver version mellem den installerede og målversionen. Derefter:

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

Backenden anvender skemaopgraderinger, når den starter, før den betjener forespørgsler; se [Sådan fungerer opgraderinger](operations.md#how-upgrades-work-alembic-migrations).

!!! warning "Rul tilbage med sikkerhedskopien, ikke med ældre kode"
    Ældre kode må aldrig køre mod en database, som nyere kode allerede har opgraderet. For at gå tilbage skal du gendanne `before-upgrade.dump` og dataarkivet, derefter tjekke det forrige tag ud og gentage trin 3 og 4.

## Fejlfinding

| Symptom | Hvor du skal kigge |
|---|---|
| Backenden starter ikke | `sudo journalctl -u turbo-ea-backend -n 100`. De sidste linjer nævner problemet: som regel databasens adgangskode, pladsholderen i `SECRET_KEY` eller reglerne for bootstrap-adgangskoden. |
| `502 Bad Gateway` | Backenden kører ikke: `systemctl status turbo-ea-backend`. |
| Logind sender dig tilbage til logindsiden | `ALLOWED_ORIGINS` skal matche browserens adresse præcist, inklusive `https://` og en eventuel port. |
| Diagrameditoren forbliver tom | `/var/www/turbo-ea/drawio/index.html` mangler: Gentag DrawIO-delen af trin 6. |
| Andre brugeres ændringer vises først efter en genindlæsning | Location `/api/` skal beholde `proxy_buffering off`. |
| Et upload mislykkes med `413` | Filen overstiger grænsen på 20 MB for vedhæftninger. |
| `npm ci` afviser låsefilen | npm er ældre end 11. Installér Node.js 24, som leveres med npm 11. |
| Frontend-buildet stopper med en fejl om manglende hukommelse | Behold `NODE_OPTIONS=--max-old-space-size=4096`, og sørg for, at maskinen har 4 GB ledig hukommelse. |

## Ikke dækket på denne side

- **MCP-serveren**, som lader AI-assistenter arbejde med Turbo EA-data, er en separat tjeneste i `mcp-server/`. Den er valgfri; se [MCP-integration](mcp.md).
- **Publicering af diagrammer på andre websteder** kræver ekstra nginx-locations (`/embed/`, `/drawio-embed/`) med deres egne regler for indlejring. Site-filen begrænser indlejring til selve serveren.
- **Flere servere eller høj tilgængelighed.** Backenden kører med vilje som én proces; for redundans skal du stole på PostgreSQL-replikering og gendannelige sikkerhedskopier frem for flere backend-kopier.
