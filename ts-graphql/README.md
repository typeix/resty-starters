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

[Typeix](https://github.com/typeix/typeix) framework TypeScript starter repository.

Rest endpoints are served by `@typeix/resty`, the graphql endpoint is provided by
`@typeix/resty-graphql`. The schema is built from decorator metadata, resolvers are resolved
through dependency injection.

## GraphQL

`pipeGraphQL` is called in `src/bootstrap.ts` after `pipeServer`:

| Route | Content |
|---|---|
| `POST /graphql` | queries and mutations |
| `GET /graphql?query=...` | queries only |
| `GET /graphql` with `Accept: text/html` | playground |
| `GET /graphql/schema.graphql` | SDL |

Resolvers are registered as `providers` of the module that declares them, so they are part of the
module graph the graphql server scans. The scanner also reads `controllers`, so either list puts a
resolver in the schema; `providers` is the honest place because a resolver is not a route:

```ts
@Injectable()
@Resolver(() => User)
export class UserResolver {
  @Query(() => [User])
  users(@Args({name: "firstName", type: String, nullable: true}) firstName: string): Array<User> {
    return this.userService.findByName(firstName);
  }

  @ResolveField(() => [Permission])
  permissions(@Parent() user: User): Array<Permission> {
    return this.permissionService.find(user);
  }
}
```

### Migrating from type-graphql

`@typeix/resty-graphql` generates the schema from decorator metadata and resolves resolvers
through the typeix injector, so there is no `GraphQLController` and no `buildSchema` call:

| type-graphql | `@typeix/resty-graphql` |
|---|---|
| `@Resolver(User)` | `@Resolver(() => User)` |
| `@FieldResolver()` + `@Root()` | `@ResolveField(() => Type)` + `@Parent()` |
| `@Arg("firstName", {nullable: true})` | `@Args({name: "firstName", type: String, nullable: true})` |
| `@Field(() => ID)` | `@Field()` on a `number` property |

Types are inferred from the declared property type and numeric fields map to `Float`, so a
numeric id is exposed as `Float!` rather than `ID!`. Pass an explicit thunk only where
TypeScript erases the type (`async` results, arrays, unions, `import type`).

## Swagger

The rest controllers are documented by `@typeix/resty-swagger`, mounted in `src/bootstrap.ts`
after `pipeServer`:

| Route | Content |
|---|---|
| `/docs` | documentation page |
| `/docs/openapi.json` | OpenAPI document |
| `/docs/openapi.yaml` | same document as YAML |

Only rest routes appear in the document, the graphql endpoint publishes its own playground and
SDL. The models carry decorators for both libraries, so the same class feeds the graphql schema
and the OpenAPI components:

```ts
@ObjectType()
@ApiSchema({name: "User"})
export class User {
  @Field()
  @ApiProperty({example: 1})
  id: number;
}
```

## Installation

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

