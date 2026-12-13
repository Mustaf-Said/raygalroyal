import { NextRequest, NextResponse } from "next/server"
import { requireAdminFromRequest } from "@/lib/adminAuth"
import {
  QUOTE_CURRENCIES,
  getServiceSupabase,
  newAccessToken,
  quoteLink,
  sendQuoteCustomerEmail,
  splitAmount,
} from "@/lib/quotes/server"

type CreateQuoteBody = {
  orderId?: unknown
  totalAmount?: unknown
  currency?: unknown
  scope?: unknown
  deliveryDays?: unknown
  validDays?: unknown
}

const MIN_TOTAL = 10
const MAX_TOTAL = 1_000_000

/** Admin: create (or replace) the quote for a request and email the customer. */
export async function POST(req: NextRequest) {
  const adminCheck = await requireAdminFromRequest(req)
  if (!adminCheck.ok) return adminCheck.response

  let body: CreateQuoteBody
  try {
    body = (await req.json()) as CreateQuoteBody
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 })
  }

  const orderId = typeof body.orderId === "string" ? body.orderId.trim() : ""
  const total = Number(body.totalAmount)
  const currency = typeof body.currency === "string" ? body.currency.toUpperCase() : "USD"
  const scope = typeof body.scope === "string" ? body.scope.trim().slice(0, 4000) || null : null
  const deliveryDays = body.deliveryDays ? Math.round(Number(body.deliveryDays)) : null
  const validDays = body.validDays ? Math.round(Number(body.validDays)) : 14

  if (!orderId) return NextResponse.json({ error: "Missing order" }, { status: 400 })
  if (!Number.isFinite(total) || total < MIN_TOTAL || total > MAX_TOTAL) {
    return NextResponse.json({ error: `Total must be between ${MIN_TOTAL} and ${MAX_TOTAL}` }, { status: 400 })
  }
  if (!(QUOTE_CURRENCIES as readonly string[]).includes(currency)) {
    return NextResponse.json({ error: "Unsupported currency" }, { status: 400 })
  }
  if (deliveryDays !== null && (!Number.isFinite(deliveryDays) || deliveryDays < 1 || deliveryDays > 365)) {
    return NextResponse.json({ error: "Delivery days must be between 1 and 365" }, { status: 400 })
  }
  if (!Number.isFinite(validDays) || validDays < 1 || validDays > 90) {
    return NextResponse.json({ error: "Valid days must be between 1 and 90" }, { status: 400 })
  }

  const supabase = getServiceSupabase()

  const { data: order, error: orderError } = await supabase
    .from("project_orders")
    .select("*")
    .eq("id", orderId)
    .maybeSingle()
  if (orderError) return NextResponse.json({ error: "Failed to load order" }, { status: 500 })
  if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 })

  const { data: existing } = await supabase
    .from("quotes")
    .select("id, status")
    .eq("order_id", orderId)
    .neq("status", "cancelled")

  if ((existing ?? []).some((q) => q.status !== "sent")) {
    return NextResponse.json(
      { error: "The customer already paid for a quote on this order. It can't be replaced." },
      { status: 409 }
    )
  }

  // A new quote replaces an unpaid one (the old link stops working).
  if (existing && existing.length > 0) {
    await supabase
      .from("quotes")
      .update({ status: "cancelled", updated_at: new Date().toISOString() })
      .eq("order_id", orderId)
      .eq("status", "sent")
  }

  const amounts = splitAmount(total)
  const expiresAt = new Date(Date.now() + validDays * 24 * 60 * 60 * 1000).toISOString()

  const { data: quote, error: quoteError } = await supabase
    .from("quotes")
    .insert({
      order_id: orderId,
      access_token: newAccessToken(),
      total_amount: amounts.total,
      deposit_amount: amounts.deposit,
      balance_amount: amounts.balance,
      currency,
      scope,
      delivery_days: deliveryDays,
      expires_at: expiresAt,
      status: "sent",
    })
    .select("*")
    .single()

  if (quoteError || !quote) {
    console.error("Create quote failed:", quoteError)
    return NextResponse.json({ error: "Failed to create quote" }, { status: 500 })
  }

  await supabase
    .from("project_orders")
    .update({
      status: "quote_sent",
      amount: amounts.total,
      currency,
      updated_at: new Date().toISOString(),
    })
    .eq("id", orderId)

  const emailResult = await sendQuoteCustomerEmail("quote", quote, order, req)

  return NextResponse.json({
    data: {
      id: quote.id,
      status: quote.status,
      link: quoteLink(quote.access_token, req),
      emailSent: emailResult.ok,
    },
  })
}
