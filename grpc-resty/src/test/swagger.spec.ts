/**
 * The OpenAPI document, checked without booting a server.
 *
 * `SwaggerModule.createDocument` builds the document from the module graph alone, so this asserts on
 * the same JSON Swagger UI consumes.
 *
 * The body case exists because it was broken once. A route parameter typed `Buffer` — which is how
 * `POST /greetings` receives its body, because resty has no `@Body` decorator — resolves to
 * `{type: "string", format: "binary"}` and is never treated as a request body, so the operation
 * carried no `requestBody` at all and Swagger UI rendered no body editor. `@ApiBody` restores it.
 */

import {SwaggerModule} from "@typeix/resty-swagger";
import {AppModule} from "@app/app.module";

describe("swagger document", () => {
  let document: any;

  beforeAll(async () => {
    document = await SwaggerModule.createDocument(AppModule);
  });

  it("should document the greeting routes", () => {
    expect(document.paths["/greetings"]).toBeDefined();
    expect(document.paths["/greetings"].post).toBeDefined();
    expect(document.paths["/greetings/count"].get).toBeDefined();
  });

  it("should describe a request body for POST /greetings", () => {
    const body = document.paths["/greetings"].post.requestBody;
    expect(body).toBeDefined();
    expect(body.required).toBe(true);
  });

  it("should describe the body fields Swagger UI needs to render an editor", () => {
    /**
     * `@Body({type: GreetBody})` makes the builder emit a `$ref` into `components/schemas` rather
     * than an inline schema, so the fields are resolved from there. They come from `@ApiProperty` on
     * the class, **not** from `@Body` — a class with undecorated fields produces
     * `{"type": "object", "properties": {}}` and an editor with nothing in it.
     */
    const reference = document.paths["/greetings"].post.requestBody.content["application/json"].schema;
    expect(reference.$ref).toBe("#/components/schemas/GreetBody");
    const schema = document.components.schemas.GreetBody;
    expect(schema.type).toBe("object");
    expect(schema.properties.name.type).toBe("string");
    expect(schema.properties.locale).toBeDefined();
    /** `locale` is optional, so it must not be listed as required */
    expect(schema.required).toContain("name");
    expect(schema.required).not.toContain("locale");
  });

  it("should document the count query parameter", () => {
    /**
     * `@ApiQuery`, not `@ApiParam`: the latter hardcodes `in: "path"`, so a query string annotated
     * with it produces a parameter Swagger looks for in the path and the field stays empty.
     */
    const parameters = document.paths["/greetings/count"].get.parameters ?? [];
    expect(parameters.some((item: any) => item.name === "name" && item.in === "query")).toBe(true);
  });
});
