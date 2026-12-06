# Server Linux (senza Docker)

Turbo EA non richiede Docker. Il backend è un'applicazione Python, il frontend è un insieme di file statici ed entrambi vengono eseguiti direttamente su un server Linux, accanto a PostgreSQL e nginx. Questa pagina installa tale stack su un singolo server, passo dopo passo, con systemd che mantiene in esecuzione il backend.

Scegliete questo percorso quando i container non sono consentiti o non sono desiderati sul server. Dove Docker è disponibile, [Docker Compose](../getting-started/setup.md) è più rapido da installare e da aggiornare, perché le immagini arrivano già costruite e verificate.

I tre file di configurazione usati da questa pagina si trovano in [`deploy/bare-metal/`](https://github.com/<your-account>/turbo-ea/tree/main/deploy/bare-metal) nel repository, pronti da copiare:

| File | Installato come | Scopo |
|---|---|---|
| `turbo-ea.env.example` | `/etc/turbo-ea/turbo-ea.env` | Le impostazioni del backend |
| `turbo-ea-backend.service` | `/etc/systemd/system/turbo-ea-backend.service` | Esegue il backend come servizio |
| `nginx-turbo-ea.conf` | `/etc/nginx/sites-available/turbo-ea` | HTTPS, header di sicurezza, l'app e l'editor di diagrammi |

## Come si combina il tutto

```mermaid
flowchart LR
    U[Browser] -->|HTTPS 443| N[nginx]
    N -->|/api/| B[Backend — uvicorn<br/>127.0.0.1:8000, one process]
    N -->|/drawio/| D["Diagram editor files<br/>/var/www/turbo-ea/drawio"]
    N -->|everything else| H["The built app<br/>/var/www/turbo-ea/html"]
    B --> P[(PostgreSQL<br/>localhost:5432)]
    B --> F[(backend/data<br/>uploads and extensions)]
```

Solo nginx è raggiungibile dalla rete. Il backend è in ascolto su `127.0.0.1` e PostgreSQL su `localhost`.

**Questa è un'installazione di produzione, non l'ambiente di sviluppo.** L'ambiente di sviluppo descritto in [CONTRIBUTING](https://github.com/<your-account>/turbo-ea/blob/main/CONTRIBUTING.md) esegue `uvicorn --reload` e il server di sviluppo Vite (`npm run dev`), che servono il codice sorgente non compilato e sono pensati per una persona che modifica il codice. Qui il frontend viene compilato una sola volta in file statici serviti da nginx, il backend gira come servizio senza `--reload` e nginx aggiunge HTTPS, gli header di sicurezza e l'editor di diagrammi.

## Requisiti

| Componente | Versione | Note |
|---|---|---|
| Linux | Ubuntu 24.04 LTS o Debian 12 | I comandi seguenti usano `apt`. I sistemi della famiglia RHEL funzionano allo stesso modo con `dnf` e i propri nomi di pacchetto. |
| CPU, memoria, disco | 2 vCPU, 4 GB di RAM, 20 GB di disco | Sufficiente per iniziare. La sola compilazione del frontend richiede circa 4 GB di memoria. |
| PostgreSQL | 18 | La versione che il progetto testa e distribuisce. |
| Python | 3.11 o successiva | Consigliata la 3.12 (predefinita di Ubuntu 24.04). |
| Node.js | 24, con npm 11 | Solo per **compilare** il frontend; vedere [Compilare su un'altra macchina](#building-on-another-machine). |
| nginx | 1.22 o successiva | Basta il pacchetto della distribuzione. |
| git | qualsiasi | Scarica il codice e l'editor DrawIO. |
| Certificato TLS | — | Dalla certification authority della vostra organizzazione, oppure Let's Encrypt se il server è raggiungibile da Internet. |

Ogni comando di questa pagina viene eseguito da un utente con `sudo`.

## 1. Installare i pacchetti di sistema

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

Su Debian 12 il Python di sistema è la 3.11, che è supportata.

## 2. Creare l'account di servizio e scaricare il codice

Il backend viene eseguito con un proprio account senza privilegi, `turboea`, che possiede il codice e nient'altro.

```bash
if id turboea >/dev/null 2>&1; then
    sudo usermod --home /opt/turbo-ea turboea
else
    sudo useradd --system --home-dir /opt/turbo-ea --shell /usr/sbin/nologin turboea
fi
sudo install -d -m 755 -o turboea -g turboea /opt/turbo-ea

sudo -u turboea -H git clone https://github.com/<your-account>/turbo-ea.git /opt/turbo-ea/src
```

Questi comandi funzionano anche quando un account `turboea` esiste già, ad esempio da un tentativo precedente: spostano la sua cartella home in `/opt/turbo-ea`, e `install -d` rende `turboea` proprietario di quella cartella anche se root l'ha creata per primo. Ogni comando di questa pagina eseguito come `turboea` usa `-H`, così git, pip e npm tengono le loro cache in quella cartella home.

Per installare una release specifica anziché il codice più recente, eseguite il checkout del suo tag:

```bash
cd /opt/turbo-ea/src
sudo -u turboea -H git checkout vX.Y.Z
```

Il resto di questa pagina presuppone che il codice si trovi in `/opt/turbo-ea/src`. Se scegliete un'altra posizione, modificate di conseguenza i percorsi in `turbo-ea-backend.service`.

!!! tip "Nessun accesso a Internet sul server"
    Clonate il repository su una macchina con accesso, copiate la cartella in `/opt/turbo-ea/src`, quindi eseguite `sudo chown -R turboea:turboea /opt/turbo-ea/src`. Anche i passi 4 e 6 scaricano pacchetti; vedere [Compilare su un'altra macchina](#building-on-another-machine).

## 3. Creare il database

```bash
sudo -u postgres psql <<'SQL'
CREATE USER turboea WITH PASSWORD 'replace-with-a-strong-password';
CREATE DATABASE turboea OWNER turboea;
\c turboea
CREATE EXTENSION IF NOT EXISTS pgcrypto;
SQL
```

Non create alcuna tabella: il backend crea l'intero schema al primo avvio. `pgcrypto` è usata da alcuni aggiornamenti dello schema. Crearla qui, come superutente PostgreSQL, fa sì che quegli aggiornamenti non dipendano mai dai privilegi dell'account applicativo.

La configurazione predefinita di PostgreSQL su Ubuntu e Debian accetta già connessioni con password da `localhost`, che è ciò che usa il backend.

## 4. Installare il backend

```bash
cd /opt/turbo-ea/src/backend
sudo -u turboea -H python3 -m venv .venv
sudo -u turboea -H .venv/bin/pip install --upgrade pip
sudo -u turboea -H .venv/bin/pip install .
sudo -u turboea -H mkdir -p data
```

La cartella `data` contiene gli allegati, le estensioni installate e i pacchetti di trasferimento dell'area di lavoro. È l'unica cartella in cui il backend scrive e deve essere salvata insieme al database.

## 5. Configurare e avviare il backend

Installate il file delle impostazioni, leggibile solo da root e dal gruppo `turboea`:

```bash
sudo install -d -m 750 -o root -g turboea /etc/turbo-ea
sudo install -m 640 -o root -g turboea \
    /opt/turbo-ea/src/deploy/bare-metal/turbo-ea.env.example /etc/turbo-ea/turbo-ea.env

# Generate the secret key
python3 -c "import secrets; print(secrets.token_urlsafe(64))"

sudo nano /etc/turbo-ea/turbo-ea.env
```

Impostate almeno questi valori:

| Impostazione | Valore |
|---|---|
| `SECRET_KEY` | Il valore appena generato. Il backend rifiuta di avviarsi finché è presente il segnaposto. |
| `ALLOWED_ORIGINS` | L'indirizzo che gli utenti digitano nel browser, ad esempio `https://ea.example.org`. Senza barra finale. |
| `POSTGRES_PASSWORD` | La password scelta al passo 3. |
| `TURBO_EA_BOOTSTRAP_ADMIN_EMAIL` | L'indirizzo email del primo amministratore. |
| `TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD` | La sua prima password: almeno 10 caratteri, con una lettera maiuscola e una cifra. |

!!! warning "Conservate una copia di `SECRET_KEY` insieme ai backup"
    La chiave cifra i segreti memorizzati, come i client secret SSO e le password SMTP. Un database ripristinato su un server con una chiave diversa non può rileggerli.

!!! danger "`RESET_DB=true` elimina tutti i dati"
    Lasciate `RESET_DB` e tutte le impostazioni `SEED_*` su `false`. Con `RESET_DB=true`, il prossimo avvio elimina ogni tabella.

Quindi installate e avviate il servizio:

```bash
sudo install -m 644 /opt/turbo-ea/src/deploy/bare-metal/turbo-ea-backend.service \
    /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now turbo-ea-backend

sudo journalctl -u turbo-ea-backend -f        # Ctrl+C to stop following
curl -s http://127.0.0.1:8000/api/health      # {"status":"ok","version":"..."}
```

Il primo avvio crea lo schema e richiede un po' di tempo. Quando `/api/health` risponde, il backend è pronto.

!!! note "Esattamente un processo backend"
    Non aggiungete `--workers` e non eseguite una seconda copia. Il flusso degli aggiornamenti in tempo reale, il limitatore di frequenza degli accessi e la cache dei permessi risiedono nella memoria del processo, e i job pianificati (pulizia della conservazione, snapshot dei KPI, attività ricorrenti) vengono eseguiti al suo interno. Un secondo processo dividerebbe i primi tre ed eseguirebbe ogni job due volte.

## 6. Compilare il frontend e installare l'editor di diagrammi

```bash
cd /opt/turbo-ea/src/frontend
sudo -u turboea -H npm ci
sudo -u turboea -H NODE_OPTIONS=--max-old-space-size=4096 npm run build

sudo install -d -m 755 /var/www/turbo-ea
sudo rsync -a --delete dist/ /var/www/turbo-ea/html/
```

L'editor di diagrammi è DrawIO, servito dallo stesso server. `scripts/e2e/install-drawio.sh` scarica esattamente la versione usata dall'immagine Docker e vi applica le stesse modifiche. Eseguitelo come `turboea`, quindi copiate il risultato al suo posto:

```bash
cd /opt/turbo-ea/src
sudo -u turboea -H bash scripts/e2e/install-drawio.sh /opt/turbo-ea/drawio-build
sudo rsync -a --delete /opt/turbo-ea/drawio-build/ /var/www/turbo-ea/drawio/
```

## 7. Configurare nginx e HTTPS

Posizionate il certificato (con la sua catena intermedia) e la chiave privata:

```bash
sudo install -d -m 755 /etc/ssl/turbo-ea
sudo install -m 644 fullchain.pem /etc/ssl/turbo-ea/fullchain.pem
sudo install -m 600 privkey.pem   /etc/ssl/turbo-ea/privkey.pem
```

Installate il sito, sostituendo `ea.example.org` con il nome del server:

```bash
sudo install -m 644 /opt/turbo-ea/src/deploy/bare-metal/nginx-turbo-ea.conf \
    /etc/nginx/sites-available/turbo-ea
sudo sed -i 's/ea\.example\.org/ea.your-company.org/g' /etc/nginx/sites-available/turbo-ea
sudo ln -s /etc/nginx/sites-available/turbo-ea /etc/nginx/sites-enabled/turbo-ea
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
```

Il file del sito riproduce ciò che servono le immagini Docker: gli stessi header di sicurezza e la stessa Content-Security-Policy, il limite di caricamento di 21 MB (2 GB per le importazioni dell'area di lavoro), le impostazioni che mantengono aperto il flusso degli aggiornamenti in tempo reale e le regole di caching per l'app e per l'editor. I commenti nel file spiegano ogni parte.

!!! warning "Modificare il sito nginx"
    In nginx, un `add_header` all'interno di una `location` sostituisce tutti gli header ereditati dal blocco server. Per questo ogni location del file ripete l'insieme completo degli header di sicurezza. Una location che aggiungete deve fare lo stesso, altrimenti le sue risposte escono senza alcun header di sicurezza.

Se un load balancer o un altro reverse proxy si trova davanti a questo server, rimuovete il commento dalle righe `set_real_ip_from` nel file del sito e impostate l'indirizzo del proxy. Altrimenti il log di audit e il limite di frequenza degli accessi vedono l'indirizzo del proxy per ogni utente.

Consentite nel firewall solo il traffico web e SSH:

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
```

## 8. Primo accesso

1. Aprite `https://ea.your-company.org` e accedete con l'amministratore di bootstrap.
2. Cambiate la vostra password: aprite **Amministrazione → Utenti e ruoli**, fate clic sull'icona di modifica nella vostra riga e inserite una nuova password nel campo **Password**.
3. Rimuovete la riga `TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD` da `/etc/turbo-ea/turbo-ea.env`, quindi eseguite `sudo systemctl restart turbo-ea-backend`. Il bootstrap agisce solo finché non esiste alcun amministratore, ma la password non dovrebbe restare sul disco.
4. Create gli altri account in **Amministrazione → Utenti e ruoli** (vedere [Utenti e ruoli](users.md)), oppure collegate il single sign-on (vedere [Autenticazione e SSO](sso.md)).
5. Per inviare email di notifica e link di reimpostazione della password, configurate l'email in **Amministrazione → Impostazioni** (vedere [Impostazioni generali](settings.md#email)).

## 9. Verificare l'installazione

| Verifica | Dimostra |
|---|---|
| Creare una card, ricaricare la pagina, riaprire la card. | Il backend e il database funzionano. |
| Aprire la card in due schede del browser, modificarla in una e osservare l'aggiornamento dell'altra. | Il flusso degli aggiornamenti in tempo reale attraversa nginx. |
| Creare un diagramma, aggiungere una forma e salvare. | L'editor di diagrammi viene servito correttamente. |
| Caricare un allegato su una card, quindi scaricarlo. | La cartella `data` è scrivibile. |
| Eseguire `curl -sI https://ea.your-company.org/` e cercare `content-security-policy` nell'output. | Gli header di sicurezza vengono inviati. |

## Server senza accesso a Internet { #offline }

Turbo EA funziona senza alcuna connessione in uscita. Alcune funzioni facoltative cercano di raggiungere Internet, e ciascuna è disattivata oppure segnala semplicemente di essere offline:

- **Le notifiche di aggiornamento** controllano ogni giorno se esiste una release più recente. Disattivatele in [Amministrazione → Impostazioni → Notifiche di aggiornamento](settings.md#update-notifications).
- **La scheda Store delle estensioni** mostra un suggerimento al posto del catalogo. Le estensioni si installano da file; vedere [Store delle estensioni](extensions.md).
- **I suggerimenti di descrizione tramite IA** richiedono un endpoint del modello nella vostra rete; altrimenti lasciate `AI_AUTO_CONFIGURE=false`. Vedere [Funzionalità IA](ai.md).
- **I web font** vengono caricati da Google Fonts dal browser, non dal server. Senza accesso, il browser ricorre ai propri font.

### Compilare su un'altra macchina { #building-on-another-machine }

L'installazione scarica pacchetti Python (passo 4), pacchetti npm e DrawIO (passo 6). Quando il server non può raggiungere queste fonti, eseguite i download su una macchina Linux connessa con la stessa release della distribuzione e la stessa architettura CPU, e copiate i risultati:

- **Backend:** eseguite il passo 4 sulla macchina connessa nello stesso percorso (`/opt/turbo-ea/src/backend`), quindi copiate `.venv`. Un ambiente virtuale funziona solo nel percorso in cui è stato creato.
- **Frontend:** eseguite `npm ci` e `npm run build`, quindi copiate `frontend/dist/` in `/var/www/turbo-ea/html/` sul server. Il server non ha allora bisogno di Node.js.
- **Editor di diagrammi:** eseguite `install-drawio.sh` e copiate la cartella risultante in `/var/www/turbo-ea/drawio/`.

## Backup

Salvate due cose e conservate `SECRET_KEY` insieme ad esse:

1. **Il database.**
2. **La cartella `data`** (`/opt/turbo-ea/src/backend/data`): allegati, estensioni installate e pacchetti di trasferimento che non sono nel database.

Un job notturno, con conservazione di 14 giorni:

```bash
sudo install -d -m 700 -o postgres /var/backups/turbo-ea
sudo tee /etc/cron.d/turbo-ea-backup >/dev/null <<'CRON'
30 2 * * * postgres pg_dump -Fc turboea > /var/backups/turbo-ea/db-$(date +\%F).dump
40 2 * * * root tar -czf /var/backups/turbo-ea/data-$(date +\%F).tar.gz -C /opt/turbo-ea/src/backend data
50 2 * * * root find /var/backups/turbo-ea -type f -mtime +14 -delete
CRON
```

Copiate i backup anche su un'altra macchina; un backup sullo stesso disco non sopravvive al disco.

Provate un ripristino prima che entrino dati reali e periodicamente in seguito:

```bash
sudo -u postgres createdb turboea_restore_test
sudo -u postgres pg_restore -d turboea_restore_test /var/backups/turbo-ea/db-YYYY-MM-DD.dump
sudo -u postgres psql -d turboea_restore_test -c 'SELECT count(*) FROM cards;'
sudo -u postgres dropdb turboea_restore_test
```

Per ripristinare davvero: arrestate il backend, eliminate e ricreate il database `turboea` come al passo 3, ripristinatevi il dump con `pg_restore -d turboea`, estraete l'archivio `data` in `/opt/turbo-ea/src/backend/` e avviate il backend. Ulteriori informazioni sul ripristino in [Operazioni e aggiornamenti](operations.md#rollback-and-recovery).

## Aggiornamento

Leggete prima il changelog di ogni versione compresa tra quella installata e quella di destinazione. Poi:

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

Il backend applica gli aggiornamenti dello schema all'avvio, prima di servire le richieste; vedere [Come funzionano gli aggiornamenti](operations.md#how-upgrades-work-alembic-migrations).

!!! warning "Tornare indietro con il backup, non con codice più vecchio"
    Il codice più vecchio non deve mai essere eseguito su un database che il codice più recente ha già aggiornato. Per tornare indietro, ripristinate `before-upgrade.dump` e l'archivio dei dati, quindi eseguite il checkout del tag precedente e ripetete i passi 3 e 4.

## Risoluzione dei problemi

| Sintomo | Dove guardare |
|---|---|
| Il backend non si avvia | `sudo journalctl -u turbo-ea-backend -n 100`. Le ultime righe indicano il problema: di solito la password del database, il segnaposto di `SECRET_KEY` o le regole della password di bootstrap. |
| `502 Bad Gateway` | Il backend non è in esecuzione: `systemctl status turbo-ea-backend`. |
| L'accesso riporta alla pagina di accesso | `ALLOWED_ORIGINS` deve corrispondere esattamente all'indirizzo del browser, inclusi `https://` e un'eventuale porta. |
| L'editor di diagrammi resta vuoto | Manca `/var/www/turbo-ea/drawio/index.html`: ripetete la parte DrawIO del passo 6. |
| Le modifiche degli altri utenti compaiono solo dopo un ricaricamento | La location `/api/` deve mantenere `proxy_buffering off`. |
| Un caricamento fallisce con `413` | Il file supera il limite di 20 MB per gli allegati. |
| `npm ci` rifiuta il lock file | npm è precedente alla versione 11. Installate Node.js 24, che include npm 11. |
| La compilazione del frontend si interrompe con un errore di memoria esaurita | Mantenete `NODE_OPTIONS=--max-old-space-size=4096` e assicuratevi che la macchina abbia 4 GB di memoria libera. |

## Non trattato in questa pagina

- **Il server MCP**, che permette agli assistenti IA di lavorare con i dati di Turbo EA, è un servizio separato in `mcp-server/`. È facoltativo; vedere [Integrazione MCP](mcp.md).
- **La pubblicazione di diagrammi su altri siti web** richiede location nginx aggiuntive (`/embed/`, `/drawio-embed/`) con regole di incorporamento proprie. Il file del sito limita l'incorporamento al server stesso.
- **Più server o alta disponibilità.** Il backend viene eseguito come un unico processo per scelta progettuale; per la ridondanza affidatevi alla replica di PostgreSQL e a backup ripristinabili anziché a più copie del backend.
