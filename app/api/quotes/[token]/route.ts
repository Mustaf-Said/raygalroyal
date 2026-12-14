import { NextRequest, NextResponse } from "next/server"
import { getServiceSupabase, getStripe, isExpired, payablePart, recordQuotePayment } from "@/lib/quotes/server"

const TOKEN_PATTERN = /^[a-f0-9]{48}$/

/** Customer: read a quote through its secret link. */
export async function GET(req: NextRequest, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params
  if (!TOKEN_PATTERN.test(token)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 })
  }

  const supabase = getServiceSupabase()
  let { data: quote } = await supabase.from("quotes").select("*").eq("access_token", token).maybeSingle()
  if (!quote) return NextResponse.json({ error: "Not found" }, { status: 404 })

  // Back from Stripe: confirm the payment right away (the webhook does the same; both are safe).
  const sessionId = req.nextUrl.searchParams.get("session_id")
  if (sessionId && sessionId.startsWith("cs_")) {
    const stripe = getStripe()
    if (stripe) {
      try {
        const session = await stripe.checkout.sessions.retrieve(sessionId)
        if (session.metadata?.quote_id === quote.id && (await recordQuotePayment(session))) {
          const refreshed = await supabase.from("quotes").select("*").eq("id", quote.id).maybeSingle()
          if (refreshed.data) quote = refreshed.data
        }
      } catch (error) {
        console.error("Quote session check failed:", error)
      }
    }
  }

  const { data: order } = await supabase
    .from("project_orders")
    .select("id, plan, service, description")
    .eq("id", quote.order_id)
    .maybeSingle()

  return NextResponse.json({
    data: {
      reference: quote.order_id.slice(0, 8).toUpperCase(),
      plan: order?.plan ?? null,
      service: order?.service ?? null,
      description: order?.description ?? null,
      totalAmount: Number(quote.total_amount),
      depositAmount: Number(quote.deposit_amount),
      balanceAmount: Number(quote.balance_amount),
      currency: quote.currency,
      scope: quote.scope,
      deliveryDays: quote.delivery_days,
      expiresAt: quote.expires_at,
      status: quote.status,
      expired: quote.status === "sent" && isExpired(quote),
      payable: payablePart(quote),
      depositPaidAt: quote.deposit_paid_at,
      balancePaidAt: quote.balance_paid_at,
    },
  })
}
