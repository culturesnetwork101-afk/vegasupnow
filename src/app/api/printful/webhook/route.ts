import { NextResponse, type NextRequest } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Printful -> site status hook. Printful calls this when an order ships, fails,
 * or stock changes. For now it just records the event (visible in the host
 * logs); it's the seam for later customer shipping emails or an order-status
 * page. Configure the URL in Printful, and optionally set PRINTFUL_WEBHOOK_SECRET
 * and append ?secret=... so only Printful's calls are accepted.
 */

export async function POST(req: NextRequest) {
  const secret = process.env.PRINTFUL_WEBHOOK_SECRET;
  if (secret) {
    const provided =
      req.nextUrl.searchParams.get("secret") ||
      req.headers.get("x-printful-secret");
    if (provided !== secret) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  let body: { type?: string; data?: unknown } | null = null;
  try {
    body = (await req.json()) as { type?: string; data?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }

  console.log("[lounge] printful event:", body?.type ?? "unknown");
  return NextResponse.json({ received: true });
}
