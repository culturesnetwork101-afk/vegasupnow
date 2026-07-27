import "server-only";
import Stripe from "stripe";

/**
 * Stripe is what actually charges the customer (a Printful API store never
 * collects payment). Configured by STRIPE_SECRET_KEY; the webhook also needs
 * STRIPE_WEBHOOK_SECRET. Both are entered by the owner in the host environment.
 */

export function isPaymentsConfigured(): boolean {
  return !!process.env.STRIPE_SECRET_KEY;
}

let cached: Stripe | null = null;

export function getStripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("Stripe is not configured");
  if (!cached) cached = new Stripe(key);
  return cached;
}
