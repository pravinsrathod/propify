import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHmac } from "node:crypto";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import type { ShopifyOrder } from "../src/orders/handoff.js";
import { istDate, processNewOrder, resolveCodConfirmation, type OrderProcessorDeps } from "../src/orders/processor.js";
import { FileOrderStore } from "../src/orders/store.js";
import { createApp } from "../src/server.js";

const baseOrder: ShopifyOrder = {
  id: 501,
  name: "#1001",
  created_at: "2026-12-05T10:00:00+05:30",
  financial_status: "pending",
  payment_gateway_names: ["Cash on Delivery (COD)"],
  total_price: "1299.00",
  shipping_address: { name: "Asha K", address1: "12 MG Road", city: "Pune", province: "Maharashtra", zip: "411001", phone: "9876543210", country_code: "IN" },
  line_items: [{ sku: "D1-PNK", quantity: 1, title: "Mini Blender", price: "1299.00" }],
};

async function setup(opts: { confirmer?: boolean } = {}) {
  const dir = await mkdtemp(join(tmpdir(), "propify-"));
  const tags: Array<[number, string[]]> = [];
  const confirmRequests: number[] = [];
  const deps: OrderProcessorDeps = {
    store: new FileOrderStore(dir),
    supplier: "deodap",
    knownSkus: async () => new Set(["D1-PNK"]),
    tagOrder: async (id, t) => void tags.push([id, t]),
    codConfirmer: opts.confirmer ? { request: async (o) => void confirmRequests.push(o.id) } : undefined,
    now: () => new Date("2026-12-05T20:00:00Z"), // 01:30 IST on Dec 6
  };
  return { dir, deps, tags, confirmRequests };
}

describe("processNewOrder", () => {
  it("queues a valid order onto the IST-dated supplier sheet once", async () => {
    const { dir, deps, tags } = await setup();
    expect(await processNewOrder(baseOrder, deps)).toBe("queued_for_supplier");
    expect(await processNewOrder(baseOrder, deps)).toBe("duplicate");
    const csv = await readFile(join(dir, "supplier-orders", "deodap", "2026-12-06.csv"), "utf8");
    expect(csv.trim().split("\r\n")).toHaveLength(2);
    expect(tags).toEqual([[501, ["propify:sent-to-supplier"]]]);
  });

  it("appends later orders without repeating the header", async () => {
    const { dir, deps } = await setup();
    await processNewOrder(baseOrder, deps);
    await processNewOrder({ ...baseOrder, id: 502, name: "#1002" }, deps);
    const lines = (await readFile(join(dir, "supplier-orders", "deodap", "2026-12-06.csv"), "utf8")).trim().split("\r\n");
    expect(lines).toHaveLength(3);
    expect(lines.filter((l) => l.startsWith("order,"))).toHaveLength(1);
  });

  it("holds orders with problems for review", async () => {
    const { deps, tags } = await setup();
    const bad = { ...baseOrder, shipping_address: { ...baseOrder.shipping_address!, zip: "12" } };
    expect(await processNewOrder(bad, deps)).toBe("needs_review");
    expect((await deps.store.get(501))?.problems).toContain('invalid PIN code "12"');
    expect(tags[0]![1]).toEqual(["propify:needs-review"]);
  });

  it("waits for COD confirmation, then queues or cancels", async () => {
    const { deps, confirmRequests } = await setup({ confirmer: true });
    expect(await processNewOrder(baseOrder, deps)).toBe("awaiting_cod_confirmation");
    expect(confirmRequests).toEqual([501]);
    expect(await resolveCodConfirmation(501, true, deps)).toBe("queued_for_supplier");
    expect(await resolveCodConfirmation(501, false, deps)).toBe("queued_for_supplier"); // no change once queued

    const second = { ...baseOrder, id: 777 };
    await processNewOrder(second, deps);
    expect(await resolveCodConfirmation(777, false, deps)).toBe("cancelled");
    expect(await resolveCodConfirmation(999, true, deps)).toBe("unknown");
  });

  it("sends prepaid orders straight to the supplier even with a confirmer", async () => {
    const { deps, confirmRequests } = await setup({ confirmer: true });
    const prepaid = { ...baseOrder, financial_status: "paid", payment_gateway_names: ["Razorpay"] };
    expect(await processNewOrder(prepaid, deps)).toBe("queued_for_supplier");
    expect(confirmRequests).toEqual([]);
  });

  it("dates by India time", () => {
    expect(istDate(new Date("2026-12-05T18:29:00Z"))).toBe("2026-12-05");
    expect(istDate(new Date("2026-12-05T18:31:00Z"))).toBe("2026-12-06");
  });
});

describe("HTTP server", () => {
  async function start() {
    const ctx = await setup({ confirmer: true });
    const app = createApp({ ...ctx.deps, clientSecret: "shh", codCallbackToken: "t".repeat(20), log: () => {} });
    await new Promise<void>((r) => app.listen(0, r));
    const url = `http://127.0.0.1:${(app.address() as AddressInfo).port}`;
    return { ...ctx, url, close: () => new Promise((r) => app.close(r)) };
  }

  it("rejects unsigned webhooks and accepts signed ones", async () => {
    const s = await start();
    try {
      const body = JSON.stringify(baseOrder);
      const bad = await fetch(`${s.url}/webhooks/orders/create`, { method: "POST", body, headers: { "x-shopify-hmac-sha256": "nope" } });
      expect(bad.status).toBe(401);
      const sig = createHmac("sha256", "shh").update(body).digest("base64");
      const ok = await fetch(`${s.url}/webhooks/orders/create`, { method: "POST", body, headers: { "x-shopify-hmac-sha256": sig } });
      expect(await ok.json()).toEqual({ outcome: "awaiting_cod_confirmation" });
    } finally {
      await s.close();
    }
  });

  it("guards and validates the COD callback", async () => {
    const s = await start();
    try {
      await processNewOrder(baseOrder, s.deps);
      const auth = { authorization: `Bearer ${"t".repeat(20)}`, "content-type": "application/json" };
      expect((await fetch(`${s.url}/callbacks/cod-confirmation`, { method: "POST", body: "{}" })).status).toBe(401);
      expect((await fetch(`${s.url}/callbacks/cod-confirmation`, { method: "POST", headers: auth, body: "{}" })).status).toBe(400);
      const ok = await fetch(`${s.url}/callbacks/cod-confirmation`, { method: "POST", headers: auth, body: JSON.stringify({ orderId: 501, confirmed: true }) });
      expect(await ok.json()).toEqual({ outcome: "queued_for_supplier" });
      expect((await fetch(`${s.url}/health`)).status).toBe(200);
    } finally {
      await s.close();
    }
  });
});
