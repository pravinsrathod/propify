import { parseCsv } from "../csv.js";
import type { Supplier, SupplierProduct, SupplierVariant } from "./types.js";

/**
 * Supplier backed by a product sheet (CSV export or a published Google Sheet CSV link).
 * Indian dropshipping suppliers such as DeoDap and BaapStore share catalogues this way rather than through an API.
 * Column names differ per supplier, so they are configured in `columns`. Rows that share a product id become
 * variants of one product.
 */
export interface CsvColumnMap {
  productId: string;
  title: string;
  description?: string;
  sku: string;
  variantId?: string;
  cost: string;            // supplier price excl. GST
  costIncludesGst?: boolean;
  shippingCost?: string;
  stock: string;
  images?: string;         // one column with URLs separated by | , or whitespace
  category?: string;
  options?: Record<string, string>; // option name -> column, e.g. { Color: "colour" }
}

export interface CsvFeedOptions {
  name: string;
  source: string | (() => Promise<string>); // URL or loader
  columns: CsvColumnMap;
  defaultShippingCost: number;
  gstRate: number;
  deliveryDays?: { min: number; max: number };
  codAvailable?: boolean;
  fetchImpl?: typeof fetch;
  cacheMs?: number;
}

export class CsvFeedSupplier implements Supplier {
  readonly name: string;
  private cache: { at: number; products: SupplierProduct[] } | null = null;

  constructor(private readonly opts: CsvFeedOptions) {
    this.name = opts.name;
  }

  async all(): Promise<SupplierProduct[]> {
    const ttl = this.opts.cacheMs ?? 15 * 60_000;
    if (this.cache && Date.now() - this.cache.at < ttl) return this.cache.products;
    const text =
      typeof this.opts.source === "function"
        ? await this.opts.source()
        : await (async () => {
            const res = await (this.opts.fetchImpl ?? fetch)(this.opts.source as string);
            if (!res.ok) throw new Error(`${this.name} feed HTTP ${res.status}`);
            return res.text();
          })();
    const products = this.parse(text);
    this.cache = { at: Date.now(), products };
    return products;
  }

  parse(text: string): SupplierProduct[] {
    const c = this.opts.columns;
    const byId = new Map<string, SupplierProduct>();
    for (const row of parseCsv(text)) {
      const pid = row[c.productId];
      if (!pid) continue;
      let p = byId.get(pid);
      if (!p) {
        p = {
          supplier: this.name,
          supplierProductId: pid,
          title: row[c.title] ?? "",
          descriptionHtml: c.description ? toHtml(row[c.description] ?? "") : "",
          images: [],
          category: c.category ? row[c.category] || undefined : undefined,
          variants: [],
          deliveryDays: this.opts.deliveryDays,
          codAvailable: this.opts.codAvailable,
        };
        byId.set(pid, p);
      }
      const imgs = c.images ? splitUrls(row[c.images] ?? "") : [];
      for (const u of imgs) if (!p.images.includes(u)) p.images.push(u);

      const rawCost = num(row[c.cost]);
      if (rawCost === null) continue; // unusable row
      const cost = c.costIncludesGst ? round2(rawCost / (1 + this.opts.gstRate)) : rawCost;
      const shipping = c.shippingCost ? num(row[c.shippingCost]) ?? this.opts.defaultShippingCost : this.opts.defaultShippingCost;
      const options: Record<string, string> = {};
      for (const [name, col] of Object.entries(c.options ?? {})) {
        const v = row[col];
        if (v) options[name] = v;
      }
      const variant: SupplierVariant = {
        supplierVariantId: (c.variantId && row[c.variantId]) || row[c.sku] || pid,
        sku: row[c.sku] || pid,
        options,
        cost,
        shippingCost: shipping,
        stock: Math.max(0, Math.floor(num(row[c.stock]) ?? 0)),
        imageUrl: imgs[0],
      };
      p.variants.push(variant);
    }
    return [...byId.values()].filter((p) => p.variants.length > 0);
  }

  async search(query: string, opts: { limit?: number } = {}) {
    const q = query.toLowerCase();
    const hits = (await this.all()).filter((p) => `${p.title} ${p.category ?? ""}`.toLowerCase().includes(q));
    return hits.slice(0, opts.limit ?? 50);
  }

  async getProduct(id: string) {
    return (await this.all()).find((p) => p.supplierProductId === id) ?? null;
  }

  /** Maps our SKU back to the supplier's variant, used when forwarding orders. */
  async findBySku(sku: string): Promise<{ product: SupplierProduct; variant: SupplierVariant } | null> {
    for (const product of await this.all()) {
      const variant = product.variants.find((v) => v.sku === sku);
      if (variant) return { product, variant };
    }
    return null;
  }
}

function num(v: string | undefined): number | null {
  if (v === undefined) return null;
  const n = Number(v.replace(/[₹,\s]|Rs\.?/gi, ""));
  return Number.isFinite(n) && v.trim() !== "" ? n : null;
}
function round2(n: number) {
  return Math.round(n * 100) / 100;
}
function splitUrls(v: string): string[] {
  return v.split(/[|,\s]+/).filter((u) => /^https?:\/\//.test(u));
}
function toHtml(text: string): string {
  if (/<[a-z][\s\S]*>/i.test(text)) return text;
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return text
    .split(/\n{2,}/)
    .map((p) => `<p>${esc(p.trim())}</p>`)
    .join("");
}
