/**
 * Printful API client (server-only).
 *
 * The Cultures Network Connections Lounge is a custom storefront: products live
 * in a Printful store, this site renders them and takes payment with Stripe,
 * and on a paid order we create the matching Printful order for fulfillment.
 *
 * Connection is a token, never a URL. Set these in the environment:
 *   PRINTFUL_TOKEN     — a private token from the Printful Developer Portal.
 *   PRINTFUL_STORE_ID  — only needed for an ACCOUNT-level token (a store-level
 *                        token already knows its store). Optional otherwise.
 * Until PRINTFUL_TOKEN is set the whole store degrades to a "coming online"
 * state instead of erroring, so the page can ship before the account is wired.
 */

import "server-only";

const API_BASE = "https://api.printful.com";

export function isStoreConfigured(): boolean {
  return !!process.env.PRINTFUL_TOKEN;
}

export interface CatalogProduct {
  id: number;
  name: string;
  thumbnailUrl: string | null;
  /** Lowest retail price across variants, for the "from $X" grid label. */
  fromPrice: number | null;
  currency: string;
}

export interface StoreVariant {
  /** sync_variant_id — the id an order line references. */
  id: number;
  name: string;
  price: number;
  currency: string;
  available: boolean;
  imageUrl: string | null;
}

export interface StoreProductDetail {
  id: number;
  name: string;
  description: string | null;
  variants: StoreVariant[];
}

export interface OrderRecipient {
  name: string;
  address1: string;
  address2?: string | null;
  city: string;
  stateCode?: string | null;
  countryCode: string;
  zip: string;
  email?: string | null;
  phone?: string | null;
}

export interface OrderItem {
  syncVariantId: number;
  quantity: number;
}

class PrintfulError extends Error {}

async function pf<T>(path: string, init?: RequestInit): Promise<T> {
  const token = process.env.PRINTFUL_TOKEN;
  if (!token) throw new PrintfulError("Printful is not configured");

  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };
  if (process.env.PRINTFUL_STORE_ID) {
    headers["X-PF-Store-Id"] = process.env.PRINTFUL_STORE_ID;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: { ...headers, ...(init?.headers as Record<string, string>) },
  });
  const json = (await res.json().catch(() => null)) as
    | { result?: T; error?: { message?: string } }
    | null;
  if (!res.ok || !json) {
    throw new PrintfulError(json?.error?.message || `Printful ${res.status}`);
  }
  return json.result as T;
}

// ── Raw response shapes (only the fields we use) ────────────────────────────

interface RawSyncProductSummary {
  id: number;
  name: string;
  thumbnail_url?: string | null;
  is_ignored?: boolean;
}

interface RawSyncVariant {
  id: number;
  name: string;
  retail_price: string | null;
  currency?: string | null;
  synced?: boolean;
  availability_status?: string;
  files?: Array<{ type: string; preview_url?: string | null; thumbnail_url?: string | null }>;
  product?: { image?: string | null };
}

interface RawSyncProductDetail {
  sync_product: { id: number; name: string };
  sync_variants: RawSyncVariant[];
}

function previewFromVariant(v: RawSyncVariant): string | null {
  const preview = v.files?.find((f) => f.type === "preview");
  return preview?.preview_url || preview?.thumbnail_url || v.product?.image || null;
}

// ── Public API ──────────────────────────────────────────────────────────────

/**
 * The storefront catalog: every synced product with a "from" price. Prices are
 * NOT on the list endpoint, so each product's variants are fetched to find the
 * lowest. Cached, and catalogs are small, so the extra calls are cheap.
 */
