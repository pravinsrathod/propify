import { createHmac, timingSafeEqual } from "node:crypto";

/** Verify a Shopify webhook using the app's client secret (X-Shopify-Hmac-Sha256 header, base64). */
export function verifyShopifyWebhook(rawBody: string | Buffer, hmacHeader: string | undefined, clientSecret: string): boolean {
  if (!hmacHeader) return false;
  const digest = createHmac("sha256", clientSecret).update(rawBody).digest();
  const given = Buffer.from(hmacHeader, "base64");
  return given.length === digest.length && timingSafeEqual(given, digest);
}
