import { NextResponse, type NextRequest } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * TEMPORARY store setup diagnostic. Reports what the Printful token can see so
 * we can tell "no products" from "account token needs a store id" from "bad
 * token". Returns store ids/names/counts and error messages only — never the
 * token. Gated by ?k= and meant to be removed once the store is live.
 */

const DIAG_KEY = "cnc-diag-8f3a2b";

interface Probe {
  status: number;
  ok: boolean;
  error: string | null;
  result?: unknown;
}

export async function GET(req: NextRequest) {
  if (req.nextUrl.searchParams.get("k") !== DIAG_KEY) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  const token = process.env.PRINTFUL_TOKEN;
  const storeId = process.env.PRINTFUL_STORE_ID || null;
  if (!token) return NextResponse.json({ tokenPresent: false });

  const base = "https://api.printful.com";
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
  if (storeId) headers["X-PF-Store-Id"] = storeId;

  async function probe(path: string): Promise<Probe> {
    try {
      const res = await fetch(base + path, { headers, cache: "no-store" });
      const json = (await res.json().catch(() => null)) as
        | { result?: unknown; error?: { message?: string } }
        | null;
      return {
        status: res.status,
        ok: res.ok,
        error: json?.error?.message ?? null,
        result: json?.result,
      };
    } catch (e) {
      return { status: 0, ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  }

  const stores = await probe("/stores");
  const products = await probe("/store/products?limit=5");

  const storeList = Array.isArray(stores.result)
    ? (stores.result as Array<{ id?: number; name?: string; type?: string }>).map((s) => ({
        id: s.id,
        name: s.name,
        type: s.type,
      }))
    : null;

  return NextResponse.json({
    tokenPresent: true,
    storeIdSet: storeId,
    stores: { status: stores.status, error: stores.error, list: storeList },
    products: {
      status: products.status,
      error: products.error,
      count: Array.isArray(products.result) ? products.result.length : null,
    },
  });
}
