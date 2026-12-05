import { describe, expect, it } from "vitest";
import { CsvFeedSupplier } from "../src/suppliers/csvFeed.js";
import { parseCsv } from "../src/csv.js";

const sheet = [
  "Product ID,Product Name,Description,SKU,Colour,Price (incl GST),Stock,Images,Category",
  'D1,"Mini Blender, USB",Portable blender.,D1-PNK,Pink,"₹413",25,https://img/a.jpg|https://img/b.jpg,Kitchen',
  "D1,\"Mini Blender, USB\",Portable blender.,D1-WHT,White,413,0,https://img/c.jpg,Kitchen",
  "D2,LED Strip,\"He said \"\"wow\"\"\",D2,,199,abc,,Home",
  ",orphan row,,X,,10,1,,",
].join("\r\n");

const supplier = new CsvFeedSupplier({
  name: "deodap",
  source: async () => sheet,
  gstRate: 0.18,
  defaultShippingCost: 60,
  codAvailable: true,
  deliveryDays: { min: 3, max: 7 },
  columns: {
    productId: "Product ID",
    title: "Product Name",
    description: "Description",
    sku: "SKU",
    cost: "Price (incl GST)",
    costIncludesGst: true,
    stock: "Stock",
    images: "Images",
    category: "Category",
    options: { Color: "Colour" },
  },
});

describe("parseCsv", () => {
  it("handles quotes, escaped quotes and CRLF", () => {
    const rows = parseCsv(sheet);
    expect(rows[0]!["Product Name"]).toBe("Mini Blender, USB");
    expect(rows[2]!["Description"]).toBe('He said "wow"');
  });
});

describe("CsvFeedSupplier", () => {
  it("groups rows into products with variants and strips GST from cost", async () => {
    const all = await supplier.all();
    expect(all.map((p) => p.supplierProductId)).toEqual(["D1", "D2"]);
    const blender = all[0]!;
    expect(blender.variants).toHaveLength(2);
    expect(blender.variants[0]).toMatchObject({ sku: "D1-PNK", cost: 350, shippingCost: 60, stock: 25, options: { Color: "Pink" } });
    expect(blender.images).toEqual(["https://img/a.jpg", "https://img/b.jpg", "https://img/c.jpg"]);
    expect(blender.descriptionHtml).toBe("<p>Portable blender.</p>");
    expect(all[1]!.variants[0]!.stock).toBe(0); // non-numeric stock treated as 0
  });

  it("searches and finds by SKU", async () => {
    expect((await supplier.search("blender")).map((p) => p.supplierProductId)).toEqual(["D1"]);
    expect((await supplier.findBySku("D1-WHT"))?.variant.options).toEqual({ Color: "White" });
    expect(await supplier.findBySku("nope")).toBeNull();
  });
});
