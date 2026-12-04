<p align="center">
  <a href="https://typeix.com" target="blank">
    <img src="https://avatars.githubusercontent.com/u/38910665?s=200&v=4" width="120" alt="Typeix Logo" />
  </a>
</p>
<p align="center">
A progressive <a href="https://nodejs.org" target="_blank">Node.js</a>
tools for building efficient and scalable applications.
</p>

# @typeix/starter

[![Build Status][travis-img]][travis-url]
[![Coverage Status][coverage-img]][coverage-url]
![npm][npm-version-img]

## Description
Implementation example with typeorm and postgres.

The graphql endpoint is provided by `@typeix/resty-graphql` and mounted with `pipeGraphQL` in
`src/bootstrap.ts` after `pipeServer`. The entity is decorated with `@ObjectType` / `@Field`, the
resolver is declared in `providers` of `PgModule`, so the schema is generated from the live module
graph.

| Route | Content |
|---|---|
| `POST /graphql` | queries and mutations |
| `GET /graphql` with `Accept: text/html` | playground |
| `GET /graphql/schema.graphql` | SDL |
| `/users` | rest endpoints of the same service |

The rest routes are also documented by `@typeix/resty-swagger`, mounted in `src/bootstrap.ts`
after `pipeServer`:

| Route | Content |
|---|---|
| `/docs` | documentation page |
| `/docs/openapi.json` | OpenAPI document |
| `/docs/openapi.yaml` | same document as YAML |

The `User` entity carries decorators for both libraries, so one class feeds the graphql schema
and the OpenAPI components:

```ts
@Entity()
@ObjectType()
@ApiSchema({name: "User"})
export class User {
  @PrimaryGeneratedColumn()
  @Field()
  @ApiProperty({example: 1, readOnly: true})
  id: number;
}
```

## Installation
You need Docker in your development environment.

Start Postgres from the repository root — the compose file starts every service the starters
need, already configured with the credentials in `src/ormconfig.json`:

```shell
cd ..
docker compose up -d postgres
```

`api-typeorm-sql` uses the same `typeix` database and the same migration, so both starters can run
against this one instance and share the local dataset.

Without Docker Compose:

```shell
docker run -p 5432:5432 --name typeorm-pg -e POSTGRES_DB=typeix -e POSTGRES_PASSWORD=admin -e POSTGRES_USER=postgres -d postgres
```

Installing npm packages
```bash
$ npm install
```

## Running the app

```bash
# development
$ npm run start

# watch mode
$ npm run start:dev

# production mode
$ npm run start:prod
```

## Test

```bash
# unit tests
$ npm run test

# e2e tests
$ npm run test:e2e

# test coverage
$ npm run test:cov
```

## Support

Typeix is an MIT-licensed open source project. It can grow thanks to the sponsors and support by the amazing backers. If you'd like to join them, please [read more here](https://typeix.com/support).

## Stay in touch

* Author - [Igor Ivanovic](https://x.com/typeixframework)
* Website - [https://typeix.com](https://typeix.com)
* Twitter - [@typeixframework](https://twitter.com/typeixframework)

## License

Typeix is [MIT licensed](LICENSE).

[travis-url]: https://travis-ci.com/typeix/typeix
[travis-img]: https://travis-ci.com/typeix/typeix.svg?branch=main
[npm-version-img]: https://img.shields.io/npm/v/@typeix/resty
[coverage-img]: https://coveralls.io/repos/github/typeix/typeix/badge.svg?branch=main
[coverage-url]: https://coveralls.io/github/typeix/typeix?branch=mainaster

