import {SwaggerModule} from "@typeix/resty-swagger";
import {AppModule} from "@app/app.module";

describe("Swagger document", () => {

  const document = SwaggerModule.createDocument(AppModule, {
    info: {title: "Websockets starter", version: "1.0.0"}
  });

  it("should document the http routes and leave out the socket controller", () => {
    expect(Object.keys(document.paths)).toEqual(["/"]);
    expect(document.paths["/"].get.operationId).toEqual("getHello");
    expect(document.paths["/"].get.responses["200"].content["text/plain"].schema).toEqual({type: "string"});
  });
});
