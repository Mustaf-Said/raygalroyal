import { NextRequest, NextResponse } from "next/server"
import { requireAdminFromRequest } from "@/lib/adminAuth"
import { getServiceSupabase, quoteLink, sendQuoteCustomerEmail } from "@/lib/quotes/server"

/** Admin: the project is complete, ask the customer for the final 50%. */
export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const adminCheck = await requireAdminFromRequest(req)
  if (!adminCheck.ok) return adminCheck.response

  const { id } = await context.params
  const supabase = getServiceSupabase()
  const now = new Date().toISOString()

  const { data: quote, error } = await supabase
    .from("quotes")
    .update({ status: "balance_due", updated_at: now })
    .eq("id", id)
    .eq("status", "deposit_paid")
    .select("*")
    .maybeSingle()

  if (error) return NextResponse.json({ error: "Failed to update quote" }, { status: 500 })
  if (!quote) {
    return NextResponse.json({ error: "Only a quote with a paid deposit can request the final payment" }, { status: 409 })
  }

  const { data: order } = await supabase
    .from("project_orders")
    .update({ status: "balance_due", updated_at: now })
    .eq("id", quote.order_id)
    .select("id, customer_email, language")
    .maybeSingle()

  let emailSent = false
  if (order) {
    const result = await sendQuoteCustomerEmail("balance", quote, order, req)
    emailSent = result.ok
  }

  return NextResponse.json({
    data: { id: quote.id, status: quote.status, link: quoteLink(quote.access_token, req), emailSent },
  })
}
