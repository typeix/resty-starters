/**
 * Loaded before any module, so `config.ts` sees the in-process router.
 *
 * The e2e suite must not depend on the ActiveMQ container: `resty-stomp`'s own
 * suite tests the relay against a fake broker for the same reason. The relay
 * path is covered by the manual run documented in the README.
 */
process.env.STOMP_RELAY_URL = "off";
process.env.LOG_LEVEL = "error";
