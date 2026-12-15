import {fakeHttpServer, FakeServerApi} from "@typeix/resty";
import {AppModule} from "@app/app.module";

describe("AppController (e2e)", () => {
  let app: FakeServerApi;

  beforeEach(async () => {
    app = await fakeHttpServer(AppModule);
  });

  it("/users (GET)", async () => {
    const response = await app.GET("/users");
    expect(response.getStatusCode()).toEqual(200);
    const users = JSON.parse(response.getBody().toString());
    expect(users).toHaveLength(2);
    expect(users[0]).toMatchObject({id: 1, firstName: "John", lastName: "Doe", age: 30});
    expect(users[1]).toMatchObject({id: 2, firstName: "Tifany", lastName: "Doe", age: 31});
  });
});
