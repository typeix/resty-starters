import { Body, Controller, GET, PathParam, POST, RouterError } from "@typeix/resty";
import { TracedRequest } from "@typeix/resty-observe";
import { ApiOperation, ApiResponse, ApiTags } from "@typeix/resty-swagger";
import { Order, OrderInput } from "@app/modules/orders/order";
import { OrdersService } from "@app/modules/orders/orders.service";

/**
 * The order routes.
 *
 * The router wraps every handler in a server span because the application published a provider
 * with `@ObserveConfiguration`, so a plain route is already traced. The handler's own span is
 * declared **on the route** with `@TracedRequest` from `@typeix/resty-observe` — a request
 * interceptor annotation, the same hook the framework uses for body buffering. The service adds
 * nested `@TracedMethod` spans around its own work.
 */
@ApiTags("orders")
@Controller({ path: "/" })
export class OrdersController {

  constructor(private readonly orders: OrdersService) {
  }

  @GET("orders/<id:([A-Za-z0-9-]+)>")
  @TracedRequest("orders.find", {
    /** the id is a path parameter, available before the handler runs */
    attributes: request => ({ "order.id": request.route.params.id }),
    /** `order.found` answers the question the span exists to answer */
    resultAttributes: () => ({ "order.found": true }),
    errorAttributes: () => ({ "order.found": false })
  })
  @ApiOperation({
    summary: "One order, traced by the router and by an internal lookup span",
    description: "Returns the order or 404. Either way the request produces a server span " +
      "`HTTP GET /orders/<id>` and an internal span `orders.find`; a missing id makes both of them " +
      "error spans with the thrown exception recorded."
  })
  @ApiResponse({ status: 200, description: "the order", type: Order })
  @ApiResponse({ status: 404, description: "no such order; both spans record the failure" })
  async find(@PathParam("id") id: string): Promise<Order> {
    return this.orders.find(id);
  }

  @POST("orders")
  @TracedRequest("orders.place", {
    /**
     * The body is not parsed yet when an interceptor starts the span, so the sku and quantity are
     * recorded from the result; a failure is classified from the thrown error instead.
     */
    resultAttributes: (order: Order) => ({
      "order.id": order.id,
      "order.sku": order.sku,
      "order.quantity": order.quantity,
      "order.total": order.total
    }),
    errorAttributes: error => ({
      "order.rejected": error instanceof RouterError ? "unknown-sku" : "payment-refused"
    })
  })
  @ApiOperation({
    summary: "Place an order, with an annotated internal span around the handler",
    description: "Creates and pays for an order inside the `orders.place` span declared by " +
      "`@TracedRequest`, with a nested `payments.authorize` client span from `@TracedMethod`. An " +
      "unknown sku throws a 404 and is marked `order.rejected: unknown-sku`; a charge above the " +
      "gateway's 50000 cent ceiling throws an `Error` and is marked `order.rejected: " +
      "payment-refused`. Both abort the request and are recorded on the annotated spans and the " +
      "server span — the trace carries the real exception, but without an `@OnError` route the " +
      "router's error pass reports the unknown sku as 404 and the refused payment as 500."
  })
  @ApiResponse({ status: 200, description: "the authorized order", type: Order })
  @ApiResponse({ status: 404, description: "unknown sku; the spans record which one" })
  @ApiResponse({ status: 500, description: "payment gateway refused the charge; the spans record which one" })
  async place(@Body({ type: OrderInput }) input: OrderInput): Promise<Order> {
    return this.orders.place(input);
  }
}
