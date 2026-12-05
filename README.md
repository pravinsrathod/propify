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
| `src/orders/` | Webhook HMAC check and order -> supplier order sheet rows (COD amount, PIN code and phone checks) |

## Setup

1. `npm install`
2. Copy `.env.example` to `.env` and fill it in (never commit `.env`).
3. `npm test`

## Not built yet

Trend finder, scheduled stock/price sync, the order webhook server, Shiprocket tracking sync, review dashboard.
