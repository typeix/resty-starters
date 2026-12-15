import {GraphQLModule} from "@typeix/resty-graphql";
import {AppModule} from "@app/app.module";

describe("GraphQL schema", () => {

  const schema = GraphQLModule.printSchema(AppModule);

  it("should expose the users query", () => {
    expect(schema).toContain("users: [User!]!");
  });

  it("should map the entity fields", () => {
    expect(schema).toContain("type User {");
    expect(schema).toContain("id: Float!");
    expect(schema).toContain("firstName: String!");
    expect(schema).toContain("lastName: String!");
    expect(schema).toContain("age: Float!");
  });
});
