import type { SupplierProduct } from "../suppliers/types.js";
import type { ProductSetInput } from "../shopify/products.js";
import type { ListingCopy } from "./copywriter.js";
import { priceProduct, type PricingRules, type PriceResult } from "../pricing.js";

export interface BuiltListing {
  input: ProductSetInput;
  pricing: PriceResult[];
  rejected: string | null; // reason the product shouldn't be listed, if any
}

export function handleFor(p: SupplierProduct): string {
  return `${p.supplier}-${p.supplierProductId}`.toLowerCase().replace(/[^a-z0-9-]+/g, "-");
}

/** Turn a supplier product + generated copy into a Shopify productSet input. Always created as DRAFT. */
export function buildListing(product: SupplierProduct, copy: ListingCopy, rules: PricingRules): BuiltListing {
  const inStock = product.variants.filter((v) => v.stock > 0);
  if (inStock.length === 0) {
    return { input: emptyInput(copy), pricing: [], rejected: "no variant in stock" };
  }

  const pricing = inStock.map((v) => priceProduct(v.cost, v.shippingCost, rules));
  const lowMargin = pricing.filter((p) => !p.ok).length;
  const rejected = lowMargin === pricing.length ? `margin below ${rules.minMargin * 100}% on every variant` : null;

  const optionNames = [...new Set(inStock.flatMap((v) => Object.keys(v.options)))];
  const productOptions = optionNames.length
    ? optionNames.map((name, i) => ({
        name,
        position: i + 1,
        values: [...new Set(inStock.map((v) => v.options[name] ?? "Default"))].map((n) => ({ name: n })),
      }))
    : [{ name: "Title", position: 1, values: [{ name: "Default Title" }] }];

  const variants = inStock.map((v, i) => {
    const p = pricing[i]!;
    return {
      optionValues: optionNames.length
        ? optionNames.map((name) => ({ optionName: name, name: v.options[name] ?? "Default" }))
        : [{ optionName: "Title", name: "Default Title" }],
      price: p.price,
      compareAtPrice: p.compareAtPrice,
      sku: v.sku,
      inventoryPolicy: "DENY" as const,
    };
  });

  const images = [...new Set([...product.images, ...inStock.map((v) => v.imageUrl).filter((u): u is string => !!u)])];

  return {
    pricing,
    rejected,
    input: {
      title: copy.title,
      handle: handleFor(product),
      descriptionHtml: copy.descriptionHtml,
      vendor: "Propify",
      productType: product.category ?? "",
      status: "DRAFT",
      tags: [...copy.tags, `supplier:${product.supplier}`, "propify:auto"],
      productOptions,
      files: images.slice(0, 10).map((src) => ({ originalSource: src, alt: copy.title, contentType: "IMAGE" as const })),
      variants,
      seo: { title: copy.seoTitle, description: copy.seoDescription },
      metafields: [
        { namespace: "propify", key: "supplier", type: "single_line_text_field", value: product.supplier },
        { namespace: "propify", key: "supplier_product_id", type: "single_line_text_field", value: product.supplierProductId },
        ...(product.deliveryDays
          ? [{ namespace: "propify", key: "delivery_days", type: "single_line_text_field", value: `${product.deliveryDays.min}-${product.deliveryDays.max}` }]
          : []),
      ],
    },
  };
}

function emptyInput(copy: ListingCopy): ProductSetInput {
  return { title: copy.title, descriptionHtml: "", status: "DRAFT", tags: [], productOptions: [], files: [], variants: [] };
}
