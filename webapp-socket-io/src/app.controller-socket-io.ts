/**
 * Socket.IO endpoint.
 *
 * Listens on the `message` event and answers on the same event name.
 *
 * Structurally the same as the raw websocket starter — one instance per
 * connection, resolved through a child injector — with three differences that
 * come from the protocol: `middlewares` are negotiated before the handler is
 * reached (the natural place for authentication), replies go through
 * `socket.emit(event, payload)` rather than a `send`, and the Engine.IO
 * handshake happens before any Socket.IO event exists at all.
 */

import {IAfterConstruct, Inject, Logger} from "@typeix/resty";
import {IncomingMessage} from "http";
import {SocketIOController, Subscribe, Arg, Socket} from "@typeix/resty-socket-io";


@SocketIOController({
  providers: [],
  middlewares: []
})
export class AppControllerSocketIO implements IAfterConstruct {

  @Inject() logger: Logger;
  @Inject() socket: Socket;
  @Inject() request: IncomingMessage;

  @Subscribe("message")
  onMessage(@Arg() buffer: Buffer) {
    this.logger.debug({
      message: buffer.toString()
    }, "MESSAGE SENT");
    this.socket.emit("message", JSON.stringify({
      message: "RECEIVED: " + buffer.toString()
    }));
  }

  afterConstruct(): void {
    this.logger.info({
      headers: this.request.headers
    });
  }
}
