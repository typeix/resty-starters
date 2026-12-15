import {SwaggerModule} from "@typeix/resty-swagger";
import {Application} from "@app/application";

function mediaTypeOf(operation: any, status: string): Array<string> {
  const response = operation.responses[status];
  return Object.keys(response?.content ?? {});
}

describe("Swagger document", () => {

  const document = SwaggerModule.createDocument(Application, {
    info: {title: "File Upload starter", version: "1.0.0"}
  });

  it("should document the routes of the root and imported modules", () => {
    expect(Object.keys(document.paths).sort()).toEqual([
      "/",
      "/admin",
      "/admin/fire",
      "/admin/throw",
      "/assets/{file}",
      "/favicon.ico",
      "/file/upload",
      "/params/{id}/{name}"
    ]);
  });

  it("should render a wildcard route as a path parameter", () => {
    expect(document.paths["/assets/{file}"].get.parameters).toEqual([
      expect.objectContaining({name: "file", in: "path", required: true})
    ]);
  });

  it("should use the declared content types", () => {
    expect(mediaTypeOf(document.paths["/favicon.ico"].get, "200")).toEqual(["application/octet-stream"]);
    expect(mediaTypeOf(document.paths["/"].get, "200")).toEqual(["text/html"]);
    expect(mediaTypeOf(document.paths["/params/{id}/{name}"].get, "200")).toEqual(["text/html"]);
    expect(mediaTypeOf(document.paths["/assets/{file}"].get, "200")).toEqual(["application/octet-stream"]);
  });

  it("should document both verbs of the shared upload action", () => {
    const upload = document.paths["/file/upload"];
    const operationIds = [upload.get.operationId, upload.post.operationId];
    expect(operationIds.filter(Boolean)).toHaveLength(2);
    expect(new Set(operationIds).size).toBe(2);
  });
});
