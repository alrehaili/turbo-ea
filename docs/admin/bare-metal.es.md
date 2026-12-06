# Servidor Linux (sin Docker)

Turbo EA no necesita Docker. El backend es una aplicación Python, el frontend es un conjunto de archivos estáticos, y ambos se ejecutan directamente en un servidor Linux junto a PostgreSQL y nginx. Esta página instala esa pila en un único servidor, paso a paso, con systemd manteniendo el backend en marcha.

Elija este camino cuando los contenedores no estén permitidos o no se deseen en el servidor. Donde Docker esté disponible, [Docker Compose](../getting-started/setup.md) es más rápido de instalar y de actualizar, porque las imágenes llegan ya construidas y verificadas.

Los tres archivos de configuración que usa esta página están en [`deploy/bare-metal/`](https://github.com/<your-account>/turbo-ea/tree/main/deploy/bare-metal) en el repositorio, listos para copiar:

| Archivo | Se instala como | Finalidad |
|---|---|---|
| `turbo-ea.env.example` | `/etc/turbo-ea/turbo-ea.env` | La configuración del backend |
| `turbo-ea-backend.service` | `/etc/systemd/system/turbo-ea-backend.service` | Ejecuta el backend como servicio |
| `nginx-turbo-ea.conf` | `/etc/nginx/sites-available/turbo-ea` | HTTPS, cabeceras de seguridad, la aplicación y el editor de diagramas |

## Cómo encaja todo

```mermaid
flowchart LR
    U[Browser] -->|HTTPS 443| N[nginx]
    N -->|/api/| B[Backend — uvicorn<br/>127.0.0.1:8000, one process]
    N -->|/drawio/| D["Diagram editor files<br/>/var/www/turbo-ea/drawio"]
    N -->|everything else| H["The built app<br/>/var/www/turbo-ea/html"]
    B --> P[(PostgreSQL<br/>localhost:5432)]
    B --> F[(backend/data<br/>uploads and extensions)]
```

Solo nginx es accesible desde la red. El backend escucha en `127.0.0.1` y PostgreSQL en `localhost`.

**Esta es una instalación de producción, no la configuración de desarrollo.** La configuración de desarrollo de [CONTRIBUTING](https://github.com/<your-account>/turbo-ea/blob/main/CONTRIBUTING.md) ejecuta `uvicorn --reload` y el servidor de desarrollo de Vite (`npm run dev`), que sirven el código fuente sin compilar y están pensados para una persona que edita código. Aquí, el frontend se compila una vez en archivos estáticos que sirve nginx, el backend se ejecuta como servicio sin `--reload`, y nginx añade HTTPS, las cabeceras de seguridad y el editor de diagramas.

## Requisitos

| Componente | Versión | Notas |
|---|---|---|
| Linux | Ubuntu 24.04 LTS o Debian 12 | Los comandos siguientes usan `apt`. Los sistemas de la familia RHEL funcionan igual con `dnf` y sus propios nombres de paquete. |
| CPU, memoria, disco | 2 vCPU, 4 GB de RAM, 20 GB de disco | Suficiente para empezar. Solo la compilación del frontend necesita unos 4 GB de memoria. |
| PostgreSQL | 18 | La versión que el proyecto prueba y distribuye. |
| Python | 3.11 o posterior | Se recomienda 3.12 (la predeterminada de Ubuntu 24.04). |
| Node.js | 24, con npm 11 | Solo para **compilar** el frontend; consulte [Compilar en otra máquina](#building-on-another-machine). |
| nginx | 1.22 o posterior | Basta con el paquete de la propia distribución. |
| git | cualquiera | Obtiene el código y el editor DrawIO. |
| Certificado TLS | — | De la autoridad de certificación de su organización, o de Let's Encrypt si el servidor es accesible desde Internet. |

Todos los comandos de esta página se ejecutan con un usuario que tenga `sudo`.

## 1. Instalar los paquetes del sistema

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

En Debian 12, el Python del sistema es el 3.11, que es compatible.

## 2. Crear la cuenta de servicio y obtener el código

El backend se ejecuta con su propia cuenta sin privilegios, `turboea`, que es propietaria del código y de nada más.

```bash
if id turboea >/dev/null 2>&1; then
    sudo usermod --home /opt/turbo-ea turboea
else
    sudo useradd --system --home-dir /opt/turbo-ea --shell /usr/sbin/nologin turboea
fi
sudo install -d -m 755 -o turboea -g turboea /opt/turbo-ea

sudo -u turboea -H git clone https://github.com/<your-account>/turbo-ea.git /opt/turbo-ea/src
```

Estos comandos también funcionan cuando ya existe una cuenta `turboea`, por ejemplo de un intento anterior: trasladan su carpeta personal a `/opt/turbo-ea`, e `install -d` hace que esa carpeta pertenezca a `turboea` aunque root la haya creado antes. Todos los comandos de esta página que se ejecutan como `turboea` usan `-H`, para que git, pip y npm guarden sus cachés en esa carpeta personal.

Para instalar una versión concreta en lugar del código más reciente, haga checkout de su etiqueta:

```bash
cd /opt/turbo-ea/src
sudo -u turboea -H git checkout vX.Y.Z
```

El resto de esta página supone que el código está en `/opt/turbo-ea/src`. Si elige otra ubicación, cambie las rutas en `turbo-ea-backend.service` en consecuencia.

!!! tip "Sin acceso a Internet en el servidor"
    Clone el repositorio en una máquina que tenga acceso, copie la carpeta a `/opt/turbo-ea/src` y ejecute `sudo chown -R turboea:turboea /opt/turbo-ea/src`. Los pasos 4 y 6 también descargan paquetes; consulte [Compilar en otra máquina](#building-on-another-machine).

## 3. Crear la base de datos

```bash
sudo -u postgres psql <<'SQL'
CREATE USER turboea WITH PASSWORD 'replace-with-a-strong-password';
CREATE DATABASE turboea OWNER turboea;
\c turboea
CREATE EXTENSION IF NOT EXISTS pgcrypto;
SQL
```

No cree ninguna tabla: el backend crea todo el esquema la primera vez que arranca. `pgcrypto` lo usan algunas actualizaciones del esquema. Crearla aquí, como superusuario de PostgreSQL, hace que esas actualizaciones nunca dependan de los privilegios de la cuenta de la aplicación.

La configuración predeterminada de PostgreSQL en Ubuntu y Debian ya acepta conexiones con contraseña desde `localhost`, que es lo que usa el backend.

## 4. Instalar el backend

```bash
cd /opt/turbo-ea/src/backend
sudo -u turboea -H python3 -m venv .venv
sudo -u turboea -H .venv/bin/pip install --upgrade pip
sudo -u turboea -H .venv/bin/pip install .
sudo -u turboea -H mkdir -p data
```

La carpeta `data` contiene los archivos adjuntos, las extensiones instaladas y los paquetes de transferencia del espacio de trabajo. Es la única carpeta en la que escribe el backend y debe respaldarse junto con la base de datos.

## 5. Configurar e iniciar el backend

Instale el archivo de configuración, legible solo por root y por el grupo `turboea`:

```bash
sudo install -d -m 750 -o root -g turboea /etc/turbo-ea
sudo install -m 640 -o root -g turboea \
    /opt/turbo-ea/src/deploy/bare-metal/turbo-ea.env.example /etc/turbo-ea/turbo-ea.env

# Generate the secret key
python3 -c "import secrets; print(secrets.token_urlsafe(64))"

sudo nano /etc/turbo-ea/turbo-ea.env
```

Defina al menos estos valores:

| Ajuste | Valor |
|---|---|
| `SECRET_KEY` | El valor recién generado. El backend se niega a arrancar mientras siga el valor de ejemplo. |
| `ALLOWED_ORIGINS` | La dirección que los usuarios escriben en el navegador, por ejemplo `https://ea.example.org`. Sin barra final. |
| `POSTGRES_PASSWORD` | La contraseña elegida en el paso 3. |
| `TURBO_EA_BOOTSTRAP_ADMIN_EMAIL` | La dirección de correo del primer administrador. |
| `TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD` | Su primera contraseña: al menos 10 caracteres, con una mayúscula y un dígito. |

!!! warning "Guarde una copia de `SECRET_KEY` junto con sus copias de seguridad"
    La clave cifra secretos almacenados, como los secretos de cliente de SSO y las contraseñas SMTP. Una base de datos restaurada en un servidor con una clave distinta no puede leerlos.

!!! danger "`RESET_DB=true` elimina todos los datos"
    Deje `RESET_DB` y todos los ajustes `SEED_*` en `false`. Con `RESET_DB=true`, el siguiente arranque elimina todas las tablas.

Después instale e inicie el servicio:

```bash
sudo install -m 644 /opt/turbo-ea/src/deploy/bare-metal/turbo-ea-backend.service \
    /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now turbo-ea-backend

sudo journalctl -u turbo-ea-backend -f        # Ctrl+C to stop following
curl -s http://127.0.0.1:8000/api/health      # {"status":"ok","version":"..."}
```

El primer arranque crea el esquema, lo que tarda un poco. Cuando `/api/health` responde, el backend está listo.

!!! note "Exactamente un proceso de backend"
    No añada `--workers` ni ejecute una segunda copia. El flujo de actualizaciones en vivo, el limitador de frecuencia de inicios de sesión y la caché de permisos viven en la memoria del proceso, y los trabajos programados (limpieza de retención, instantáneas de KPI, tareas recurrentes) se ejecutan dentro de él. Un segundo proceso dividiría los tres primeros y ejecutaría cada trabajo dos veces.

## 6. Compilar el frontend e instalar el editor de diagramas

```bash
cd /opt/turbo-ea/src/frontend
sudo -u turboea -H npm ci
sudo -u turboea -H NODE_OPTIONS=--max-old-space-size=4096 npm run build

sudo install -d -m 755 /var/www/turbo-ea
sudo rsync -a --delete dist/ /var/www/turbo-ea/html/
```

El editor de diagramas es DrawIO, servido desde el mismo servidor. `scripts/e2e/install-drawio.sh` descarga exactamente la versión que usa la imagen de Docker y le aplica los mismos cambios. Ejecútelo como `turboea` y copie después el resultado a su lugar:

```bash
cd /opt/turbo-ea/src
sudo -u turboea -H bash scripts/e2e/install-drawio.sh /opt/turbo-ea/drawio-build
sudo rsync -a --delete /opt/turbo-ea/drawio-build/ /var/www/turbo-ea/drawio/
```

## 7. Configurar nginx y HTTPS

Coloque el certificado (con su cadena intermedia) y la clave privada:

```bash
sudo install -d -m 755 /etc/ssl/turbo-ea
sudo install -m 644 fullchain.pem /etc/ssl/turbo-ea/fullchain.pem
sudo install -m 600 privkey.pem   /etc/ssl/turbo-ea/privkey.pem
```

Instale el sitio, sustituyendo `ea.example.org` por el nombre del servidor:

```bash
sudo install -m 644 /opt/turbo-ea/src/deploy/bare-metal/nginx-turbo-ea.conf \
    /etc/nginx/sites-available/turbo-ea
sudo sed -i 's/ea\.example\.org/ea.your-company.org/g' /etc/nginx/sites-available/turbo-ea
sudo ln -s /etc/nginx/sites-available/turbo-ea /etc/nginx/sites-enabled/turbo-ea
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
```

El archivo del sitio reproduce lo que sirven las imágenes de Docker: las mismas cabeceras de seguridad y la misma Content-Security-Policy, el límite de subida de 21 MB (2 GB para las importaciones de espacio de trabajo), los ajustes que mantienen abierto el flujo de actualizaciones en vivo y las reglas de caché para la aplicación y el editor. Los comentarios del archivo explican cada parte.

!!! warning "Editar el sitio de nginx"
    En nginx, un `add_header` dentro de un `location` sustituye todas las cabeceras heredadas del bloque server. Por eso cada location del archivo repite el conjunto completo de cabeceras de seguridad. Una location que usted añada debe hacer lo mismo, o sus respuestas saldrán sin ninguna cabecera de seguridad.

Si un balanceador de carga u otro proxy inverso está delante de este servidor, descomente las líneas `set_real_ip_from` del archivo del sitio e indique la dirección del proxy. De lo contrario, el registro de auditoría y el límite de frecuencia de inicios de sesión verán la dirección del proxy para todos los usuarios.

Permita en el cortafuegos solo el tráfico web y SSH:

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
```

## 8. Primer inicio de sesión

1. Abra `https://ea.your-company.org` e inicie sesión con el administrador de arranque.
2. Cambie su contraseña: abra **Administración → Usuarios y roles**, haga clic en el icono de edición de su propia fila e introduzca una nueva contraseña en el campo **Contraseña**.
3. Elimine la línea `TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD` de `/etc/turbo-ea/turbo-ea.env` y ejecute `sudo systemctl restart turbo-ea-backend`. El arranque solo actúa mientras no exista ningún administrador, pero la contraseña no debe quedarse en el disco.
4. Cree las demás cuentas en **Administración → Usuarios y roles** (consulte [Usuarios y roles](users.md)) o conecte el inicio de sesión único (consulte [Autenticación y SSO](sso.md)).
5. Para enviar correos de notificación y enlaces de restablecimiento de contraseña, configure el correo en **Administración → Configuración** (consulte [Configuración general](settings.md#email)).

## 9. Comprobar la instalación

| Comprobación | Demuestra |
|---|---|
| Crear una ficha, recargar la página y volver a abrir la ficha. | El backend y la base de datos funcionan. |
| Abrir la ficha en dos pestañas del navegador, cambiarla en una y ver cómo se actualiza la otra. | El flujo de actualizaciones en vivo atraviesa nginx. |
| Crear un diagrama, añadir una forma y guardar. | El editor de diagramas se sirve correctamente. |
| Subir un archivo adjunto a una ficha y descargarlo. | La carpeta `data` es escribible. |
| Ejecutar `curl -sI https://ea.your-company.org/` y buscar `content-security-policy` en la salida. | Se envían las cabeceras de seguridad. |

## Servidores sin acceso a Internet { #offline }

Turbo EA funciona sin ninguna conexión saliente. Algunas funciones opcionales intentan llegar a Internet, y cada una está desactivada o simplemente informa de que no hay conexión:

- **Las notificaciones de actualización** comprueban a diario si hay una versión más reciente. Desactívelas en [Administración → Configuración → Notificaciones de actualización](settings.md#update-notifications).
- **La pestaña Tienda de extensiones** muestra una indicación en lugar del catálogo. Las extensiones se instalan desde archivos; consulte [Tienda de extensiones](extensions.md).
- **Las sugerencias de descripción con IA** necesitan un endpoint de modelo en su red; en caso contrario deje `AI_AUTO_CONFIGURE=false`. Consulte [Capacidades de IA](ai.md).
- **Las fuentes web** las carga el navegador desde Google Fonts, no el servidor. Sin acceso, el navegador recurre a sus propias fuentes.

### Compilar en otra máquina { #building-on-another-machine }

La instalación descarga paquetes de Python (paso 4), paquetes de npm y DrawIO (paso 6). Cuando el servidor no puede llegar a esas fuentes, haga las descargas en una máquina Linux con conexión, con la misma versión de distribución y la misma arquitectura de CPU, y copie los resultados:

- **Backend:** ejecute el paso 4 en la máquina con conexión en la misma ruta (`/opt/turbo-ea/src/backend`) y copie después `.venv`. Un entorno virtual solo funciona en la ruta donde se creó.
- **Frontend:** ejecute `npm ci` y `npm run build`, y copie después `frontend/dist/` a `/var/www/turbo-ea/html/` en el servidor. El servidor ya no necesita Node.js.
- **Editor de diagramas:** ejecute `install-drawio.sh` y copie la carpeta resultante a `/var/www/turbo-ea/drawio/`.

## Copias de seguridad

Respalde dos cosas y conserve `SECRET_KEY` con ellas:

1. **La base de datos.**
2. **La carpeta `data`** (`/opt/turbo-ea/src/backend/data`): archivos adjuntos, extensiones instaladas y paquetes de transferencia que no están en la base de datos.

Un trabajo nocturno que conserva 14 días:

```bash
sudo install -d -m 700 -o postgres /var/backups/turbo-ea
sudo tee /etc/cron.d/turbo-ea-backup >/dev/null <<'CRON'
30 2 * * * postgres pg_dump -Fc turboea > /var/backups/turbo-ea/db-$(date +\%F).dump
40 2 * * * root tar -czf /var/backups/turbo-ea/data-$(date +\%F).tar.gz -C /opt/turbo-ea/src/backend data
50 2 * * * root find /var/backups/turbo-ea -type f -mtime +14 -delete
CRON
```

Copie también las copias de seguridad a otra máquina; una copia en el mismo disco no sobrevive al disco.

Pruebe una restauración antes de que entren datos reales y periódicamente después:

```bash
sudo -u postgres createdb turboea_restore_test
sudo -u postgres pg_restore -d turboea_restore_test /var/backups/turbo-ea/db-YYYY-MM-DD.dump
sudo -u postgres psql -d turboea_restore_test -c 'SELECT count(*) FROM cards;'
sudo -u postgres dropdb turboea_restore_test
```

Para restaurar de verdad: detenga el backend, elimine y vuelva a crear la base de datos `turboea` como en el paso 3, restaure el volcado en ella con `pg_restore -d turboea`, extraiga el archivo `data` de nuevo en `/opt/turbo-ea/src/backend/` e inicie el backend. Más sobre la recuperación en [Operaciones y actualizaciones](operations.md#rollback-and-recovery).

## Actualización

Lea primero el changelog de cada versión entre la instalada y la de destino. Después:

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

El backend aplica las actualizaciones del esquema al arrancar, antes de atender peticiones; consulte [Cómo funcionan las actualizaciones](operations.md#how-upgrades-work-alembic-migrations).

!!! warning "Revierta con la copia de seguridad, no con código más antiguo"
    El código más antiguo nunca debe ejecutarse contra una base de datos que el código más nuevo ya ha actualizado. Para volver atrás, restaure `before-upgrade.dump` y el archivo de datos, haga checkout de la etiqueta anterior y repita los pasos 3 y 4.

## Solución de problemas

| Síntoma | Dónde mirar |
|---|---|
| El backend no arranca | `sudo journalctl -u turbo-ea-backend -n 100`. Las últimas líneas nombran el problema: normalmente la contraseña de la base de datos, el valor de ejemplo de `SECRET_KEY` o las reglas de la contraseña de arranque. |
| `502 Bad Gateway` | El backend no está en ejecución: `systemctl status turbo-ea-backend`. |
| Al iniciar sesión se vuelve a la página de inicio de sesión | `ALLOWED_ORIGINS` debe coincidir exactamente con la dirección del navegador, incluidos `https://` y cualquier puerto. |
| El editor de diagramas se queda en blanco | Falta `/var/www/turbo-ea/drawio/index.html`: repita la parte de DrawIO del paso 6. |
| Los cambios de otros usuarios solo aparecen tras recargar | La location `/api/` debe mantener `proxy_buffering off`. |
| Una subida falla con `413` | El archivo supera el límite de 20 MB para adjuntos. |
| `npm ci` rechaza el archivo de bloqueo | npm es anterior a la versión 11. Instale Node.js 24, que incluye npm 11. |
| La compilación del frontend se detiene con un error de memoria insuficiente | Mantenga `NODE_OPTIONS=--max-old-space-size=4096` y asegúrese de que la máquina tiene 4 GB de memoria libre. |

## No cubierto en esta página

- **El servidor MCP**, que permite a los asistentes de IA trabajar con los datos de Turbo EA, es un servicio aparte en `mcp-server/`. Es opcional; consulte [Integración MCP](mcp.md).
- **Publicar diagramas en otros sitios web** requiere locations adicionales de nginx (`/embed/`, `/drawio-embed/`) con sus propias reglas de incrustación. El archivo del sitio limita la incrustación al propio servidor.
- **Varios servidores o alta disponibilidad.** El backend se ejecuta como un solo proceso por diseño; para la redundancia, confíe en la replicación de PostgreSQL y en copias de seguridad restaurables en lugar de más copias del backend.
