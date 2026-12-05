import { loadConfig } from "./config.js";
import { ShopifyClient } from "./shopify/client.js";
import { addOrderTags } from "./shopify/orders.js";
import { FileOrderStore } from "./orders/store.js";
import { createApp } from "./server.js";
import { CsvFeedSupplier } from "./suppliers/csvFeed.js";
import { deodapColumns } from "./suppliers/presets.js";

const cfg = loadConfig();
const shopify = new ShopifyClient({
  shop: cfg.SHOPIFY_SHOP,
  clientId: cfg.SHOPIFY_CLIENT_ID,
  clientSecret: cfg.SHOPIFY_CLIENT_SECRET,
  apiVersion: cfg.SHOPIFY_API_VERSION,
});

const supplier = cfg.SUPPLIER_FEED_URL
  ? new CsvFeedSupplier({
      name: "deodap",
      source: cfg.SUPPLIER_FEED_URL,
      columns: deodapColumns,
      gstRate: cfg.GST_RATE,
      defaultShippingCost: cfg.DEFAULT_SHIPPING_COST,
      codAvailable: true,
    })
  : null;

const app = createApp({
  clientSecret: cfg.SHOPIFY_CLIENT_SECRET,
  codCallbackToken: cfg.COD_CALLBACK_TOKEN,
  store: new FileOrderStore(cfg.DATA_DIR),
  supplier: "deodap",
  knownSkus: async () => new Set(supplier ? (await supplier.all()).flatMap((p) => p.variants.map((v) => v.sku)) : []),
  tagOrder: (id, tags) => addOrderTags(shopify, id, tags),
});

app.listen(cfg.PORT, () => console.log(`Propify engine listening on :${cfg.PORT}`));
