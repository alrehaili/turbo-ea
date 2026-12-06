# Servidor Linux (sem Docker)

O Turbo EA não precisa de Docker. O backend é uma aplicação Python, o frontend é um conjunto de ficheiros estáticos, e ambos correm diretamente num servidor Linux, ao lado do PostgreSQL e do nginx. Esta página instala essa pilha num único servidor, passo a passo, com o systemd a manter o backend em execução.

Escolha este caminho quando os contentores não são permitidos ou não são desejados no servidor. Onde o Docker está disponível, o [Docker Compose](../getting-started/setup.md) é mais rápido de instalar e de atualizar, porque as imagens chegam já construídas e verificadas.

Os três ficheiros de configuração usados por esta página estão em [`deploy/bare-metal/`](https://github.com/<your-account>/turbo-ea/tree/main/deploy/bare-metal) no repositório, prontos a copiar:

| Ficheiro | Instalado como | Finalidade |
|---|---|---|
| `turbo-ea.env.example` | `/etc/turbo-ea/turbo-ea.env` | As definições do backend |
| `turbo-ea-backend.service` | `/etc/systemd/system/turbo-ea-backend.service` | Executa o backend como serviço |
| `nginx-turbo-ea.conf` | `/etc/nginx/sites-available/turbo-ea` | HTTPS, cabeçalhos de segurança, a aplicação e o editor de diagramas |

## Como tudo se encaixa

```mermaid
flowchart LR
    U[Browser] -->|HTTPS 443| N[nginx]
    N -->|/api/| B[Backend — uvicorn<br/>127.0.0.1:8000, one process]
    N -->|/drawio/| D["Diagram editor files<br/>/var/www/turbo-ea/drawio"]
    N -->|everything else| H["The built app<br/>/var/www/turbo-ea/html"]
    B --> P[(PostgreSQL<br/>localhost:5432)]
    B --> F[(backend/data<br/>uploads and extensions)]
```

Apenas o nginx é acessível a partir da rede. O backend escuta em `127.0.0.1` e o PostgreSQL em `localhost`.

**Esta é uma instalação de produção, não a configuração de desenvolvimento.** A configuração de desenvolvimento em [CONTRIBUTING](https://github.com/<your-account>/turbo-ea/blob/main/CONTRIBUTING.md) executa `uvicorn --reload` e o servidor de desenvolvimento do Vite (`npm run dev`), que servem o código-fonte não compilado e destinam-se a uma pessoa que edita código. Aqui, o frontend é compilado uma vez em ficheiros estáticos que o nginx serve, o backend corre como serviço sem `--reload`, e o nginx acrescenta HTTPS, os cabeçalhos de segurança e o editor de diagramas.

## Requisitos

| Componente | Versão | Notas |
|---|---|---|
| Linux | Ubuntu 24.04 LTS ou Debian 12 | Os comandos abaixo usam `apt`. Os sistemas da família RHEL funcionam da mesma forma com `dnf` e os seus próprios nomes de pacotes. |
| CPU, memória, disco | 2 vCPU, 4 GB de RAM, 20 GB de disco | Suficiente para começar. Só a compilação do frontend precisa de cerca de 4 GB de memória. |
| PostgreSQL | 18 | A versão que o projeto testa e distribui. |
| Python | 3.11 ou posterior | Recomenda-se a 3.12 (a predefinida do Ubuntu 24.04). |
| Node.js | 24, com npm 11 | Apenas para **compilar** o frontend; ver [Compilar noutra máquina](#building-on-another-machine). |
| nginx | 1.22 ou posterior | O pacote da própria distribuição é suficiente. |
| git | qualquer | Obtém o código e o editor DrawIO. |
| Certificado TLS | — | Da autoridade de certificação da sua organização, ou do Let's Encrypt se o servidor for acessível a partir da Internet. |

Todos os comandos desta página são executados por um utilizador com `sudo`.

## 1. Instalar os pacotes do sistema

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

No Debian 12, o Python do sistema é o 3.11, que é suportado.

## 2. Criar a conta de serviço e obter o código

O backend corre com a sua própria conta sem privilégios, `turboea`, que é proprietária do código e de mais nada.

```bash
if id turboea >/dev/null 2>&1; then
    sudo usermod --home /opt/turbo-ea turboea
else
    sudo useradd --system --home-dir /opt/turbo-ea --shell /usr/sbin/nologin turboea
fi
sudo install -d -m 755 -o turboea -g turboea /opt/turbo-ea

sudo -u turboea -H git clone https://github.com/<your-account>/turbo-ea.git /opt/turbo-ea/src
```

Estes comandos também funcionam quando já existe uma conta `turboea`, por exemplo de uma tentativa anterior: movem a sua pasta pessoal para `/opt/turbo-ea`, e `install -d` faz com que essa pasta pertença a `turboea` mesmo que o root a tenha criado primeiro. Todos os comandos desta página executados como `turboea` usam `-H`, para que o git, o pip e o npm guardem as suas caches nessa pasta pessoal.

Para instalar uma versão específica em vez do código mais recente, faça checkout da sua etiqueta:

```bash
cd /opt/turbo-ea/src
sudo -u turboea -H git checkout vX.Y.Z
```

O resto desta página assume que o código está em `/opt/turbo-ea/src`. Se escolher outra localização, altere os caminhos em `turbo-ea-backend.service` em conformidade.

!!! tip "Sem acesso à Internet no servidor"
    Clone o repositório numa máquina com acesso, copie a pasta para `/opt/turbo-ea/src` e execute `sudo chown -R turboea:turboea /opt/turbo-ea/src`. Os passos 4 e 6 também descarregam pacotes; ver [Compilar noutra máquina](#building-on-another-machine).

## 3. Criar a base de dados

```bash
sudo -u postgres psql <<'SQL'
CREATE USER turboea WITH PASSWORD 'replace-with-a-strong-password';
CREATE DATABASE turboea OWNER turboea;
\c turboea
CREATE EXTENSION IF NOT EXISTS pgcrypto;
SQL
```

Não crie tabelas: o backend cria todo o esquema na primeira vez que arranca. O `pgcrypto` é usado por algumas atualizações do esquema. Criá-lo aqui, como superutilizador do PostgreSQL, garante que essas atualizações nunca dependem dos privilégios da conta da aplicação.

A configuração predefinida do PostgreSQL no Ubuntu e no Debian já aceita ligações com palavra-passe a partir de `localhost`, que é o que o backend usa.

## 4. Instalar o backend

```bash
cd /opt/turbo-ea/src/backend
sudo -u turboea -H python3 -m venv .venv
sudo -u turboea -H .venv/bin/pip install --upgrade pip
sudo -u turboea -H .venv/bin/pip install .
sudo -u turboea -H mkdir -p data
```

A pasta `data` contém os anexos, as extensões instaladas e os pacotes de transferência do espaço de trabalho. É a única pasta em que o backend escreve e tem de ter cópia de segurança em conjunto com a base de dados.

## 5. Configurar e iniciar o backend

Instale o ficheiro de definições, legível apenas pelo root e pelo grupo `turboea`:

```bash
sudo install -d -m 750 -o root -g turboea /etc/turbo-ea
sudo install -m 640 -o root -g turboea \
    /opt/turbo-ea/src/deploy/bare-metal/turbo-ea.env.example /etc/turbo-ea/turbo-ea.env

# Generate the secret key
python3 -c "import secrets; print(secrets.token_urlsafe(64))"

sudo nano /etc/turbo-ea/turbo-ea.env
```

Defina pelo menos estes valores:

| Definição | Valor |
|---|---|
| `SECRET_KEY` | O valor acabado de gerar. O backend recusa-se a arrancar enquanto o valor de exemplo continuar lá. |
| `ALLOWED_ORIGINS` | O endereço que os utilizadores escrevem no navegador, por exemplo `https://ea.example.org`. Sem barra final. |
| `POSTGRES_PASSWORD` | A palavra-passe escolhida no passo 3. |
| `TURBO_EA_BOOTSTRAP_ADMIN_EMAIL` | O endereço de e-mail do primeiro administrador. |
| `TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD` | A sua primeira palavra-passe: pelo menos 10 carateres, com uma letra maiúscula e um dígito. |

!!! warning "Guarde uma cópia de `SECRET_KEY` com as suas cópias de segurança"
    A chave cifra segredos armazenados, como os segredos de cliente SSO e as palavras-passe SMTP. Uma base de dados restaurada num servidor com uma chave diferente não os consegue ler.

!!! danger "`RESET_DB=true` elimina todos os dados"
    Deixe `RESET_DB` e todas as definições `SEED_*` em `false`. Com `RESET_DB=true`, o próximo arranque elimina todas as tabelas.

Depois instale e inicie o serviço:

```bash
sudo install -m 644 /opt/turbo-ea/src/deploy/bare-metal/turbo-ea-backend.service \
    /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now turbo-ea-backend

sudo journalctl -u turbo-ea-backend -f        # Ctrl+C to stop following
curl -s http://127.0.0.1:8000/api/health      # {"status":"ok","version":"..."}
```

O primeiro arranque cria o esquema, o que demora um pouco. Quando `/api/health` responde, o backend está pronto.

!!! note "Exatamente um processo de backend"
    Não adicione `--workers` nem execute uma segunda cópia. O fluxo de atualizações em direto, o limitador de taxa de inícios de sessão e a cache de permissões residem na memória do processo, e as tarefas agendadas (limpeza de retenção, instantâneos de KPI, tarefas recorrentes) executam-se dentro dele. Um segundo processo dividiria os três primeiros e executaria cada tarefa duas vezes.

## 6. Compilar o frontend e instalar o editor de diagramas

```bash
cd /opt/turbo-ea/src/frontend
sudo -u turboea -H npm ci
sudo -u turboea -H NODE_OPTIONS=--max-old-space-size=4096 npm run build

sudo install -d -m 755 /var/www/turbo-ea
sudo rsync -a --delete dist/ /var/www/turbo-ea/html/
```

O editor de diagramas é o DrawIO, servido a partir do mesmo servidor. O `scripts/e2e/install-drawio.sh` descarrega exatamente a versão que a imagem Docker usa e aplica-lhe as mesmas alterações. Execute-o como `turboea` e copie depois o resultado para o seu lugar:

```bash
cd /opt/turbo-ea/src
sudo -u turboea -H bash scripts/e2e/install-drawio.sh /opt/turbo-ea/drawio-build
sudo rsync -a --delete /opt/turbo-ea/drawio-build/ /var/www/turbo-ea/drawio/
```

## 7. Configurar o nginx e o HTTPS

Coloque o certificado (com a sua cadeia intermédia) e a chave privada:

```bash
sudo install -d -m 755 /etc/ssl/turbo-ea
sudo install -m 644 fullchain.pem /etc/ssl/turbo-ea/fullchain.pem
sudo install -m 600 privkey.pem   /etc/ssl/turbo-ea/privkey.pem
```

Instale o site, substituindo `ea.example.org` pelo nome do servidor:

```bash
sudo install -m 644 /opt/turbo-ea/src/deploy/bare-metal/nginx-turbo-ea.conf \
    /etc/nginx/sites-available/turbo-ea
sudo sed -i 's/ea\.example\.org/ea.your-company.org/g' /etc/nginx/sites-available/turbo-ea
sudo ln -s /etc/nginx/sites-available/turbo-ea /etc/nginx/sites-enabled/turbo-ea
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
```

O ficheiro do site reproduz o que as imagens Docker servem: os mesmos cabeçalhos de segurança e a mesma Content-Security-Policy, o limite de carregamento de 21 MB (2 GB para importações de espaço de trabalho), as definições que mantêm aberto o fluxo de atualizações em direto e as regras de cache para a aplicação e o editor. Os comentários no ficheiro explicam cada parte.

!!! warning "Editar o site do nginx"
    No nginx, um `add_header` dentro de um `location` substitui todos os cabeçalhos herdados do bloco server. É por isso que cada location do ficheiro repete o conjunto completo de cabeçalhos de segurança. Uma location que acrescente tem de fazer o mesmo, ou as suas respostas saem sem quaisquer cabeçalhos de segurança.

Se um balanceador de carga ou outro proxy inverso estiver à frente deste servidor, retire o comentário das linhas `set_real_ip_from` no ficheiro do site e indique o endereço do proxy. Caso contrário, o registo de auditoria e o limite de taxa de inícios de sessão veem o endereço do proxy para todos os utilizadores.

Permita na firewall apenas o tráfego web e o SSH:

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
```

## 8. Primeiro início de sessão

1. Abra `https://ea.your-company.org` e inicie sessão com o administrador de arranque.
2. Altere a sua palavra-passe: abra **Administração → Utilizadores e papéis**, clique no ícone de edição da sua própria linha e introduza uma nova palavra-passe no campo **Palavra-passe**.
3. Remova a linha `TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD` de `/etc/turbo-ea/turbo-ea.env` e execute `sudo systemctl restart turbo-ea-backend`. O arranque só atua enquanto não existir nenhum administrador, mas a palavra-passe não deve ficar no disco.
4. Crie as restantes contas em **Administração → Utilizadores e papéis** (ver [Utilizadores e papéis](users.md)) ou ligue o início de sessão único (ver [Autenticação e SSO](sso.md)).
5. Para enviar e-mails de notificação e ligações de reposição de palavra-passe, configure o e-mail em **Administração → Definições** (ver [Definições gerais](settings.md#email)).

## 9. Verificar a instalação

| Verificação | Prova |
|---|---|
| Criar um Card, recarregar a página e abrir o Card novamente. | O backend e a base de dados funcionam. |
| Abrir o Card em dois separadores do navegador, alterá-lo num e ver o outro atualizar. | O fluxo de atualizações em direto atravessa o nginx. |
| Criar um diagrama, adicionar uma forma e guardar. | O editor de diagramas é servido corretamente. |
| Carregar um anexo para um Card e depois descarregá-lo. | A pasta `data` tem permissão de escrita. |
| Executar `curl -sI https://ea.your-company.org/` e procurar `content-security-policy` na saída. | Os cabeçalhos de segurança são enviados. |

## Servidores sem acesso à Internet { #offline }

O Turbo EA funciona sem qualquer ligação de saída. Algumas funcionalidades opcionais tentam chegar à Internet, e cada uma está desativada ou simplesmente indica que está offline:

- **As notificações de atualização** verificam diariamente se existe uma versão mais recente. Desative-as em [Administração → Definições → Notificações de atualização](settings.md#update-notifications).
- **O separador Loja de extensões** mostra uma sugestão em vez do catálogo. As extensões instalam-se a partir de ficheiros; ver [Loja de extensões](extensions.md).
- **As sugestões de descrição por IA** precisam de um endpoint de modelo na sua rede; caso contrário, deixe `AI_AUTO_CONFIGURE=false`. Ver [Funcionalidades de IA](ai.md).
- **Os tipos de letra web** são carregados do Google Fonts pelo navegador, não pelo servidor. Sem acesso, o navegador recorre aos seus próprios tipos de letra.

### Compilar noutra máquina { #building-on-another-machine }

A instalação descarrega pacotes Python (passo 4), pacotes npm e o DrawIO (passo 6). Quando o servidor não consegue alcançar essas origens, faça os descarregamentos numa máquina Linux ligada, com a mesma versão da distribuição e a mesma arquitetura de CPU, e copie os resultados:

- **Backend:** execute o passo 4 na máquina ligada no mesmo caminho (`/opt/turbo-ea/src/backend`) e copie depois `.venv`. Um ambiente virtual só funciona no caminho onde foi criado.
- **Frontend:** execute `npm ci` e `npm run build` e copie depois `frontend/dist/` para `/var/www/turbo-ea/html/` no servidor. O servidor deixa então de precisar do Node.js.
- **Editor de diagramas:** execute `install-drawio.sh` e copie a pasta resultante para `/var/www/turbo-ea/drawio/`.

## Cópias de segurança

Faça cópia de segurança de duas coisas e guarde `SECRET_KEY` com elas:

1. **A base de dados.**
2. **A pasta `data`** (`/opt/turbo-ea/src/backend/data`): anexos, extensões instaladas e pacotes de transferência que não estão na base de dados.

Uma tarefa noturna, com retenção de 14 dias:

```bash
sudo install -d -m 700 -o postgres /var/backups/turbo-ea
sudo tee /etc/cron.d/turbo-ea-backup >/dev/null <<'CRON'
30 2 * * * postgres pg_dump -Fc turboea > /var/backups/turbo-ea/db-$(date +\%F).dump
40 2 * * * root tar -czf /var/backups/turbo-ea/data-$(date +\%F).tar.gz -C /opt/turbo-ea/src/backend data
50 2 * * * root find /var/backups/turbo-ea -type f -mtime +14 -delete
CRON
```

Copie também as cópias de segurança para outra máquina; uma cópia no mesmo disco não sobrevive ao disco.

Teste uma restauração antes de entrarem dados reais e periodicamente depois disso:

```bash
sudo -u postgres createdb turboea_restore_test
sudo -u postgres pg_restore -d turboea_restore_test /var/backups/turbo-ea/db-YYYY-MM-DD.dump
sudo -u postgres psql -d turboea_restore_test -c 'SELECT count(*) FROM cards;'
sudo -u postgres dropdb turboea_restore_test
```

Para restaurar a sério: pare o backend, elimine e volte a criar a base de dados `turboea` como no passo 3, restaure nela o dump com `pg_restore -d turboea`, extraia o arquivo `data` de volta para `/opt/turbo-ea/src/backend/` e inicie o backend. Mais sobre a recuperação em [Operações e atualizações](operations.md#rollback-and-recovery).

## Atualização

Leia primeiro o changelog de todas as versões entre a instalada e a de destino. Depois:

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

O backend aplica as atualizações do esquema quando arranca, antes de atender pedidos; ver [Como funcionam as atualizações](operations.md#how-upgrades-work-alembic-migrations).

!!! warning "Reverta com a cópia de segurança, não com código mais antigo"
    O código mais antigo nunca deve correr numa base de dados que o código mais recente já atualizou. Para voltar atrás, restaure `before-upgrade.dump` e o arquivo de dados, faça checkout da etiqueta anterior e repita os passos 3 e 4.

## Resolução de problemas

| Sintoma | Onde procurar |
|---|---|
| O backend não arranca | `sudo journalctl -u turbo-ea-backend -n 100`. As últimas linhas indicam o problema: normalmente a palavra-passe da base de dados, o valor de exemplo de `SECRET_KEY` ou as regras da palavra-passe de arranque. |
| `502 Bad Gateway` | O backend não está em execução: `systemctl status turbo-ea-backend`. |
| O início de sessão regressa à página de início de sessão | `ALLOWED_ORIGINS` tem de coincidir exatamente com o endereço do navegador, incluindo `https://` e qualquer porta. |
| O editor de diagramas fica em branco | Falta `/var/www/turbo-ea/drawio/index.html`: repita a parte do DrawIO do passo 6. |
| As alterações de outros utilizadores só aparecem após recarregar | A location `/api/` tem de manter `proxy_buffering off`. |
| Um carregamento falha com `413` | O ficheiro excede o limite de 20 MB para anexos. |
| O `npm ci` recusa o ficheiro de bloqueio | O npm é anterior à versão 11. Instale o Node.js 24, que inclui o npm 11. |
| A compilação do frontend para com um erro de memória insuficiente | Mantenha `NODE_OPTIONS=--max-old-space-size=4096` e certifique-se de que a máquina tem 4 GB de memória livre. |

## Não abordado nesta página

- **O servidor MCP**, que permite que assistentes de IA trabalhem com os dados do Turbo EA, é um serviço separado em `mcp-server/`. É opcional; ver [Integração MCP](mcp.md).
- **Publicar diagramas noutros sites web** requer locations adicionais do nginx (`/embed/`, `/drawio-embed/`) com as suas próprias regras de incorporação. O ficheiro do site limita a incorporação ao próprio servidor.
- **Vários servidores ou alta disponibilidade.** O backend corre como um único processo por conceção; para redundância, confie na replicação do PostgreSQL e em cópias de segurança restauráveis em vez de mais cópias do backend.
