import { ApiProperty } from "@typeix/resty-swagger";

/**
 * One product, as the API returns it.
 *
 * A class rather than an interface because `@ApiProperty` has to survive to runtime for the document,
 * and because `@Body({type})` assigns into a constructed instance.
 */
export class Product {
  @ApiProperty({ description: "the sku, as the caller addresses it" })
  sku: string;

  @ApiProperty({ description: "the display name" })
  name: string;

  @ApiProperty({ description: "units on hand, which the stock path decrements" })
  stock: number;

  @ApiProperty({ description: "price in cents" })
  price: number;

  @ApiProperty({ description: "how many times the source of truth was read for this sku", required: false })
  reads?: number;
}

/**
 * The body of the create and update paths.
 *
 * `stock` and `price` are optional here and required on `Product`: a caller sends what it is changing,
 * and the store fills the rest. That asymmetry is why the response is documented from `Product`.
 */
export class ProductInput {
  @ApiProperty({ description: "the display name", required: false })
  name?: string;

  @ApiProperty({ description: "units on hand", required: false })
  stock?: number;

  @ApiProperty({ description: "price in cents", required: false })
  price?: number;
}

/**
 * One page of the catalogue.
 *
 * Tagged as a whole, because a page cannot be addressed by its arguments: two callers asking for
 * "page 1 of the in-stock items" and "page 1 sorted by price" get different arguments and the same
 * page, so only a tag can retire both when the catalogue changes.
 */
export class CataloguePage {
  @ApiProperty({ description: "the page number, one based" })
  page: number;

  @ApiProperty({ description: "how many per page" })
  size: number;

  @ApiProperty({ description: "the products on this page" })
  items: Array<Product>;
}
