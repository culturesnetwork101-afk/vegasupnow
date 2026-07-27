import { NextResponse, type NextRequest } from "next/server";
import type Stripe from "stripe";
import { getStripe, isPaymentsConfigured } from "@/lib/stripe";
import { getVariantsByIds, isStoreConfigured } from "@/lib/printful";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Create a Stripe Checkout Session for a lounge cart.
 *
 * The client sends only variant ids and quantities. Every price is re-fetched
 * from Printful here, server-side, so the amount charged never comes from the
 * browser. The variant->quantity map is stashed in the session metadata so the
 * paid-order webhook can build the Printful order without trusting the client
 * a second time.
 */

const MAX_LINES = 15;
const MAX_QTY = 20;

// Countries the lounge ships to. Override with STORE_SHIP_COUNTRIES (comma list).
const SHIP_COUNTRIES = (process.env.STORE_SHIP_COUNTRIES || "US,CA")
  .split(",")
  .map((c) => c.trim().toUpperCase())
  .filter(Boolean) as Stripe.Checkout.SessionCreateParams.ShippingAddressCollection.AllowedCountry[];

interface Line {
  variantId: number;
  quantity: number;
}

export async function POST(req: NextRequest) {
  if (!isStoreConfigured() || !isPaymentsConfigured()) {
    return NextResponse.json(
      { error: "The lounge store isn't open yet." },
      { status: 503 },
    );
  }

  let body: { items?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const lines = normalizeLines(body.items);
  if (!lines.length) {
    return NextResponse.json({ error: "Your cart is empty." }, { status: 400 });
  }
  if (lines.length > MAX_LINES) {
    return NextResponse.json(
      { error: "That's a lot of items. Please check out in smaller batches." },
      { status: 400 },
    );
  }

  // Trusted prices, straight from Printful.
  const variants = await getVariantsByIds(lines.map((l) => l.variantId));

  const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = [];
  let currency = "usd";

  for (const line of lines) {
    const v = variants.get(line.variantId);
    if (!v || !v.available || v.price <= 0) {
      return NextResponse.json(
        { error: "One of those items is no longer available. Refresh and try again." },
        { status: 409 },
      );
    }
    currency = v.currency.toLowerCase();
    lineItems.push({
      price_data: {
        currency: v.currency.toLowerCase(),
        unit_amount: Math.round(v.price * 100),
        product_data: {
          name: v.name,
          ...(v.imageUrl ? { images: [v.imageUrl] } : {}),
        },
      },
      quantity: line.quantity,
    });
  }

  const origin =
    req.headers.get("origin") ||
    process.env.APP_URL ||
    "https://www.vegasupnowradio.com";

  const shippingCents = parseInt(process.env.STORE_SHIPPING_FLAT_CENTS || "600", 10);
  const shippingOptions:
    | Stripe.Checkout.SessionCreateParams.ShippingOption[]
    | undefined =
    Number.isFinite(shippingCents) && shippingCents > 0
      ? [
          {
            shipping_rate_data: {
              type: "fixed_amount",
              fixed_amount: { amount: shippingCents, currency },
              display_name: "Shipping",
            },
          },
        ]
      : undefined;

  const stripe = getStripe();
  try {
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      line_items: lineItems,
      shipping_address_collection: { allowed_countries: SHIP_COUNTRIES },
      phone_number_collection: { enabled: true },
      shipping_options: shippingOptions,
      success_url: `${origin}/store/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/store`,
      metadata: {
        // Compact [variantId, qty] pairs for the fulfillment webhook.
        lounge_items: JSON.stringify(lines.map((l) => [l.variantId, l.quantity])),
      },
    });
    return NextResponse.json({ url: session.url });
  } catch (e) {
    console.error("[lounge] checkout session failed", e);
    return NextResponse.json(
      { error: "Could not start checkout. Please try again." },
      { status: 500 },
    );
  }
}

function normalizeLines(raw: unknown): Line[] {
  if (!Array.isArray(raw)) return [];
  const out: Line[] = [];
  for (const r of raw) {
    const variantId = Number((r as Line)?.variantId);
    const quantity = Number((r as Line)?.quantity);
    if (
      Number.isInteger(variantId) &&
      variantId > 0 &&
      Number.isInteger(quantity) &&
      quantity > 0
    ) {
      out.push({ variantId, quantity: Math.min(MAX_QTY, quantity) });
    }
  }
  return out;
}
