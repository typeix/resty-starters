/**
 * A harness that boots the real application.
 *
 * The point of booting the real thing rather than a mock is that the claims this starter makes are
 * about the **wiring**: that the security chain covers the AI routes, that the guard chain runs before
 * the model call, that a toolset is discovered, and that the caller reaches the tool. A hand-built
 * injector would prove only that the mocks agree with themselves.
 *
 * The listener is on **port 0**, so the OS chooses and suites cannot collide on a fixed port.
 *
 * `@AIConfiguration` is merged over at boot with the fake provider, which is what keeps every spec
 * offline. The declared cloud and local families are still in the list, so the boot diagnostics — the
 * capability warnings, the alias resolution — run exactly as they would in a real deployment; only the
 * `fake` namespace answers.
 */

import {createServer, Server} from "http";
import {AddressInfo} from "net";
import {pipeServer} from "@typeix/resty";
import {pipeAI} from "@typeix/resty-ai";
import {Application} from "@app/application";
import {fakeProvider} from "@app/test/fake-provider";

/**
 * Everything a test needs to talk to a running application.
 */
export interface TestServer {
  /** base url of the endpoint, e.g. `http://127.0.0.1:39481` */
  url: string;
  /** the bound port */
  port: number;
  /** `POST` a JSON body, with optional basic auth */
  post(path: string, body?: any, auth?: string): Promise<Response>;
  /** `GET` a path, with optional basic auth */
  get(path: string, auth?: string): Promise<Response>;
  /** stop the listener */
  close(): Promise<void>;
}

/**
 * Boot the application and hand back a client.
 *
 * @param overrides extra `@AIConfiguration` keys merged over the declared ones
 */
export async function startTestServer(overrides: Record<string, any> = {}): Promise<TestServer> {
  const http: Server = createServer();
  /**
   * **One application per process.** `pipeServer` stores the module injector on the root module class,
   * and a second call re-resolves the shared providers into an injector that already owns them —
   * `DefaultAuthenticator is already defined in injector`. `pipeAI` guards against a second call with a
   * warning; `pipeServer` does not.
   *
   * So a spec that needs different configuration boots its **own** process through jest's module
   * registry rather than calling this twice. `startTestServer` is safe to call once per file.
   */
  await pipeServer(http, Application);
  await pipeAI(http, Application, {
    providers: [{name: "fake", type: "factory", factory: fakeProvider}],
    aliases: {...(overrides.aliases ?? {}), fast: "fake>m1", smart: "fake>m1"},
    ...overrides
  });
  await new Promise<void>(resolve => http.listen(0, "127.0.0.1", () => resolve()));
  const {port} = http.address() as AddressInfo;

  const auth = (value?: string): Record<string, string> =>
    value === undefined ? {} : {authorization: `Basic ${Buffer.from(value).toString("base64")}`};

  return {
    url: `http://127.0.0.1:${port}`,
    port,
    post: async (path: string, body: any = {}, credential?: string): Promise<Response> =>
      await fetch(`http://127.0.0.1:${port}${path}`, {
        method: "POST",
        headers: {"content-type": "application/json", ...auth(credential)},
        body: JSON.stringify(body)
      }),
    get: async (path: string, credential?: string): Promise<Response> =>
      await fetch(`http://127.0.0.1:${port}${path}`, {headers: auth(credential)}),
    close: async (): Promise<void> => {
      http.close();
      await new Promise<void>(resolve => http.once("close", () => resolve()));
    }
  };
}

/**
 * The seeded accounts, as `name:password` for basic auth.
 *
 * The password is the account name, which `UsersStore` derives at boot — see that class for why the
 * hashes are lazy.
 */
export const ACCOUNTS = {
  ada: "ada:ada",
  bob: "bob:bob",
  admin: "admin:admin"
};

/**
 * The text deltas of a UI message stream.
 *
 * @param body the raw response body
 */
export function deltasOf(body: string): string {
  let text = "";
  for (const line of body.split("\n")) {
    if (!line.startsWith("data: ") || line === "data: [DONE]") {
      continue;
    }
    try {
      const part = JSON.parse(line.slice(6));
      if (part.type === "text-delta" && typeof part.delta === "string") {
        text += part.delta;
      }
    } catch {
      /** a partial line is not an assertion */
    }
  }
  return text;
}

/**
 * Every UI message part of a stream, parsed.
 *
 * @param body the raw response body
 */
export function partsOf(body: string): Array<any> {
  const parts: Array<any> = [];
  for (const line of body.split("\n")) {
    if (!line.startsWith("data: ") || line === "data: [DONE]") {
      continue;
    }
    try {
      parts.push(JSON.parse(line.slice(6)));
    } catch {
      /** a partial line is not an assertion */
    }
  }
  return parts;
}
