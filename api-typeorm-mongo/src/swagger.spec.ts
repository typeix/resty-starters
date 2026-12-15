import {SwaggerModule} from "@typeix/resty-swagger";
import {AppModule} from "@app/app.module";

describe("Swagger document", () => {

  const document = SwaggerModule.createDocument(AppModule, {
    info: {title: "TypeORM Mongo API", version: "1.0.0"}
  });

  it("should document the user routes", () => {
    expect(document.openapi).toEqual("3.1.0");
    expect(Object.keys(document.paths)).toEqual(expect.arrayContaining([
      "/",
      "/users"
    ]));
    expect(document.paths["/users"].get.operationId).toEqual("getUsers");
    expect(document.paths["/users"].post.operationId).toEqual("createUser");
  });

  it("should render the ObjectId as a string property", () => {
    const schema = document.paths["/users"].get.responses["200"].content["application/json"].schema;
    expect(schema).toEqual({type: "array", items: {$ref: "#/components/schemas/User"}});
    const user = document.components.schemas.User as {properties: Record<string, any>};
    expect(Object.keys(user.properties)).toEqual([
      "id",
      "firstName",
      "lastName",
      "age"
    ]);
    expect(user.properties.id).toEqual(expect.objectContaining({
      type: "string",
      readOnly: true
    }));
  });
});
