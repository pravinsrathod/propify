import type { ShopifyClient } from "./client.js";
import { ShopifyError } from "./client.js";

export interface ProductSetInput {
  title: string;
  handle?: string;
  descriptionHtml: string;
  vendor?: string;
  productType?: string;
  status: "DRAFT" | "ACTIVE" | "ARCHIVED";
  tags: string[];
  productOptions: Array<{ name: string; position: number; values: Array<{ name: string }> }>;
  files: Array<{ originalSource: string; alt?: string; contentType: "IMAGE" }>;
  variants: Array<{
    optionValues: Array<{ optionName: string; name: string }>;
    price: number;
    compareAtPrice?: number;
    sku?: string;
    inventoryPolicy?: "DENY" | "CONTINUE";
  }>;
  seo?: { title?: string; description?: string };
  metafields?: Array<{ namespace: string; key: string; type: string; value: string }>;
}

const PRODUCT_SET = /* GraphQL */ `
  mutation productSet($input: ProductSetInput!, $identifier: ProductSetIdentifiers, $synchronous: Boolean!) {
    productSet(input: $input, identifier: $identifier, synchronous: $synchronous) {
      product { id handle status }
      userErrors { field message code }
    }
  }
`;

interface ProductSetResponse {
  productSet: {
    product: { id: string; handle: string; status: string } | null;
    userErrors: Array<{ field: string[] | null; message: string; code: string | null }>;
  };
}

/**
 * Create or update a product. When `handle` is given, it is used as the identifier so re-imports update
 * the same product instead of duplicating it.
 */
export async function upsertProduct(client: ShopifyClient, input: ProductSetInput) {
  const identifier = input.handle ? { handle: input.handle } : undefined;
  const data = await client.graphql<ProductSetResponse>(PRODUCT_SET, { input, identifier, synchronous: true });
  const { product, userErrors } = data.productSet;
  if (userErrors.length) {
    throw new ShopifyError(
      `productSet failed: ${userErrors.map((e) => `${e.field?.join(".") ?? ""} ${e.message}`.trim()).join("; ")}`,
      userErrors,
    );
  }
  if (!product) throw new ShopifyError("productSet returned no product");
  return product;
}
