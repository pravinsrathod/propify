import { describe, expect, it } from "vitest";
import { ShopifyClient } from "../src/shopify/client.js";
import { upsertProduct } from "../src/shopify/products.js";
import { mockFetch } from "./fixtures.js";

const opts = { shop: "propify-test", clientId: "id", clientSecret: "secret", apiVersion: "2026-10", maxRetries: 2 };

describe("ShopifyClient", () => {
  it("gets a token via client credentials and caches it", async () => {
    const { impl, calls } = mockFetch([
      { body: { access_token: "tok1", expires_in: 86399 } },
      { body: { data: { shop: { name: "A" } } } },
      { body: { data: { shop: { name: "A" } } } },
    ]);
    const c = new ShopifyClient({ ...opts, fetchImpl: impl });
    await c.graphql("{ shop { name } }");
    await c.graphql("{ shop { name } }");
    expect(calls).toHaveLength(3);
    expect(calls[0]!.url).toBe("https://propify-test.myshopify.com/admin/oauth/access_token");
    expect(String(calls[0]!.init.body)).toContain("grant_type=client_credentials");
    expect(calls[1]!.url).toBe("https://propify-test.myshopify.com/admin/api/2026-10/graphql.json");
    expect((calls[2]!.init.headers as Record<string, string>)["X-Shopify-Access-Token"]).toBe("tok1");
  });

  it("refreshes the token when it is about to expire", async () => {
    let now = 0;
    const { impl, calls } = mockFetch([
      { body: { access_token: "tok1", expires_in: 100 } },
      { body: { data: {} } },
      { body: { access_token: "tok2", expires_in: 100 } },
      { body: { data: {} } },
    ]);
    const c = new ShopifyClient({ ...opts, fetchImpl: impl, now: () => now });
    await c.graphql("{a}");
    now = 50_000; // within the 60s refresh window
    await c.graphql("{a}");
    expect((calls[3]!.init.headers as Record<string, string>)["X-Shopify-Access-Token"]).toBe("tok2");
  });

  it("retries on throttling", async () => {
    const { impl, calls } = mockFetch([
      { body: { access_token: "t", expires_in: 86399 } },
      { body: { errors: [{ message: "Throttled", extensions: { code: "THROTTLED" } }] } },
      { body: { data: { ok: true } } },
    ]);
    const c = new ShopifyClient({ ...opts, fetchImpl: impl });
    await expect(c.graphql<{ ok: boolean }>("{a}")).resolves.toEqual({ ok: true });
    expect(calls).toHaveLength(3);
  });
});

describe("upsertProduct", () => {
  it("uses the handle as identifier and surfaces userErrors", async () => {
    const { impl, calls } = mockFetch([
      { body: { access_token: "t", expires_in: 86399 } },
      { body: { data: { productSet: { product: null, userErrors: [{ field: ["input", "title"], message: "can't be blank", code: null }] } } } },
    ]);
    const c = new ShopifyClient({ ...opts, fetchImpl: impl });
    await expect(
      upsertProduct(c, { title: "", handle: "demo-p1", descriptionHtml: "", status: "DRAFT", tags: [], productOptions: [], files: [], variants: [] }),
    ).rejects.toThrow(/input.title can't be blank/);
    const sent = JSON.parse(String(calls[1]!.init.body));
    expect(sent.variables.identifier).toEqual({ handle: "demo-p1" });
    expect(sent.variables.synchronous).toBe(true);
  });
});
