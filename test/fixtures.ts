import type { Supplier, SupplierProduct } from "../src/suppliers/types.js";

export const sampleProduct: SupplierProduct = {
  supplier: "demo",
  supplierProductId: "P100",
  title: "2026 NEW Hot Portable Mini Blender USB Rechargeable",
  descriptionHtml: "<p>Portable blender, 380ml, USB-C charging.</p>",
  images: ["https://cdn.example.com/blender-1.jpg"],
  category: "Kitchen",
  deliveryDays: { min: 3, max: 6 },
  codAvailable: true,
  variants: [
    { supplierVariantId: "V1", sku: "BL-PINK", options: { Color: "Pink" }, cost: 350, shippingCost: 70, stock: 40, imageUrl: "https://cdn.example.com/blender-pink.jpg" },
    { supplierVariantId: "V2", sku: "BL-BLUE", options: { Color: "Blue" }, cost: 350, shippingCost: 70, stock: 0 },
    { supplierVariantId: "V3", sku: "BL-WHITE", options: { Color: "White" }, cost: 370, shippingCost: 70, stock: 12 },
  ],
};

export class FakeSupplier implements Supplier {
  readonly name = "demo";
  constructor(private readonly products: SupplierProduct[]) {}
  async search(query: string) {
    return this.products.filter((p) => p.title.toLowerCase().includes(query.toLowerCase()));
  }
  async getProduct(id: string) {
    return this.products.find((p) => p.supplierProductId === id) ?? null;
  }
}

/** Records calls and returns queued responses in order. */
export function mockFetch(responses: Array<{ status?: number; body: unknown }>) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const impl = (async (url: string | URL, init: RequestInit = {}) => {
    calls.push({ url: String(url), init });
    const next = responses.shift();
    if (!next) throw new Error(`unexpected fetch to ${url}`);
    return new Response(JSON.stringify(next.body), { status: next.status ?? 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  return { impl, calls };
}
