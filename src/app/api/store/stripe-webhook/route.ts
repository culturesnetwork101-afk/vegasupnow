import { NextResponse, type NextRequest } from "next/server";
import type Stripe from "stripe";
import { getStripe, isPaymentsConfigured } from "@/lib/stripe";
import { createOrder, type OrderItem } from "@/lib/printful";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Stripe -> Printful fulfillment hook. On a paid checkout we create the matching
 * Printful order. The shipping address and contact come from Stripe (verified),
 * the line items from the session metadata we set at checkout.
 *
 * Failure policy: a customer has already paid, so we never silently succeed on a
 * failed order. A duplicate delivery is a no-op (Printful external_id = session
 * id). Any other failure logs the full order and returns 500 so Stripe retries;
 * if every retry fails, the paid session is in the logs for manual recovery.
 */

interface Addr {
  line1?: string | null;
  line2?: string | null;
  city?: string | null;
  state?: string | null;
  postal_code?: string | null;
  country?: string | null;
}
interface ShipDetails {
  name?: string | null;
  address?: Addr | null;
}

export async function POST(req: NextRequest) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!isPaymentsConfigured() || !secret) {
    return NextResponse.json({ error: "Not configured" }, { status: 503 });
  }

  const sig = req.headers.get("stripe-signature");
  if (!sig) return NextResponse.json({ error: "No signature" }, { status: 400 });

  const raw = await req.text();
  let event: Stripe.Event;
  try {
    event = getStripe().webhooks.constructEvent(raw, sig, secret);
  } catch (e) {
    console.error("[lounge] bad stripe signature", e);
    return NextResponse.json({ error: "Bad signature" }, { status: 400 });
  }

  if (event.type !== "checkout.session.completed") {
    return NextResponse.json({ received: true });
  }

  const session = event.data.object as Stripe.Checkout.Session & {
    collected_information?: { shipping_details?: ShipDetails | null } | null;
    shipping_details?: ShipDetails | null;
  };

  // Only fulfill genuinely paid sessions.
  if (session.payment_status !== "paid") {
    return NextResponse.json({ received: true });
  }

  const items = parseItems(session.metadata?.lounge_items);
  if (!items.length) {
    console.error("[lounge] paid session has no items", session.id);
    return NextResponse.json({ received: true });
  }

  const ship =
    session.collected_information?.shipping_details ??
    session.shipping_details ??
    null;
  const addr = ship?.address;
  const email = session.customer_details?.email ?? null;
  const name = ship?.name || session.customer_details?.name || "";

  if (!addr?.line1 || !addr.city || !addr.country || !addr.postal_code) {
    // No usable address on a paid order: log everything for manual recovery.
    console.error(
      "[lounge] paid session missing shipping address",
      session.id,
      JSON.stringify({ items, email }),
    );
    return NextResponse.json({ received: true });
  }

  try {
    const order = await createOrder({
      externalId: session.id,
      recipient: {
        name,
        address1: addr.line1,
        address2: addr.line2,
        city: addr.city,
        stateCode: addr.state,
        countryCode: addr.country,
        zip: addr.postal_code,
        email,
        phone: session.customer_details?.phone ?? null,
      },
      items,
    });
    console.log("[lounge] printful order created", order.id, "for", session.id);
    return NextResponse.json({ received: true, orderId: order.id });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    // Printful enforces a unique external_id, so a retried delivery lands here.
    if (/external_id/i.test(msg) || /already exists/i.test(msg)) {
      return NextResponse.json({ received: true, duplicate: true });
    }
    console.error(
      "[lounge] PRINTFUL ORDER FAILED — paid but unfulfilled",
      session.id,
      msg,
      JSON.stringify({ items, name, email }),
    );
    // 500 so Stripe retries; the paid session is in the logs either way.
    return NextResponse.json({ error: "Fulfillment failed" }, { status: 500 });
  }
}

function parseItems(raw: string | undefined): OrderItem[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const items: OrderItem[] = [];
    for (const pair of parsed) {
      const variantId = Number(pair?.[0]);
      const quantity = Number(pair?.[1]);
      if (Number.isInteger(variantId) && variantId > 0 && quantity > 0) {
        items.push({ syncVariantId: variantId, quantity });
      }
    }
    return items;
  } catch {
    return [];
  }
}
