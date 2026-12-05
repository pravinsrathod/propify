import type { SupplierProduct } from "../suppliers/types.js";

export interface ListingCopy {
  title: string;
  descriptionHtml: string;
  seoTitle: string;
  seoDescription: string;
  tags: string[];
}

export interface Copywriter {
  write(product: SupplierProduct, ctx: { price: number; currency: string }): Promise<ListingCopy>;
}

/** Fallback used in tests and when no Anthropic key is configured: cleans supplier text, no rewriting. */
export class PassthroughCopywriter implements Copywriter {
  async write(product: SupplierProduct): Promise<ListingCopy> {
    const title = cleanTitle(product.title);
    return {
      title,
      descriptionHtml: product.descriptionHtml,
      seoTitle: title.slice(0, 70),
      seoDescription: stripHtml(product.descriptionHtml).slice(0, 160),
      tags: product.category ? [product.category] : [],
    };
  }
}

const SYSTEM_PROMPT = `You write product listings for Propify, an Indian online store.
Write in clear, simple Indian English. Be accurate: only claim what the supplier data supports.
Never use brand names or trademarks that are not in the supplier data, never make medical or safety claims,
and never invent certifications, reviews or ratings.
Return only JSON with keys: title (max 70 chars), descriptionHtml (short intro <p>, then a <ul> of 4-6 benefits,
then a <p> on what's in the box), seoTitle (max 70 chars), seoDescription (max 160 chars), tags (3-8 lowercase strings).`;

export class ClaudeCopywriter implements Copywriter {
  constructor(
    private readonly apiKey: string,
    private readonly model: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async write(product: SupplierProduct, ctx: { price: number; currency: string }): Promise<ListingCopy> {
    const userContent = JSON.stringify({
      supplierTitle: product.title,
      supplierDescription: stripHtml(product.descriptionHtml).slice(0, 4000),
      category: product.category,
      options: [...new Set(product.variants.flatMap((v) => Object.keys(v.options)))],
      price: ctx.price,
      currency: ctx.currency,
      deliveryDays: product.deliveryDays,
      codAvailable: product.codAvailable,
    });
    const res = await this.fetchImpl("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": this.apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: this.model,
        max_tokens: 1500,
        system: SYSTEM_PROMPT,
        messages: [{ role: "user", content: userContent }],
      }),
    });
    if (!res.ok) throw new Error(`Anthropic API HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const json = (await res.json()) as { content: Array<{ type: string; text?: string }> };
    const text = json.content.find((c) => c.type === "text")?.text ?? "";
    return parseCopy(text);
  }
}

export function parseCopy(text: string): ListingCopy {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) throw new Error("Copywriter returned no JSON");
  const obj = JSON.parse(match[0]) as Partial<ListingCopy>;
  if (!obj.title || !obj.descriptionHtml) throw new Error("Copywriter JSON missing title or descriptionHtml");
  return {
    title: obj.title.slice(0, 70),
    descriptionHtml: obj.descriptionHtml,
    seoTitle: (obj.seoTitle ?? obj.title).slice(0, 70),
    seoDescription: (obj.seoDescription ?? "").slice(0, 160),
    tags: (obj.tags ?? []).map((t) => String(t).toLowerCase()).slice(0, 8),
  };
}

export function cleanTitle(title: string): string {
  return title
    .replace(/\b(19|20)\d{2}\b/g, "")
    .replace(/\b(new|hot|sale|free shipping|dropshipping)\b/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim()
    .slice(0, 70);
}

export function stripHtml(html: string): string {
  return html.replace(/<[^>]+>/g, " ").replace(/\s{2,}/g, " ").trim();
}
