import { toCsv } from "../csv.js";

/** Subset of Shopify's order webhook payload (orders/create) that we use. */
export interface ShopifyOrder {
  id: number;
  name: string; // e.g. "#1001"
  created_at: string;
  financial_status: string; // "pending" for COD, "paid" for prepaid
  payment_gateway_names: string[];
  total_price: string;
  note?: string | null;
  shipping_address: {
    name: string;
    address1: string;
    address2?: string | null;
    city: string;
    province: string;
    zip: string;
    phone?: string | null;
    country_code: string;
  } | null;
  phone?: string | null;
  line_items: Array<{ sku: string | null; quantity: number; title: string; variant_title?: string | null; price: string }>;
}

export interface SupplierOrderRow {
  order: string;
  date: string;
  payment: "COD" | "PREPAID";
  cod_amount: number;
  supplier_sku: string;
  quantity: number;
  product: string;
  customer_name: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
}

export const SUPPLIER_ORDER_COLUMNS: (keyof SupplierOrderRow)[] = [
  "order", "date", "payment", "cod_amount", "supplier_sku", "quantity", "product",
  "customer_name", "phone", "address", "city", "state", "pincode",
];

export function isCod(order: ShopifyOrder): boolean {
  return order.payment_gateway_names.some((g) => /cash on delivery|\bcod\b/i.test(g)) || order.financial_status === "pending";
}

export interface HandoffResult {
  rows: SupplierOrderRow[];
  problems: string[]; // anything a human must look at before the order can go out
}

/**
 * Turn a Shopify order into rows for the supplier's order sheet. COD amount is put on the first row only
 * so the courier collects it once. Lines whose SKU isn't ours (no supplier tag) are reported, not dropped silently.
 */
export function orderToSupplierRows(order: ShopifyOrder, knownSkus: Set<string>): HandoffResult {
  const problems: string[] = [];
  const a = order.shipping_address;
  if (!a) problems.push("no shipping address");
  else {
    if (a.country_code !== "IN") problems.push(`shipping outside India (${a.country_code})`);
    if (!/^[1-9]\d{5}$/.test(a.zip.replace(/\s/g, ""))) problems.push(`invalid PIN code "${a.zip}"`);
  }
  const phone = normalisePhone(a?.phone ?? order.phone ?? "");
  if (!phone) problems.push("missing or invalid mobile number");

  const cod = isCod(order);
  const rows: SupplierOrderRow[] = [];
  for (const li of order.line_items) {
    if (!li.sku || !knownSkus.has(li.sku)) {
      problems.push(`unknown SKU for "${li.title}"`);
      continue;
    }
    rows.push({
      order: order.name,
      date: order.created_at.slice(0, 10),
      payment: cod ? "COD" : "PREPAID",
      cod_amount: cod && rows.length === 0 ? Number(order.total_price) : 0,
      supplier_sku: li.sku,
      quantity: li.quantity,
      product: li.variant_title ? `${li.title} (${li.variant_title})` : li.title,
      customer_name: a?.name ?? "",
      phone: phone ?? "",
      address: [a?.address1, a?.address2].filter(Boolean).join(", "),
      city: a?.city ?? "",
      state: a?.province ?? "",
      pincode: a?.zip.replace(/\s/g, "") ?? "",
    });
  }
  return { rows, problems };
}

export function rowsToCsv(rows: SupplierOrderRow[]): string {
  return toCsv(rows as unknown as Record<string, string | number>[], SUPPLIER_ORDER_COLUMNS);
}

/** Indian mobile numbers: 10 digits starting 6-9, optional +91 / 0 prefix. */
export function normalisePhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, "");
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}
