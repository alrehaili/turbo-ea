# OpenMetadata Catalog

Turbo EA can read the physical tables and foreign keys an [OpenMetadata](https://open-metadata.org/) server holds, so people can explore them as a read-only diagram and save a selection as a physical data model (see [Creating a physical model from a catalog](../guide/data-models.md#creating-a-physical-model-from-a-catalog)). Turbo EA only reads metadata. It never writes to OpenMetadata and never reads the data in the tables.

Connecting takes two steps, done by two different people:

1. **The operator** of the installation lists the OpenMetadata servers the backend may contact, in the server's environment.
2. **An administrator** adds the connection in Turbo EA, with a bot token, and chooses which schemas people may explore.

## 1. Allow the server (operator)

The backend contacts no catalog server unless its address is listed in its environment. Set these variables where the backend reads its settings, then restart the backend:

| Variable | Set it to |
|---|---|
| `CATALOG_ALLOWED_ORIGINS` | The OpenMetadata server's origin: `scheme://host[:port]`, with no path. Several servers are comma-separated. Empty (the default) means no catalog traffic at all. |
| `CATALOG_DEV_HTTP_ORIGINS` | The same origin again, **only** if the server is reached over plain `http://`. Without it, only `https://` is allowed. |
| `CATALOG_PRIVATE_ORIGINS` | The same origin again, **only** if the server's host name resolves to a private or loopback address (for example `10.x.x.x`, `192.168.x.x` or `127.0.0.1`). Without it, such addresses are refused. |
| `CATALOG_GRAPH_DEFAULT_TABLES` | Optional. The tables per diagram a new connection starts with (default `50`). |
| `CATALOG_GRAPH_MAX_TABLES` | Optional. The most tables per diagram an administrator may allow (default `150`). |

An origin must match exactly: `https://openmetadata.example.com` and `https://openmetadata.example.com:8585` are different origins.

**Example: an OpenMetadata server inside the company network, over https**

```
CATALOG_ALLOWED_ORIGINS=https://openmetadata.corp.example:8585
CATALOG_PRIVATE_ORIGINS=https://openmetadata.corp.example:8585
```

**Example: a test server over plain http on a private address**

```
CATALOG_ALLOWED_ORIGINS=http://192.0.2.10:8585
CATALOG_DEV_HTTP_ORIGINS=http://192.0.2.10:8585
CATALOG_PRIVATE_ORIGINS=http://192.0.2.10:8585
```

Where the settings go:

| Installation | File | Restart |
|---|---|---|
| [Bare metal](bare-metal.md) | `/etc/turbo-ea/turbo-ea.env` | `sudo systemctl restart turbo-ea-backend` |
| Docker Compose | `.env` next to `docker-compose.yml` | `docker compose up -d` |
| [Kubernetes & Cloud](kubernetes.md), [Managed Container Services](managed-containers.md) | The backend's environment variables | Redeploy the backend |

Removing an origin later cuts the traffic at once: the connection stays, marked **Server no longer allowed**, and the explorer stops showing it.

## 2. Add the connection (administrator)

Open **Admin > Settings > Integrations > OpenMetadata** and click **Add connection**:

- **Name**: how the connection is shown to people.
- **Server**: one of the origins the operator allowed. The list is empty, with a note naming `CATALOG_ALLOWED_ORIGINS`, until the operator has set it. This is why a URL cannot be typed freely.
- **Bot token**: a token of an OpenMetadata bot that may read the schemas you want to show. Use a bot with read-only access. The token is stored encrypted and never shown again; when you edit the connection, leave it empty to keep it.
- **Timeout (seconds)** and **Tables per diagram**.
- **Enabled**.

Click **Test connection** to check that the server answers and the token is accepted. The connection then shows **Healthy** with the OpenMetadata version, or **Check failed** with the reason.

Finally click **Choose schemas** and tick the schemas people may explore. Nothing is shown to anyone until at least one schema is chosen; tables outside the chosen schemas are never read, even when a foreign key points to them.

## Who can use it

| Permission | Allows |
|---|---|
| `catalog.manage` | Add, edit, test and delete connections, and choose their schemas |
| `catalog.view` | Open **Explore catalog** under Data Models and read the chosen schemas |

No built-in role other than administrators has either permission: grant `catalog.view` to the roles that should explore the catalog under [Users & Roles](users.md). Saving a selection as a physical data model also needs `data_models.edit` and `data_models.import`.

Adding, changing and deleting a connection, and each physical model saved from the catalog, are recorded in the [Security & admin log](audit-log.md). The token never appears there.

## Troubleshooting

| What you see | What to check |
|---|---|
| The **Server** list is empty | `CATALOG_ALLOWED_ORIGINS` is not set, or the backend was not restarted after setting it. |
| **Check failed** on a server over `http://` | Add the origin to `CATALOG_DEV_HTTP_ORIGINS`. |
| **Check failed** on a server inside your network | Add the origin to `CATALOG_PRIVATE_ORIGINS`. |
| **Check failed** with an authorization error | The bot token is wrong, expired, or the bot may not read the metadata. |
| **Server no longer allowed** | The origin was removed from `CATALOG_ALLOWED_ORIGINS`. |
| **Explore catalog** is missing for a user | Their role lacks `catalog.view`, or no schema is chosen on an enabled connection. |
