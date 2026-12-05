/** Supplier-neutral product shape. Each supplier adapter (Indian supplier, CJ, ...) maps into this. */
export interface SupplierVariant {
  supplierVariantId: string;
  sku: string;
  /** Option values, e.g. { Color: "Red", Size: "M" } */
  options: Record<string, string>;
  /** Supplier cost per unit in store currency, excluding GST. */
  cost: number;
  /** Shipping cost per unit to the customer, excluding GST. */
  shippingCost: number;
  stock: number;
  imageUrl?: string;
}

export interface SupplierProduct {
  supplier: string;
  supplierProductId: string;
  title: string;
  descriptionHtml: string;
  images: string[];
  category?: string;
  variants: SupplierVariant[];
  /** Days from order to delivery, used for shipping promises on the product page. */
  deliveryDays?: { min: number; max: number };
  codAvailable?: boolean;
}

export interface Supplier {
  readonly name: string;
  search(query: string, opts?: { limit?: number }): Promise<SupplierProduct[]>;
  getProduct(supplierProductId: string): Promise<SupplierProduct | null>;
}
