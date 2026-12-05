import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { isCod, normalisePhone, orderToSupplierRows, rowsToCsv, type ShopifyOrder } from "../src/orders/handoff.js";
import { verifyShopifyWebhook } from "../src/orders/webhook.js";

const order: ShopifyOrder = {
  id: 1,
  name: "#1001",
  created_at: "2026-12-05T10:00:00+05:30",
  financial_status: "pending",
  payment_gateway_names: ["Cash on Delivery (COD)"],
  total_price: "1598.00",
  shipping_address: {
    name: "Asha K",
    address1: "12, MG Road",
    address2: "Flat 3",
    city: "Pune",
    province: "Maharashtra",
    zip: "411 001",
    phone: "+91 98765 43210",
    country_code: "IN",
  },
  line_items: [
    { sku: "D1-PNK", quantity: 1, title: "Mini Blender", variant_title: "Pink", price: "1299.00" },
    { sku: "D2", quantity: 1, title: "LED Strip", price: "299.00" },
    { sku: null, quantity: 1, title: "Gift wrap", price: "0" },
  ],
};

describe("order handoff", () => {
  it("builds supplier rows with COD collected once", () => {
    const { rows, problems } = orderToSupplierRows(order, new Set(["D1-PNK", "D2"]));
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ payment: "COD", cod_amount: 1598, pincode: "411001", phone: "9876543210", address: "12, MG Road, Flat 3", product: "Mini Blender (Pink)" });
    expect(rows[1]!.cod_amount).toBe(0);
    expect(problems).toEqual(['unknown SKU for "Gift wrap"']);
    expect(rowsToCsv(rows).split("\r\n")[1]).toContain('"12, MG Road, Flat 3"');
  });

  it("flags bad addresses and phones", () => {
    const bad = { ...order, shipping_address: { ...order.shipping_address!, zip: "0123", phone: "12345" }, phone: null };
    const { problems } = orderToSupplierRows(bad, new Set(["D1-PNK", "D2"]));
    expect(problems).toContain('invalid PIN code "0123"');
    expect(problems).toContain("missing or invalid mobile number");
  });

  it("detects prepaid orders", () => {
    expect(isCod({ ...order, financial_status: "paid", payment_gateway_names: ["Razorpay"] })).toBe(false);
  });

  it("normalises Indian mobile numbers", () => {
    expect(normalisePhone("09876543210")).toBe("9876543210");
    expect(normalisePhone("+91-98765-43210")).toBe("9876543210");
    expect(normalisePhone("5876543210")).toBeNull();
  });
});

describe("verifyShopifyWebhook", () => {
  it("accepts a valid signature and rejects others", () => {
    const body = JSON.stringify({ id: 1 });
    const sig = createHmac("sha256", "secret").update(body).digest("base64");
    expect(verifyShopifyWebhook(body, sig, "secret")).toBe(true);
    expect(verifyShopifyWebhook(body, sig, "other")).toBe(false);
    expect(verifyShopifyWebhook(body, undefined, "secret")).toBe(false);
  });
});
