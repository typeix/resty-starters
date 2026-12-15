import { Injectable, RouterError } from "@typeix/resty";
import { TracedMethod } from "@typeix/resty-observe";
import { Order, OrderInput } from "@app/modules/orders/order";

/**
 * A tiny order store with a simulated payment gateway.
 *
 * The spans inside this service use `@TracedMethod` from `@typeix/resty-observe`. That is a DI
 * method interceptor (the same mechanism `@Cached` uses), not a resty request interceptor: it
 * wraps any injector-built class method, including a service method and even a method called from
 * another handler, and its span nests under whichever request or job span is active. A method
 * interceptor also survives the security guard chain — a global request interceptor that returns a
 * result short-circuits controller-level request interceptors (`@TracedRequest`), but not these.
 *
 * Two failure kinds are deliberately different so the annotations can classify them: an unknown sku
 * throws a `RouterError` 404 (a caller mistake), while a charge above the gateway ceiling throws a
 * plain `Error` (an upstream refusal).
 */
@Injectable()
export class OrdersService {

  /**
   * The per-unit prices in cents. An unknown sku is absent from the table and throws a 404.
   */
  private static readonly PRICES: Record<string, number> = {
    keyboard: 8900,
    monitor: 24900,
    dock: 12900
  };

  /**
   * The largest charge the simulated gateway authorizes. `monitor` × 2 is 49800 and passes;
   * `dock` × 5 is 64500 and is refused, which is the reproducible error case.
   */
  private static readonly GATEWAY_LIMIT = 50000;

  /** the seeded orders, plus whatever `place` adds */
  private readonly orders: Map<string, Order> = this.seed();

  /** the next id `place` assigns; seeded orders are ORD-1 and ORD-2 */
  private nextId = 3;

  /**
   * Find an order, or throw a 404.
   *
   * `@TracedMethod` opens a nested `orders.lookup` span. The annotated method receives the
   * `Method` descriptor in its attribute callbacks, so the id comes from `method.methodArgs[0]`
   * rather than from a request object — this span works no matter who calls the service.
   */
  @TracedMethod("orders.lookup", {
    attributes: method => ({ "order.id": method.methodArgs[0] }),
    resultAttributes: () => ({ "order.found": true }),
    errorAttributes: () => ({ "order.found": false })
  })
  async find(id: string): Promise<Order> {
    const order = this.orders.get(id);
    if (order === undefined) {
      throw new RouterError(`Order ${id} does not exist`, 404);
    }
    return {...order};
  }

  /**
   * The simulated payment gateway.
   *
   * The `payments.authorize` span is a `client` child span of the active request. A refused charge
   * throws a plain `Error`, so the span records an error status and the exception.
   *
   * @param amount charge in cents
   * @param orderId the order id the authorization is for
   */
  @TracedMethod("payments.authorize", {
    kind: "client",
    attributes: method => ({
      "payment.provider": "acme-pay",
      "payment.amount": method.methodArgs[0],
      "payment.currency": "EUR"
    }),
    resultAttributes: authorization => ({ "payment.authorization": authorization })
  })
  private async authorize(amount: number, orderId: string): Promise<string> {
    if (amount > OrdersService.GATEWAY_LIMIT) {
      throw new Error(
        `payment gateway rejected the charge of ${amount} cents (limit ${OrdersService.GATEWAY_LIMIT})`
      );
    }
    return `AUTH-${orderId}`;
  }

  /**
   * Place an order and authorize its payment.
   *
   * The order is stored only after the charge was authorized, so a refused payment leaves no order
   * behind — the candidate id is only committed to `nextId` once the authorization succeeded.
   */
  async place(input: OrderInput): Promise<Order> {
    const quantity = input.quantity ?? 1;
    const price = OrdersService.PRICES[input.sku];
    if (price === undefined) {
      throw new RouterError(`Unknown sku ${input.sku}`, 404);
    }
    const total = price * quantity;
    const id = `ORD-${this.nextId}`;
    await this.authorize(total, id);
    this.nextId++;
    const order = Object.assign(new Order(), {
      id,
      sku: input.sku,
      quantity,
      total,
      status: "paid"
    });
    this.orders.set(id, order);
    return {...order};
  }

  /**
   * Build the seeded orders.
   *
   * A method rather than a field initialiser because `Object.assign` on an `Order` needs the class
   * to exist, and the class declaration is evaluated after the field initialisers around it.
   */
  private seed(): Map<string, Order> {
    const rows = new Map<string, Order>();
    for (const row of [
      { id: "ORD-1", sku: "keyboard", quantity: 1, total: 8900, status: "open" as const },
      { id: "ORD-2", sku: "monitor", quantity: 2, total: 49800, status: "open" as const }
    ]) {
      rows.set(row.id, Object.assign(new Order(), row));
    }
    return rows;
  }
}
