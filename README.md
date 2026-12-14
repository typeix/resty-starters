<p align="center">
  <a href="https://typeix.com" target="blank">
    <img src="https://avatars.githubusercontent.com/u/38910665?s=200&v=4" width="120" alt="Typeix Logo" />
  </a>
</p>
<p align="center">
A progressive <a href="https://nodejs.org" target="_blank">Node.js</a>
framework for building scalable applications.
</p>

# Info

[![Build Status][actions-url]][actions-img]

* [Typeix Official](https://typeix.com)
* `@typeix/resty` is typescript lightweight framework for node js
* Works with node version >= 26.0.0

# Starters
* [Api TypeOrm starter](api-typeorm-sql) -> typeorm implementation with resty framework and OpenAPI docs via `@typeix/resty-swagger`
* [Api TypeOrm Mongo starter](api-typeorm-mongo) -> typeorm mongo implementation with resty framework and OpenAPI docs via `@typeix/resty-swagger`
* [GraphQL starter](ts-graphql) -> code first graphql and rest endpoints via `@typeix/resty-graphql`, rest routes documented with `@typeix/resty-swagger`
* [GraphQL TypeOrm starter](graphql-typeorm-sql) -> graphql on top of typeorm and postgres via `@typeix/resty-graphql`, rest routes documented with `@typeix/resty-swagger`
* [Websockets starter](websockets) -> websocket application via `@typeix/resty-ws`, http routes documented with `@typeix/resty-swagger`
* [Socket.io starter](webapp-socket-io) -> socket.io application via `@typeix/resty-socket-io`, http routes documented with `@typeix/resty-swagger`
* [File Upload starter](web-app-file-upload) -> file upload application with busboy and handlebars templating engine, documented with `@typeix/resty-swagger`
* [Security starter](api-resty-security) -> identity and access control via `@typeix/resty-security`: JWT, Basic login, API keys, roles, permissions, tenant rules, method guards, protected docs
* [Chat system starter](chat-system) -> registration and login, public/private channels, private threads, STOMP over WebSockets via `@typeix/resty-stomp` with an ActiveMQ Artemis relay
* [gRPC starter](grpc-resty) -> rest and gRPC in one process via `@typeix/resty-grpc`, one shared module graph, health probe and reflection
* [Kafka starter](kafka-resty) -> a rest endpoint publishing to Kafka and a Kafka listener consuming it via `@typeix/resty-kafka`, one shared module graph
* [AI agent starter](resty-ai) -> a secured AI agent via `@typeix/resty-ai`: streaming and buffered model calls, tools with a zod schema, and authorization **inside** each tool, because a route rule cannot see which tool the model chose; plus `@typeix/resty-security` over every endpoint and a mongo ledger for usage and tool denials
* [Caching starter](api-caching) -> read-through, write-through and tag invalidation via `@typeix/resty-caching`: three policies over two stores (memory and Redis), negative caching, a conditional key that bypasses the cache, and a counter that proves the source of truth was not reached
* [Observability starter](api-observe) -> tracing via `@typeix/resty-observe`: one `@ObserveConfiguration` decorator wires OpenTelemetry into the router, every request produces a server span, services add internal and client spans around their work, errors are recorded with status and exception, and `GET /admin/spans` makes the recorded spans visible without an external collector

# Infrastructure

Five starters need a database, a broker or a cache. `docker-compose.yml` starts every service they need with the
credentials already committed in each `src/ormconfig.json`, so no configuration is required:

```shell
docker compose up -d --wait     # starts every service, waits until healthy
docker compose ps               # all should report (healthy)
docker compose down             # stop, keep the data volumes
docker compose down -v          # stop and delete the data
```

| Service | Image | Credentials | Used by |
|---|---|---|---|
| `postgres` | `postgres:16-alpine` | `postgres` / `admin`, database `typeix` | `api-typeorm-sql`, `graphql-typeorm-sql`, `chat-system` |
| `mongo` | `mongo:7` | no auth, database `typeix` | `api-typeorm-mongo`, `resty-ai` |
| `activemq` | `apache/activemq-artemis:2.44.0` | `artemis` / `artemis`, console on 8161 | `chat-system` (STOMP relay on 61613) |
| `kafka` | `apache/kafka:4.1.0` | none, plain text on 9092 | nothing yet — see the note below |
| `redis` | `redis:7-alpine` | no auth, database 0 | `api-caching` (the `listing` policy) |

`kafka` runs in KRaft mode, so there is no Zookeeper service to start. **No starter uses it yet**:
`@typeix/resty-kafka` shipped in `@typeix` 9.5.0-rc.4 and nothing here depends on it, so it is here
ahead of a kafka starter rather than for a running one.

`ts-graphql`, `web-app-file-upload`, `websockets`, `webapp-socket-io`, `api-resty-security`,
`grpc-resty` and `api-observe` need no infrastructure.

`api-caching` is the one service a starter **degrades** without. `docker compose up -d redis` and the
`listing` policy runs on Redis; skip it and the application still boots and every route still answers,
because `@typeix/resty-caching` opens no connection of its own and `failOpen` turns a store failure
into a miss. `GET /admin/health` reports which store each policy resolved to.

`resty-ai` connects to mongo **lazily and optionally**: with no database up it still boots and serves
every endpoint, and the usage ledger and audit trail degrade to a warning. It also needs no API key — the
specs and the dev server run against an in-memory model. Set `OPENAI_API_KEY` or `ANTHROPIC_API_KEY`, or
point `LOCAL_AI_BASE_URL` at an Ollama-style endpoint, to talk to a real model.

Only the services you need can be started individually:

```shell
docker compose up -d postgres   # for the REST or GraphQL starter on Postgres
docker compose up -d mongo      # for the Mongo starter
docker compose up -d activemq   # for the chat starter's STOMP relay
```

`chat-system` needs **both** `postgres` and `activemq`: Postgres holds the history, Artemis fans out live
messages. Its tables are prefixed `chat_`, so they coexist with the `user` table owned by `api-typeorm-sql` in
the shared `typeix` database.

Host ports are overridable when something already listens on the defaults:

```shell
POSTGRES_PORT=55432 MONGO_PORT=27018 docker compose up -d
```

The REST and GraphQL starters ship the same migration and therefore intentionally share the `typeix`
database. The migration is recorded once in the `migrations` table, the second application sees it
as applied, and both starters read the same rows — useful when comparing the REST and GraphQL
implementations against identical data. `chat-system` does not take part in this: its own
`1733500000000-ChatSchema` migration creates the `chat_`-prefixed tables. Use `docker compose down -v`
to start from an empty schema.


[actions-url]: https://github.com/typeix/resty-starters/actions/workflows/ci.yml/badge.svg
[actions-img]: https://github.com/typeix/resty-starters/actions/workflows/ci.yml
