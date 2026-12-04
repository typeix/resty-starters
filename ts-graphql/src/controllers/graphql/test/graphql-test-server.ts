import {createServer, Server} from "http";
import {AddressInfo} from "net";
import {pipeServer} from "@typeix/resty";
import {pipeGraphQL} from "@typeix/resty-graphql";
import {AppModule} from "~/app.module";

/**
 * Start the application over a real socket, graphql has to be piped after
 * `pipeServer` and the fake server api does not expose its `Server` instance
 */
export async function startTestServer(): Promise<{server: Server; port: number}> {
  const server = createServer();
  await pipeServer(server, AppModule);
  await pipeGraphQL(server, AppModule, {path: "/graphql"});
  await new Promise<void>(resolve => server.listen(0, resolve));
  return {server, port: (server.address() as AddressInfo).port};
}

export async function postGraphQL(port: number, query: string): Promise<any> {
  const response = await fetch(`http://127.0.0.1:${port}/graphql`, {
    method: "POST",
    headers: {"content-type": "application/json"},
    body: JSON.stringify({query})
  });
  return response.json();
}

export function stopTestServer(server: Server): Promise<void> {
  return new Promise<void>(resolve => server.close(() => resolve()));
}
