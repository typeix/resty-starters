import {SwaggerModule} from "@typeix/resty-swagger";
import {AppModule} from "@app/app.module";

describe("Swagger document", () => {

  const document = SwaggerModule.createDocument(AppModule, {
    info: {title: "Resty starter GraphQL", version: "1.0.0"}
  });

  it("should document the rest routes only", () => {
    expect(Object.keys(document.paths).sort()).toEqual(["/permissions", "/users"]);
    expect(document.paths["/users"].get.operationId).toEqual("getUsers");
    expect(document.paths["/permissions"].get.operationId).toEqual("getPermissions");
  });

  it("should describe the graphql models", () => {
    expect(Object.keys(document.components.schemas).sort()).toEqual(["Permission", "User"]);
    const user = document.components.schemas.User as {properties: Record<string, any>};
    expect(Object.keys(user.properties)).toEqual([
      "id",
      "firstName",
      "lastName",
      "age",
      "permissions"
    ]);
    expect(user.properties.permissions).toEqual({
      type: "array",
      items: {$ref: "#/components/schemas/Permission"}
    });
  });
});