export async function getCatalog(): Promise<CatalogProduct[]> {
  const summaries = await pf<RawSyncProductSummary[]>("/store/products?limit=100", {
    // Revalidate hourly; merch catalogs change rarely.
    next: { revalidate: 3600 },
  } as RequestInit);

  const visible = summaries.filter((s) => !s.is_ignored);
  const detailed = await Promise.all(
    visible.map(async (s) => {
      try {
        const detail = await pf<RawSyncProductDetail>(`/store/products/${s.id}`, {
          next: { revalidate: 3600 },
        } as RequestInit);
        const prices = detail.sync_variants
          .map((v) => parseFloat(v.retail_price ?? ""))
          .filter((n) => Number.isFinite(n));
        const currency = detail.sync_variants.find((v) => v.currency)?.currency || "USD";
        return {
          id: s.id,
          name: s.name,
          thumbnailUrl: s.thumbnail_url ?? null,
          fromPrice: prices.length ? Math.min(...prices) : null,
          currency,
        } satisfies CatalogProduct;
      } catch {
        // A single bad product should not blank the whole grid.
        return {
          id: s.id,
          name: s.name,
          thumbnailUrl: s.thumbnail_url ?? null,
          fromPrice: null,
          currency: "USD",
        } satisfies CatalogProduct;
      }
    }),
  );
  return detailed;
}

/** One product with its purchasable variants (size/color + price). */
export async function getProduct(id: number): Promise<StoreProductDetail | null> {
  let detail: RawSyncProductDetail;
  try {
    detail = await pf<RawSyncProductDetail>(`/store/products/${id}`, {
      next: { revalidate: 3600 },
    } as RequestInit);
  } catch {
    return null;
  }
  const variants: StoreVariant[] = detail.sync_variants
    .filter((v) => v.synced !== false)
    .map((v) => ({
      id: v.id,
      name: v.name,
      price: parseFloat(v.retail_price ?? "0") || 0,
      currency: v.currency || "USD",
      available: v.availability_status ? v.availability_status === "active" : true,
      imageUrl: previewFromVariant(v),
    }));
  return {
    id: detail.sync_product.id,
    name: detail.sync_product.name,
    description: null,
    variants,
  };
}

/**
 * Server-side price source of truth. Given sync_variant_ids, return the trusted
 * price/name/currency for each. The checkout route uses this so a tampered
 * client price can never set what the customer is charged.
 */
export async function getVariantsByIds(
  ids: number[],
): Promise<Map<number, StoreVariant>> {
  const unique = [...new Set(ids)];
  const found = new Map<number, StoreVariant>();
  await Promise.all(
    unique.map(async (id) => {
      try {
        const v = await pf<RawSyncVariant | { sync_variant: RawSyncVariant }>(
          `/store/variants/${id}`,
        );
        // Tolerate either shape: the variant directly, or wrapped.
        const raw =
          v && typeof v === "object" && "sync_variant" in v ? v.sync_variant : v;
        found.set(id, {
          id: raw.id,
          name: raw.name,
          price: parseFloat(raw.retail_price ?? "0") || 0,
          currency: raw.currency || "USD",
          available: raw.availability_status ? raw.availability_status === "active" : true,
          imageUrl: previewFromVariant(raw),
        });
      } catch {
        /* skip unknown/removed variant — checkout will reject the line */
      }
    }),
  );
  return found;
}

/**
 * Create the Printful order after payment. Defaults to a DRAFT (confirm=false)
 * so the owner reviews and submits it in Printful — no accidental fulfillment
 * or charges while getting set up. Set PRINTFUL_CONFIRM_ORDERS=true to
 * auto-submit paid orders for fulfillment.
 */
export async function createOrder(input: {
  recipient: OrderRecipient;
  items: OrderItem[];
  externalId?: string;
}): Promise<{ id: number }> {
  const confirm = process.env.PRINTFUL_CONFIRM_ORDERS === "true";
  const body = {
    external_id: input.externalId,
    confirm,
    recipient: {
      name: input.recipient.name,
      address1: input.recipient.address1,
      address2: input.recipient.address2 ?? undefined,
      city: input.recipient.city,
      state_code: input.recipient.stateCode ?? undefined,
      country_code: input.recipient.countryCode,
      zip: input.recipient.zip,
      email: input.recipient.email ?? undefined,
      phone: input.recipient.phone ?? undefined,
    },
    items: input.items.map((i) => ({
      sync_variant_id: i.syncVariantId,
      quantity: i.quantity,
    })),
  };
  const result = await pf<{ id: number }>("/orders", {
    method: "POST",
    body: JSON.stringify(body),
  });
  return { id: result.id };
}
