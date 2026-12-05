import type { ShopifyClient } from "./client.js";
import { ShopifyError } from "./client.js";

const TAGS_ADD = /* GraphQL */ `
  mutation tagsAdd($id: ID!, $tags: [String!]!) {
    tagsAdd(id: $id, tags: $tags) { userErrors { field message } }
  }
`;

/** Add tags to an order (numeric REST id or GID). Tags drive the review views in Shopify admin. */
export async function addOrderTags(client: ShopifyClient, orderId: number | string, tags: string[]): Promise<void> {
  const id = typeof orderId === "number" || /^\d+$/.test(orderId) ? `gid://shopify/Order/${orderId}` : orderId;
  const data = await client.graphql<{ tagsAdd: { userErrors: Array<{ message: string }> } }>(TAGS_ADD, { id, tags });
  if (data.tagsAdd.userErrors.length) {
    throw new ShopifyError(`tagsAdd failed: ${data.tagsAdd.userErrors.map((e) => e.message).join("; ")}`);
  }
}
