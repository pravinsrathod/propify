/**
 * Minimal Shopify Admin GraphQL client.
 * Auth: client credentials grant for a Dev Dashboard app installed on a store in the same organization.
 * Tokens last 24h; we cache and refresh 60s early.
 * Docs: https://shopify.dev/docs/apps/build/dev-dashboard/get-api-access-tokens
 */
export interface ShopifyClientOptions {
  shop: string; // subdomain only
  clientId: string;
  clientSecret: string;
  apiVersion: string;
  fetchImpl?: typeof fetch;
  now?: () => number;
  maxRetries?: number;
}

export class ShopifyError extends Error {
  constructor(message: string, readonly details?: unknown) {
    super(message);
    this.name = "ShopifyError";
  }
}

export class ShopifyClient {
  private token: { value: string; expiresAt: number } | null = null;
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => number;

  constructor(private readonly opts: ShopifyClientOptions) {
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.now = opts.now ?? Date.now;
  }

  private get baseUrl(): string {
    return `https://${this.opts.shop}.myshopify.com`;
  }

  async getAccessToken(): Promise<string> {
    if (this.token && this.token.expiresAt - 60_000 > this.now()) return this.token.value;
    const body = new URLSearchParams({
      grant_type: "client_credentials",
      client_id: this.opts.clientId,
      client_secret: this.opts.clientSecret,
    });
    const res = await this.fetchImpl(`${this.baseUrl}/admin/oauth/access_token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    if (!res.ok) throw new ShopifyError(`Token request failed: HTTP ${res.status}`, await safeText(res));
    const json = (await res.json()) as { access_token: string; expires_in: number };
    this.token = { value: json.access_token, expiresAt: this.now() + json.expires_in * 1000 };
    return json.access_token;
  }

  async graphql<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
    const maxRetries = this.opts.maxRetries ?? 4;
    for (let attempt = 0; ; attempt++) {
      const token = await this.getAccessToken();
      const res = await this.fetchImpl(`${this.baseUrl}/admin/api/${this.opts.apiVersion}/graphql.json`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": token },
        body: JSON.stringify({ query, variables }),
      });
      if (res.status === 401 && attempt < maxRetries) {
        this.token = null; // token revoked or expired early
        continue;
      }
      if ((res.status === 429 || res.status >= 500) && attempt < maxRetries) {
        await sleep(backoffMs(attempt));
        continue;
      }
      if (!res.ok) throw new ShopifyError(`GraphQL HTTP ${res.status}`, await safeText(res));
      const json = (await res.json()) as { data?: T; errors?: Array<{ message: string; extensions?: { code?: string } }> };
      const throttled = json.errors?.some((e) => e.extensions?.code === "THROTTLED");
      if (throttled && attempt < maxRetries) {
        await sleep(backoffMs(attempt));
        continue;
      }
      if (json.errors?.length) throw new ShopifyError(json.errors.map((e) => e.message).join("; "), json.errors);
      if (!json.data) throw new ShopifyError("Empty GraphQL response");
      return json.data;
    }
  }
}

function backoffMs(attempt: number): number {
  return Math.min(8000, 500 * 2 ** attempt);
}
function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
async function safeText(res: Response): Promise<string> {
  try {
    return (await res.text()).slice(0, 500);
  } catch {
    return "";
  }
}
