# OpenMetadata Catalog

Turbo EA can read the physical tables and foreign keys an [OpenMetadata](https://open-metadata.org/) server holds, so people can explore them as a read-only diagram and save a selection as a physical data model (see [Creating a physical model from a catalog](../guide/data-models.md#creating-a-physical-model-from-a-catalog)). Turbo EA only reads metadata. It never writes to OpenMetadata and never reads the data in the tables.

An administrator connects Turbo EA to OpenMetadata at runtime, in the admin UI: nothing has to be set in the server's environment first. An operator who wants to pin which servers may be used can still do so (see [Optional: pin the servers](#optional-pin-the-servers-operator)).

## Add the connection (administrator)

Open **Admin > Settings > Integrations > OpenMetadata** and click **Add connection**:

- **Name**: how the connection is shown to people.
- **Server**: the OpenMetadata address, as `scheme://host[:port]` with no path, for example `https://openmetadata.example.com:8585`. Both `https://` and `http://` are accepted, on a public or a private network address. For an `http://` address the form shows **Must use HTTPS** in red, because the connection and the bot token are not encrypted; it still saves, but use `https://` wherever you can.
- **Bot token**: a token of an OpenMetadata bot that may read the schemas you want to show. Use a bot with read-only access. The token is stored encrypted and never shown again; when you edit the connection, leave it empty to keep it.
- **Timeout (seconds)** and **Tables per diagram**.
- **Enabled**.

When Turbo EA runs in Docker, `localhost` and `127.0.0.1` are Turbo EA's own container, not your computer, and the form says so in red. For an OpenMetadata server on the same computer use `http://host.docker.internal:8585` (Docker Desktop), or the server's network address.

Turbo EA never contacts link-local addresses (such as the cloud metadata service at `169.254.169.254`), multicast, reserved or unspecified addresses.

Click **Test connection** to check that the server answers and the token is accepted. The connection then shows **Healthy** with the OpenMetadata version, or **Check failed** with the reason.

Finally click **Choose schemas** and tick the schemas people may explore. Nothing is shown to anyone until at least one schema is chosen; tables outside the chosen schemas are never read, even when a foreign key points to them.

## Optional: pin the servers (operator)

An operator can restrict the connections to a fixed list of servers. When `CATALOG_ALLOWED_ORIGINS` is set, the **Server** field becomes a list of those servers and a note says the list is pinned. Set these variables where the backend reads its settings, then restart the backend:

| Variable | Set it to |
|---|---|
| `CATALOG_ALLOWED_ORIGINS` | The allowed OpenMetadata origins: `scheme://host[:port]`, with no path, comma-separated. Empty (the default) means administrators type the address themselves. |
| `CATALOG_DEV_HTTP_ORIGINS` | With the list set: the same origin again, **only** if the server is reached over plain `http://`. |
| `CATALOG_PRIVATE_ORIGINS` | With the list set: the same origin again, **only** if the server's host name resolves to a private or loopback address. |
| `CATALOG_GRAPH_DEFAULT_TABLES` | Optional, either way. The tables per diagram a new connection starts with (default `50`). |
| `CATALOG_GRAPH_MAX_TABLES` | Optional, either way. The most tables per diagram an administrator may allow (default `150`). |

An origin must match exactly: `https://openmetadata.example.com` and `https://openmetadata.example.com:8585` are different origins.

**Example: pin one server inside the company network, over https**

```
CATALOG_ALLOWED_ORIGINS=https://openmetadata.corp.example:8585
CATALOG_PRIVATE_ORIGINS=https://openmetadata.corp.example:8585
```

Where the settings go:

| Installation | File | Restart |
|---|---|---|
| [Bare metal](bare-metal.md) | `/etc/turbo-ea/turbo-ea.env` | `sudo systemctl restart turbo-ea-backend` |
| Docker Compose | `.env` next to `docker-compose.yml` | `docker compose up -d` |
| [Kubernetes & Cloud](kubernetes.md), [Managed Container Services](managed-containers.md) | The backend's environment variables | Redeploy the backend |

Removing an origin from the list later cuts the traffic at once: the connection stays, marked **Server no longer allowed**, and the explorer stops showing it.

## Who can use it

| Permission | Allows |
|---|---|
| `catalog.manage` | Add, edit, test and delete connections, and choose their schemas |
| `catalog.view` | Open **Explore catalog** under Data Models and read the chosen schemas |

No built-in role other than administrators has either permission: grant `catalog.view` to the roles that should explore the catalog under [Users & Roles](users.md). Saving a selection as a physical data model also needs `data_models.edit` and `data_models.import`.

Adding, changing and deleting a connection (including a change of its server address), and each physical model saved from the catalog, are recorded in the [Security & admin log](audit-log.md). The token never appears there.

## Troubleshooting

| What you see | What to check |
|---|---|
| **Check failed**: the catalog could not be reached, on `localhost` or `127.0.0.1` | Inside Docker that is Turbo EA's own container, and the message says so. Use `host.docker.internal` or the server's network address. |
| With a pinned list: the server resolves to a private address | Add the origin to `CATALOG_PRIVATE_ORIGINS`. |
| **Check failed**: an address that is never allowed | The host resolves to a link-local, multicast or reserved address; use another address for the server. |
| With a pinned list: a server over `http://` is refused | Add the origin to `CATALOG_DEV_HTTP_ORIGINS`. |
| **Check failed** with an authorization error | The bot token is wrong, expired, or the bot may not read the metadata. |
| **Server no longer allowed** | The origin was removed from `CATALOG_ALLOWED_ORIGINS`. |
| **Explore catalog** is missing for a user | Their role lacks `catalog.view`, or no schema is chosen on an enabled connection. |
