import { ApiProperty } from "@typeix/resty-swagger";

/**
 * The order lifecycle, as a real enum object.
 *
 * `@ApiProperty({enum})` reads a TypeScript enum object (`Object.keys` of the non-numeric keys);
 * passing a plain array produces an empty `enum: []` in the document.
 */
export enum OrderStatus {
  OPEN = "open",
  PAID = "paid"
}

/**
 * One order, as the API returns it.
 *
 * A class rather than an interface because `@ApiProperty` has to survive to runtime for the OpenAPI
 * document, and because `@Body({type})` assigns into a constructed instance.
 */
export class Order {
  @ApiProperty({ description: "the order id, assigned when the order is placed" })
  id: string;

  @ApiProperty({ description: "the ordered sku" })
  sku: string;

  @ApiProperty({ description: "how many units" })
  quantity: number;

  @ApiProperty({ description: "order total in cents" })
  total: number;

  @ApiProperty({ description: "open until the payment was authorized", enum: OrderStatus })
  status: "open" | "paid";
}

/**
 * The body of `POST /orders`.
 *
 * Only the sku is required; `quantity` defaults to one, which is what makes the document mark it
 * optional while the response schema marks every field present.
 */
export class OrderInput {
  @ApiProperty({ description: "the sku to order: keyboard, monitor or dock" })
  sku: string;

  @ApiProperty({ description: "how many units, defaults to 1", required: false })
  quantity?: number;
}
