import {AppControllerSocketIO} from "@app/app.controller-socket-io";

/**
 * A socket.io controller is instantiated **per connection** in a child injector,
 * so `socket`, `request` and `logger` are that one client's collaborators. They
 * are stubbed here because the behaviour worth asserting is what the handler
 * emits and logs — not the Engine.IO transport that delivers it.
 */
function socketWith(options: {headers?: Record<string, string>} = {}) {
  const logger = {debug: jest.fn(), info: jest.fn()};
  const emitted: Array<{event: string, payload: string}> = [];
  const socket = {emit: (event: string, payload: string) => emitted.push({event, payload})};
  const request = {headers: options.headers ?? {}};
  const controller = new AppControllerSocketIO();
  Object.assign(controller, {logger, socket, request});
  return {controller, logger, emitted};
}

describe("AppControllerSocketIO", () => {

  describe("onMessage", () => {
    it("answers on the same event name it is subscribed to", () => {
      const {controller, emitted} = socketWith();
      controller.onMessage(Buffer.from("hello"));
      expect(emitted[0].event).toEqual("message");
      expect(JSON.parse(emitted[0].payload)).toEqual({message: "RECEIVED: hello"});
    });

    it("answers every frame, so a client is never left waiting", () => {
      const {controller, emitted} = socketWith();
      controller.onMessage(Buffer.from("a"));
      controller.onMessage(Buffer.from("b"));
      expect(emitted).toHaveLength(2);
      expect(JSON.parse(emitted[1].payload)).toEqual({message: "RECEIVED: b"});
    });

    it("logs the decoded payload, so the frame is traceable", () => {
      const {controller, logger} = socketWith();
      controller.onMessage(Buffer.from("hello"));
      expect(logger.debug).toHaveBeenCalledWith({message: "hello"}, "MESSAGE SENT");
    });
  });

  describe("afterConstruct", () => {
    it("logs the handshake headers once the connection instance is resolved", () => {
      const {controller, logger} = socketWith({headers: {"x-test": "1"}});
      controller.afterConstruct();
      expect(logger.info).toHaveBeenCalledWith({headers: {"x-test": "1"}});
    });

    it("runs the lifecycle hook without emitting anything", () => {
      const {controller, emitted} = socketWith();
      controller.afterConstruct();
      expect(emitted).toHaveLength(0);
    });
  });
});
