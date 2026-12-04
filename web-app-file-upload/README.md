<p align="center">
  <a href="https://typeix.com" target="blank">
    <img src="https://avatars.githubusercontent.com/u/38910665?s=200&v=4" width="120" alt="Typeix Logo" />
  </a>
</p>
<p align="center">
A progressive <a href="https://nodejs.org" target="_blank">Node.js</a>
framework for building scalable applications.
</p>

# @typeix/resty web application starter


* This is official starter and preview of application development with @typeix/resty
* [Typeix Official && Documentation](https://typeix.com)
* `@typeix/resty` is typescript lightweight framework for node js
* Works with node version >= 12.9.x > latest


### Running demo:
* Checkout repo

```npm
npm install
npm start
npm run start:dev
```


### Implemented routes:
* http://localhost:8080/
* http://localhost:8080/admin
* http://localhost:8080/admin/throw
* http://localhost:8080/admin/fire
* http://localhost:8080/params/100/anyparam
* http://localhost:8080/favicon.ico
* http://localhost:8080/assets/favicon.ico
* http://localhost:8080/dynamic
* http://localhost:8080/dynamic-simulation
* http://localhost:8080/dynamic-db-simulation

### Swagger

`pipeSwagger` is called in `src/bootstrap.ts` after `pipeServer`:

| Route | Content |
|---|---|
| http://localhost:8080/docs | documentation page |
| http://localhost:8080/docs/openapi.json | OpenAPI document |
| http://localhost:8080/docs/openapi.yaml | same document as YAML |

The html pages, the static assets and the upload form are all described. Two details worth
knowing when reading the document:

* the `POST /file/upload` route consumes `multipart/form-data`, but `ApiBodyOptions` has no
  `contentType`, so the upload body is described in the operation text instead of a `requestBody`
  entry that would have to claim a wrong media type;
* the favicon and asset routes derive their content type from the served file, so they are
  documented as binary payloads instead of a hardcoded mime type.

The dynamic routes (`/dynamic*`) are registered at runtime by `DynamicRouteRule`, not by a
`@Controller`, so they do not appear in the document.
