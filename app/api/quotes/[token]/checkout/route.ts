import { NextRequest, NextResponse } from "next/server"
import { createQuoteCheckoutSession, getServiceSupabase, payablePart } from "@/lib/quotes/server"

const TOKEN_PATTERN = /^[a-f0-9]{48}$/

/** Customer: start a Stripe payment for the deposit or the final 50%. The amount comes from the database. */
export async function POST(req: NextRequest, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params
  if (!TOKEN_PATTERN.test(token)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 })
  }

  const supabase = getServiceSupabase()
  const { data: quote } = await supabase.from("quotes").select("*").eq("access_token", token).maybeSingle()
  if (!quote) return NextResponse.json({ error: "Not found" }, { status: 404 })

  if (!payablePart(quote)) {
    return NextResponse.json({ error: "Nothing to pay for this quote right now" }, { status: 409 })
  }

  const { data: order } = await supabase.from("project_orders").select("*").eq("id", quote.order_id).maybeSingle()
  if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 })

  try {
    const session = await createQuoteCheckoutSession(quote, order, req)
    return NextResponse.json({ url: session.url })
  } catch (error) {
    console.error("Quote checkout failed:", error)
    return NextResponse.json({ error: "Payment could not be started" }, { status: 500 })
  }
}
