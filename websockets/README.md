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

The websocket endpoint listens on `/ws` and answers every text frame with `RECEIVED: <payload>`.

## Swagger

`pipeSwagger` is called in `src/bootstrap.ts` after `pipeServer` and `pipeWebSocket`:

| Route | Content |
|---|---|
| `/docs` | documentation page |
| `/docs/openapi.json` | OpenAPI document |
| `/docs/openapi.yaml` | same document as YAML |

The document covers the http routes only: OpenAPI has no vocabulary for socket frames, so the
websocket endpoint is described in the document `info.description` instead of as a path.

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

