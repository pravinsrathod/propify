import type { CsvColumnMap } from "./csvFeed.js";

/**
 * DeoDap catalogue columns. PLACEHOLDER: these names are a guess until we have a real DeoDap sheet;
 * update them from the first sample and keep the test in test/presets.test.ts in step.
 */
export const deodapColumns: CsvColumnMap = {
  productId: "Product ID",
  title: "Product Name",
  description: "Description",
  sku: "SKU",
  cost: "Dropship Price",
  costIncludesGst: true,
  stock: "Stock",
  images: "Images",
  category: "Category",
  options: { Color: "Color", Size: "Size" },
};
