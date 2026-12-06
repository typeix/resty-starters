/**
 * Raw websocket endpoint.
 *
 * Serves `/ws` and echoes every frame as `RECEIVED: <payload>`.
 *
 * A controller instance is created **per connection** in a child injector, so
 * `socket` is that client's `WebSocket` and `request` is its handshake request.
 * There is no connection registry to maintain: `IAfterConstruct` runs once the
 * connection's instance is resolved, which is the natural place for a
 * lifecycle log entry.
 *
 * `socket.send` is used rather than a return value because a raw websocket has
 * no request/response pairing — the handler answers by writing to the socket.
 * `@Arg() isBinary` separates text from binary frames; a handler that always
 * called `toString()` would silently mangle the binary ones.
 */

import {IAfterConstruct, Inject, Logger} from "@typeix/resty";
import {Arg, Subscribe, WebSocketController, WebSocket} from "@typeix/resty-ws";
import {IncomingMessage} from "http";

@WebSocketController({
  socketOptions: {
    path: "/ws"
  }
})
export class AppControllerSocket implements IAfterConstruct {

  @Inject() logger: Logger;
  @Inject() socket: WebSocket;
  @Inject() request: IncomingMessage;

  @Subscribe("message")
  onMessage(@Arg() buffer: Buffer, @Arg() isBinary: boolean) {
    this.logger.debug({
      message: buffer.toString(),
      isBinary
    }, "MESSAGE SENT");
    this.socket.send(JSON.stringify({
      message: "RECEIVED: " + buffer.toString()
    }));
  }

  afterConstruct(): void {
    this.logger.info({
      headers: this.request.headers
    });
  }
}
