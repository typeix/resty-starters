import {AppControllerSocket} from "@app/app.controller-socket";

/**
 * A websocket controller is instantiated **per connection** in a child injector,
 * so `socket`, `request` and `logger` are that one client's collaborators. They
 * are stubbed here because the behaviour worth asserting is what the handler
 * writes to the socket and logs — not the transport that delivers it.
 */
function socketWith(options: {headers?: Record<string, string>} = {}) {
  const logger = {debug: jest.fn(), info: jest.fn()};
  const sent: Array<string> = [];
  const socket = {send: (payload: string) => sent.push(payload)};
  const request = {headers: options.headers ?? {}};
  const controller = new AppControllerSocket();
  Object.assign(controller, {logger, socket, request});
  return {controller, logger, sent};
}

describe("AppControllerSocket", () => {

  describe("onMessage", () => {
    it("echoes the frame back as RECEIVED: <payload>", () => {
      const {controller, sent} = socketWith();
      controller.onMessage(Buffer.from("hello"), false);
      expect(JSON.parse(sent[0])).toEqual({message: "RECEIVED: hello"});
    });

    it("answers every frame, so a client is never left waiting", () => {
      const {controller, sent} = socketWith();
      controller.onMessage(Buffer.from("a"), false);
      controller.onMessage(Buffer.from("b"), false);
      expect(sent).toHaveLength(2);
      expect(JSON.parse(sent[1])).toEqual({message: "RECEIVED: b"});
    });

    it("logs the binary flag, so a binary frame is not reported as text", () => {
      const {controller, logger} = socketWith();
      const buffer = Buffer.from([1, 2, 3]);
      controller.onMessage(buffer, true);
      expect(logger.debug).toHaveBeenCalledWith(
        {message: buffer.toString(), isBinary: true},
        "MESSAGE SENT"
      );
    });

    it("reports isBinary as false for a text frame", () => {
      const {controller, logger} = socketWith();
      controller.onMessage(Buffer.from("text"), false);
      expect(logger.debug.mock.calls[0][0].isBinary).toBe(false);
    });
  });

  describe("afterConstruct", () => {
    it("logs the handshake headers once the connection instance is resolved", () => {
      const {controller, logger} = socketWith({headers: {"x-test": "1"}});
      controller.afterConstruct();
      expect(logger.info).toHaveBeenCalledWith({headers: {"x-test": "1"}});
    });

    it("runs the lifecycle hook without touching the socket", () => {
      const {controller, sent} = socketWith();
      controller.afterConstruct();
      expect(sent).toHaveLength(0);
    });
  });
});
