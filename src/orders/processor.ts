import { isCod, orderToSupplierRows, type ShopifyOrder } from "./handoff.js";
import type { OrderRecord, OrderStore } from "./store.js";

export interface CodConfirmer {
  /** Ask the customer to confirm a COD order (WhatsApp, SMS or IVR provider). */
  request(order: ShopifyOrder): Promise<void>;
}

export interface OrderProcessorDeps {
  store: OrderStore;
  supplier: string;
  knownSkus: () => Promise<Set<string>>;
  tagOrder: (orderId: number, tags: string[]) => Promise<void>;
  codConfirmer?: CodConfirmer; // when absent, COD orders go straight to the supplier
  now?: () => Date;
}

export type ProcessOutcome = "duplicate" | OrderRecord["state"];

/**
 * Handles a new Shopify order exactly once:
 *  - problems (bad PIN/phone/unknown SKU) -> needs_review, tagged for a human
 *  - COD with a confirmer configured     -> awaiting_cod_confirmation
 *  - otherwise                           -> appended to today's supplier order sheet
 */
export async function processNewOrder(order: ShopifyOrder, deps: OrderProcessorDeps): Promise<ProcessOutcome> {
  if (await deps.store.get(order.id)) return "duplicate";
  const now = deps.now?.() ?? new Date();
  const { rows, problems } = orderToSupplierRows(order, await deps.knownSkus());
  const base = { orderId: order.id, name: order.name, problems, rows, updatedAt: now.toISOString() };

  if (problems.length || rows.length === 0) {
    await deps.store.put({ ...base, state: "needs_review" });
    await deps.tagOrder(order.id, ["propify:needs-review"]);
    return "needs_review";
  }
  if (isCod(order) && deps.codConfirmer) {
    await deps.store.put({ ...base, state: "awaiting_cod_confirmation" });
    await deps.codConfirmer.request(order);
    await deps.tagOrder(order.id, ["propify:cod-confirm-pending"]);
    return "awaiting_cod_confirmation";
  }
  return queue(base, deps, now);
}

/** Called when the customer replies to the COD confirmation. */
export async function resolveCodConfirmation(
  orderId: number,
  confirmed: boolean,
  deps: OrderProcessorDeps,
): Promise<ProcessOutcome | "unknown"> {
  const rec = await deps.store.get(orderId);
  if (!rec) return "unknown";
  if (rec.state !== "awaiting_cod_confirmation") return rec.state;
  const now = deps.now?.() ?? new Date();
  if (!confirmed) {
    await deps.store.put({ ...rec, state: "cancelled", updatedAt: now.toISOString() });
    await deps.tagOrder(orderId, ["propify:cod-declined"]);
    return "cancelled";
  }
  return queue(rec, deps, now);
}

async function queue(rec: Omit<OrderRecord, "state">, deps: OrderProcessorDeps, now: Date): Promise<ProcessOutcome> {
  const day = istDate(now);
  await deps.store.appendToSupplierSheet(deps.supplier, day, rec.rows);
  await deps.store.put({ ...rec, state: "queued_for_supplier", updatedAt: now.toISOString() });
  await deps.tagOrder(rec.orderId, ["propify:sent-to-supplier"]);
  return "queued_for_supplier";
}

/** Calendar date in India Standard Time (UTC+5:30), so a day's sheet matches the supplier's working day. */
export function istDate(d: Date): string {
  return new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}
