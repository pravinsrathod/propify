# Propify engine

Automation service for the Propify Shopify store (India, domestic dropshipping suppliers, COD).

## What's here

| Path | Purpose |
|---|---|
| `src/shopify/` | Admin GraphQL client (client-credentials token, retries) and `productSet` upsert |
| `src/suppliers/csvFeed.ts` | Supplier catalogue from a CSV / Google Sheet export, with per-supplier column mapping |
| `src/pricing.ts` | Rupee pricing: landed cost x markup, GST included, charm endings, margin floor |
| `src/listing/` | Listing copy (Claude or passthrough) and Shopify product input builder; every import is a DRAFT |
| `src/importProduct.ts` | Supplier product -> priced, written, drafted in Shopify |
| `src/orders/` | Webhook HMAC check, order -> supplier order sheet rows (COD amount, PIN code and phone checks), order processor with COD confirmation states, file-backed order store |
| `src/server.ts`, `src/main.ts` | HTTP server: `POST /webhooks/orders/create`, `POST /callbacks/cod-confirmation`, `GET /health` |

## Setup

1. `npm install`
2. Copy `.env.example` to `.env` and fill it in (never commit `.env`).
3. `npm test`
4. `npm run build && node dist/src/main.js` starts the order server. Point the Shopify `orders/create` webhook at `/webhooks/orders/create`.

## Order flow

1. New order arrives, signature checked, de-duplicated by order id.
2. Bad PIN code, phone or unknown SKU: tagged `propify:needs-review` and held.
3. COD with a confirmation provider configured: tagged `propify:cod-confirm-pending` until the customer confirms (provider calls `/callbacks/cod-confirmation`).
4. Otherwise: appended to `data/supplier-orders/<supplier>/<IST date>.csv` and tagged `propify:sent-to-supplier`.

## Not built yet

Trend finder, scheduled stock/price sync, a real COD confirmation provider (WhatsApp/IVR), delivering the order sheet to DeoDap, tracking sync, review dashboard, Postgres store. The DeoDap column map in `src/suppliers/presets.ts` is a placeholder until we have a real catalogue sheet.
