import type { Supplier } from "./suppliers/types.js";
import type { Copywriter } from "./listing/copywriter.js";
import type { ShopifyClient } from "./shopify/client.js";
import type { PricingRules } from "./pricing.js";
import { buildListing } from "./listing/buildListing.js";
import { upsertProduct } from "./shopify/products.js";

export type ImportResult =
  | { status: "drafted"; productId: string; handle: string }
  | { status: "skipped"; reason: string };

/** Fetch one supplier product, price it, write copy and save it to Shopify as a draft for review. */
export async function importProduct(
  deps: { supplier: Supplier; copywriter: Copywriter; shopify: ShopifyClient; rules: PricingRules; currency: string },
  supplierProductId: string,
): Promise<ImportResult> {
  const product = await deps.supplier.getProduct(supplierProductId);
  if (!product) return { status: "skipped", reason: "not found at supplier" };

  const firstInStock = product.variants.find((v) => v.stock > 0);
  if (!firstInStock) return { status: "skipped", reason: "no variant in stock" };

  const roughPrice = buildListing(product, { title: product.title, descriptionHtml: "", seoTitle: "", seoDescription: "", tags: [] }, deps.rules);
  if (roughPrice.rejected) return { status: "skipped", reason: roughPrice.rejected };

  const copy = await deps.copywriter.write(product, { price: roughPrice.pricing[0]!.price, currency: deps.currency });
  const listing = buildListing(product, copy, deps.rules);
  if (listing.rejected) return { status: "skipped", reason: listing.rejected };

  const saved = await upsertProduct(deps.shopify, listing.input);
  return { status: "drafted", productId: saved.id, handle: saved.handle };
}
