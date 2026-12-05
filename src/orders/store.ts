import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { SUPPLIER_ORDER_COLUMNS, rowsToCsv, type SupplierOrderRow } from "./handoff.js";

export type OrderState = "needs_review" | "awaiting_cod_confirmation" | "queued_for_supplier" | "cancelled";

export interface OrderRecord {
  orderId: number;
  name: string;
  state: OrderState;
  problems: string[];
  rows: SupplierOrderRow[];
  updatedAt: string;
}

/** Order state store. File-backed for now; swapped for Postgres when the service is hosted. */
export interface OrderStore {
  get(orderId: number): Promise<OrderRecord | null>;
  put(record: OrderRecord): Promise<void>;
  /** Append rows to the supplier's order sheet for the given day (YYYY-MM-DD). Returns the file path. */
  appendToSupplierSheet(supplier: string, day: string, rows: SupplierOrderRow[]): Promise<string>;
}

export class FileOrderStore implements OrderStore {
  private cache: Record<string, OrderRecord> | null = null;
  constructor(private readonly dir: string) {}

  private get statePath() {
    return join(this.dir, "orders.json");
  }

  private async load(): Promise<Record<string, OrderRecord>> {
    if (this.cache) return this.cache;
    try {
      this.cache = JSON.parse(await readFile(this.statePath, "utf8")) as Record<string, OrderRecord>;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
      this.cache = {};
    }
    return this.cache;
  }

  async get(orderId: number) {
    return (await this.load())[String(orderId)] ?? null;
  }

  async put(record: OrderRecord) {
    const all = await this.load();
    all[String(record.orderId)] = record;
    await mkdir(this.dir, { recursive: true });
    await writeFile(this.statePath, JSON.stringify(all, null, 2));
  }

  async appendToSupplierSheet(supplier: string, day: string, rows: SupplierOrderRow[]) {
    const path = join(this.dir, "supplier-orders", supplier, `${day}.csv`);
    await mkdir(dirname(path), { recursive: true });
    let exists = true;
    try {
      await readFile(path);
    } catch {
      exists = false;
    }
    const csv = rowsToCsv(rows);
    // Drop the header line when appending to an existing sheet.
    await appendFile(path, exists ? csv.slice(csv.indexOf("\r\n") + 2) : csv);
    return path;
  }
}

export { SUPPLIER_ORDER_COLUMNS };
