/**
 * A test harness that boots the real application.
 *
 * Both transports are started on **port 0**, so the OS chooses and suites cannot collide on a fixed
 * port. The client is a genuine `@grpc/grpc-js` client built from the same `.proto` the server
 * loaded, which is the only way to prove the binder, the status mapping and the decoder agree with
 * each other — a fake would only prove the mocks agree with themselves.
 */

import {credentials, Client, Metadata} from "@grpc/grpc-js";
import {loadPackageDefinition} from "@grpc/grpc-js";
import {loadSync} from "@grpc/proto-loader";
import {createServer, Server} from "http";
import {AddressInfo} from "net";
import {resolve as resolvePath} from "path";
import {pipeServer} from "@typeix/resty";
import {grpcServer, pipeGrpc, PipeGrpcResult, shutdownGrpc} from "@typeix/resty-grpc";
import {AppModule} from "@app/app.module";
import {GreetingService} from "@app/services/greeting.service";

/**
 * Everything a test needs to talk to a running application.
 */
export interface TestServer {
  /** the gRPC client, already bound to the running listener */
  client: GreetingClient;
  /** the bound gRPC port */
  grpcPort: number;
  /** the bound HTTP port */
  httpPort: number;
  /** base url of the REST endpoint, e.g. `http://127.0.0.1:39481` */
  httpUrl: string;
  /** the singleton the controllers resolve, for asserting shared state */
  greeting: GreetingService;
  /** stop both listeners and destroy the injectors */
  close(): Promise<void>;
}

/**
 * A loosely typed gRPC client.
 *
 * The generated stubs a real project would use are the product of `grpc-tools` or `pbjs`, which this
 * starter deliberately does not pull in; `Client` with a hand-written call surface covers what the
 * specs assert.
 */
export interface GreetingClient {
  /**
   * Call `Greet`.
   * @param request the request message
   * @param metadata optional incoming metadata, e.g. `x-tenant`
   */
  greet(request: Record<string, unknown>, metadata?: Record<string, string>): Promise<Record<string, any>>;
  /**
   * Call `Count`.
   * @param request the request message
   */
  count(request: Record<string, unknown>): Promise<Record<string, any>>;
  /**
   * Call `grpc.health.v1.Health/Check`, the probe a Kubernetes readiness check would send.
   * @param service the service to ask about, empty for the whole server
   */
  health(service?: string): Promise<Record<string, any>>;
  /** close the channel */
  close(): void;
}

/**
 * The application's own proto, resolved from the package root.
 *
 * `__dirname` arithmetic would break if this file moved, and `process.cwd()` is only the package
 * root under jest and `typeix start` alike, so neither is safe to hardcode into a path.
 */
const PROTO_ROOT = resolvePath(__dirname, "..", "..", "proto");
const GREETING_PROTO = resolvePath(PROTO_ROOT, "greeting.proto");

/**
 * The health proto shipped inside `@typeix/resty-grpc`, so a client can call the probe a readiness
 * check sends.
 */
const HEALTH_PROTO = require.resolve("@typeix/resty-grpc/package.json")
  .replace(/package\.json$/, "proto/health.proto");

/**
 * Bind an HTTP server to an ephemeral port.
 * @param server the server
 */
function listen(server: Server): Promise<number> {
  return new Promise(resolve => {
    server.listen(0, "127.0.0.1", () => {
      resolve((server.address() as AddressInfo).port);
    });
  });
}

/**
 * Close an HTTP server.
 * @param server the server
 */
function closeHttp(server: Server): Promise<void> {
  return new Promise(resolve => {
    server.close(() => resolve());
  });
}

/**
 * Invoke one unary rpc and await its reply.
 *
 * @param client the grpc-js client
 * @param rpc the rpc name
 * @param request the request message
 * @param metadata optional metadata entries
 */
function unary(client: Client, rpc: string, request: Record<string, unknown>, metadata?: Record<string, string>): Promise<any> {
  return new Promise((resolve, reject) => {
    /**
     * A real `Metadata` instance, not a plain object: grpc-js serialises whatever it is handed, and
     * only a `Metadata` carries the entries over the wire.
     */
    const callMetadata = new Metadata();
    for (const [key, value] of Object.entries(metadata ?? {})) {
      callMetadata.set(key, value);
    }
    (client as any)[rpc](request, callMetadata, (error: any, value: any) => {
      if (error !== null && error !== undefined) {
        reject(error);
        return;
      }
      resolve(value);
    });
  });
}

/**
 * A client for the health service, which is registered from its own proto rather than the
 * application's, so it is not part of the package definition loaded above.
 *
 * @param port the bound gRPC port
 */
function healthClient(port: number): Client {
  const definition = loadSync(HEALTH_PROTO, {
    keepCase: true,
    longs: String,
    enums: String,
    defaults: true,
    oneofs: true
  });
  const pkg: any = loadPackageDefinition(definition);
  const client: Client = new pkg.grpc.health.v1.Health(`127.0.0.1:${port}`, credentials.createInsecure());
  return client;
}

/**
 * The singleton instance the running application resolves.
 *
 * Read back off the root module, where `createModuleInjector` publishes the module injector, rather
 * than rebuilt here — a second instance would prove nothing about sharing.
 */
function resolveGreeting(): GreetingService {
  const moduleInjector: any = Reflect.get(AppModule, "@typeix:moduleInjector");
  const injector = moduleInjector?.getInjector(AppModule);
  return injector?.get(GreetingService) as GreetingService;
}

/**
 * Boot HTTP and gRPC on ephemeral ports against the real module graph.
 *
 * @returns the running server and a client for it
 */
export async function startTestServer(): Promise<TestServer> {
  const http: Server = createServer();
  await pipeServer(http, AppModule);
  const httpPort = await listen(http);

  const grpc = grpcServer();
  const {port}: PipeGrpcResult = await pipeGrpc(grpc, AppModule, {port: 0, host: "127.0.0.1"});

  const definition = loadSync(GREETING_PROTO, {
    keepCase: true,
    longs: String,
    enums: String,
    defaults: true,
    oneofs: true
  });
  const pkg: any = loadPackageDefinition(definition);
  const client: Client = new pkg.greeting.GreetingService(
    `127.0.0.1:${port}`,
    credentials.createInsecure()
  );

  const greeting: GreetingService = resolveGreeting();

  return {
    client: {
      greet(request, metadata) {
        return unary(client, "Greet", request, metadata);
      },
      count(request) {
        return unary(client, "Count", request);
      },
      health(service = "") {
        return unary(healthClient(port), "Check", {service});
      },
      close() {
        client.close();
      }
    },
    grpcPort: port,
    httpPort,
    httpUrl: `http://127.0.0.1:${httpPort}`,
    greeting,
    async close() {
      client.close();
      await shutdownGrpc(grpc, {timeoutMs: 1_000});
      await closeHttp(http);
    }
  };
}
