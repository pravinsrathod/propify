import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { verifyShopifyWebhook } from "./orders/webhook.js";
import { processNewOrder, resolveCodConfirmation, type OrderProcessorDeps } from "./orders/processor.js";
import type { ShopifyOrder } from "./orders/handoff.js";

export interface ServerDeps extends OrderProcessorDeps {
  clientSecret: string;
  /** Shared secret for the COD confirmation provider's callback. */
  codCallbackToken?: string;
  log?: (msg: string) => void;
}

const MAX_BODY = 2 * 1024 * 1024;

export function createApp(deps: ServerDeps) {
  const log = deps.log ?? ((m: string) => console.log(m));
  return createServer(async (req, res) => {
    try {
      if (req.method === "GET" && req.url === "/health") return send(res, 200, { ok: true });

      if (req.method === "POST" && req.url === "/webhooks/orders/create") {
        const raw = await readBody(req);
        const hmac = header(req, "x-shopify-hmac-sha256");
        if (!verifyShopifyWebhook(raw, hmac, deps.clientSecret)) return send(res, 401, { error: "bad signature" });
        const order = JSON.parse(raw.toString("utf8")) as ShopifyOrder;
        // Shopify expects a fast 200; processing is quick and idempotent, so we do it inline.
        const outcome = await processNewOrder(order, deps);
        log(`order ${order.name} (${order.id}): ${outcome}`);
        return send(res, 200, { outcome });
      }

      if (req.method === "POST" && req.url === "/callbacks/cod-confirmation") {
        if (!deps.codCallbackToken || header(req, "authorization") !== `Bearer ${deps.codCallbackToken}`) {
          return send(res, 401, { error: "unauthorized" });
        }
        const body = JSON.parse((await readBody(req)).toString("utf8")) as { orderId?: unknown; confirmed?: unknown };
        if (typeof body.orderId !== "number" || typeof body.confirmed !== "boolean") {
          return send(res, 400, { error: "orderId (number) and confirmed (boolean) required" });
        }
        const outcome = await resolveCodConfirmation(body.orderId, body.confirmed, deps);
        log(`COD confirmation for ${body.orderId}: ${outcome}`);
        return send(res, outcome === "unknown" ? 404 : 200, { outcome });
      }

      send(res, 404, { error: "not found" });
    } catch (e) {
      log(`error handling ${req.method} ${req.url}: ${(e as Error).message}`);
      if (!res.headersSent) send(res, (e as { status?: number }).status ?? 500, { error: "internal error" });
    }
  });
}

function header(req: IncomingMessage, name: string): string | undefined {
  const v = req.headers[name];
  return Array.isArray(v) ? v[0] : v;
}

async function readBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY) throw Object.assign(new Error("body too large"), { status: 413 });
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks);
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}
