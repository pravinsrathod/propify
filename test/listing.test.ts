import { describe, expect, it } from "vitest";
import { buildListing, handleFor } from "../src/listing/buildListing.js";
import { PassthroughCopywriter, cleanTitle, parseCopy } from "../src/listing/copywriter.js";
import { importProduct } from "../src/importProduct.js";
import { ShopifyClient } from "../src/shopify/client.js";
import { FakeSupplier, mockFetch, sampleProduct } from "./fixtures.js";

const rules = { markup: 2.5, gstRate: 0.18, minMargin: 0.3 };

describe("buildListing", () => {
  it("drafts only in-stock variants with GST-inclusive prices", async () => {
    const copy = await new PassthroughCopywriter().write(sampleProduct);
    const { input, rejected } = buildListing(sampleProduct, copy, rules);
    expect(rejected).toBeNull();
    expect(input.status).toBe("DRAFT");
    expect(input.handle).toBe("demo-p100");
    expect(input.variants.map((v) => v.sku)).toEqual(["BL-PINK", "BL-WHITE"]);
    expect(input.productOptions).toEqual([{ name: "Color", position: 1, values: [{ name: "Pink" }, { name: "White" }] }]);
    expect(input.variants[0]!.price).toBe(1299);
    expect(input.files.map((f) => f.originalSource)).toContain("https://cdn.example.com/blender-pink.jpg");
    expect(input.tags).toContain("propify:auto");
  });

  it("rejects products with nothing in stock", async () => {
    const p = { ...sampleProduct, variants: sampleProduct.variants.map((v) => ({ ...v, stock: 0 })) };
    const copy = await new PassthroughCopywriter().write(p);
    expect(buildListing(p, copy, rules).rejected).toBe("no variant in stock");
  });

  it("uses Shopify's default option for single-variant products", async () => {
    const p = { ...sampleProduct, variants: [{ ...sampleProduct.variants[0]!, options: {} }] };
    const { input } = buildListing(p, await new PassthroughCopywriter().write(p), rules);
    expect(input.variants[0]!.optionValues).toEqual([{ optionName: "Title", name: "Default Title" }]);
  });

  it("builds stable handles", () => {
    expect(handleFor({ ...sampleProduct, supplier: "Deo Dap", supplierProductId: "AB/12" })).toBe("deo-dap-ab-12");
  });
});

describe("copy helpers", () => {
  it("cleans spammy supplier titles", () => {
    expect(cleanTitle(sampleProduct.title)).toBe("Portable Mini Blender USB Rechargeable");
  });
  it("parses model JSON even with surrounding text", () => {
    const c = parseCopy('Here you go: {"title":"Mini Blender","descriptionHtml":"<p>x</p>","tags":["Kitchen"]}');
    expect(c.title).toBe("Mini Blender");
    expect(c.tags).toEqual(["kitchen"]);
  });
});

describe("importProduct", () => {
  it("drafts a product end to end", async () => {
    const { impl, calls } = mockFetch([
      { body: { access_token: "t", expires_in: 86399 } },
      { body: { data: { productSet: { product: { id: "gid://shopify/Product/1", handle: "demo-p100", status: "DRAFT" }, userErrors: [] } } } },
    ]);
    const shopify = new ShopifyClient({ shop: "s", clientId: "i", clientSecret: "x", apiVersion: "2026-10", fetchImpl: impl });
    const res = await importProduct(
      { supplier: new FakeSupplier([sampleProduct]), copywriter: new PassthroughCopywriter(), shopify, rules, currency: "INR" },
      "P100",
    );
    expect(res).toEqual({ status: "drafted", productId: "gid://shopify/Product/1", handle: "demo-p100" });
    expect(calls).toHaveLength(2);
  });

  it("skips unknown products without calling Shopify", async () => {
    const { impl, calls } = mockFetch([]);
    const shopify = new ShopifyClient({ shop: "s", clientId: "i", clientSecret: "x", apiVersion: "2026-10", fetchImpl: impl });
    const res = await importProduct(
      { supplier: new FakeSupplier([]), copywriter: new PassthroughCopywriter(), shopify, rules, currency: "INR" },
      "nope",
    );
    expect(res).toEqual({ status: "skipped", reason: "not found at supplier" });
    expect(calls).toHaveLength(0);
  });
});
