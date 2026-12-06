/**
 * Runtime configuration.
 *
 * Everything has a working default for local development, so `npm start`
 * against the compose stack needs no environment at all. Deployments override
 * the secrets instead of relying on the fallbacks.
 */
export const DB = {
  host: process.env.DB_HOST ?? "localhost",
  port: Number(process.env.DB_PORT ?? 5432),
  username: process.env.DB_USER ?? "postgres",
  password: process.env.DB_PASSWORD ?? "admin",
  database: process.env.DB_NAME ?? "typeix"
};

export const JWT_SECRET = process.env.JWT_SECRET ?? "chat-system-demo-secret";
export const JWT_ISSUER = "https://chat.example.com";
export const JWT_AUDIENCE = "chat-system";
export const TOKEN_TTL = 3600;

/** websocket path the STOMP controller is mounted on */
export const STOMP_PATH = process.env.STOMP_PATH ?? "/stomp";

/**
 * STOMP relay.
 *
 * With a relay the broker owns topics and queues, so a message survives a
 * restart of this process and reaches every instance. Set
 * `STOMP_RELAY_URL=off` to fall back to the in-process `StompHub`, which is
 * what the test suite uses so it needs no container.
 */
export const STOMP_RELAY_URL = process.env.STOMP_RELAY_URL ?? "stomp://localhost:61613";
export const STOMP_RELAY_LOGIN = process.env.STOMP_RELAY_LOGIN ?? "artemis";
export const STOMP_RELAY_PASSCODE = process.env.STOMP_RELAY_PASSCODE ?? "artemis";

export function relayEnabled(): boolean {
  return STOMP_RELAY_URL !== "off" && STOMP_RELAY_URL !== "";
}
