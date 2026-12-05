import { z } from "zod";

const schema = z.object({
  SHOPIFY_SHOP: z.string().min(1).regex(/^[a-z0-9-]+$/, "subdomain only, e.g. propify-store"),
  SHOPIFY_CLIENT_ID: z.string().min(1),
  SHOPIFY_CLIENT_SECRET: z.string().min(1),
  SHOPIFY_API_VERSION: z.string().default("2026-10"),
  STORE_CURRENCY: z.string().default("INR"),
  GST_RATE: z.coerce.number().min(0).max(0.5).default(0.18),
  PRICE_MARKUP: z.coerce.number().min(1).default(2.5),
  MIN_MARGIN: z.coerce.number().min(0).max(0.95).default(0.3),
  ANTHROPIC_API_KEY: z.string().optional(),
  ANTHROPIC_MODEL: z.string().default("claude-sonnet-5-5"),
});

export type Config = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Invalid configuration:\n${problems}`);
  }
  return parsed.data;
}
