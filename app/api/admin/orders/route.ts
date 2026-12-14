import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { requireAdminFromRequest } from "@/lib/adminAuth"
import type { Database } from "@/lib/database.types"
import { quoteLink } from "@/lib/quotes/server"

const supabase = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

export async function GET(req: NextRequest) {
  const adminCheck = await requireAdminFromRequest(req)
  if (!adminCheck.ok) {
    return adminCheck.response
  }

  const status = req.nextUrl.searchParams.get("status")
  const provider = req.nextUrl.searchParams.get("provider")

  try {
    let query = supabase
      .from("project_orders")
      .select("id, plan, description, file_url, customer_email, service, language, status, amount, currency, provider, payment_id, budget_range, description, created_at")
      .order("created_at", { ascending: false })

    if (status && status !== "all") {
      query = query.eq("status", status)
    }

    if (provider && provider !== "all") {
      query = query.eq("provider", provider)
    }

    const { data, error } = await query
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    const orders = data ?? []
    const orderIds = orders.map((order) => order.id)
    const quotesByOrder = new Map<string, Record<string, unknown>>()

    if (orderIds.length > 0) {
      const { data: quotes } = await supabase
        .from("quotes")
        .select("id, order_id, status, total_amount, deposit_amount, balance_amount, currency, access_token, expires_at, created_at")
        .in("order_id", orderIds)
        .neq("status", "cancelled")
        .order("created_at", { ascending: false })

      for (const quote of quotes ?? []) {
        if (quotesByOrder.has(quote.order_id)) continue
        const { access_token, ...rest } = quote
        quotesByOrder.set(quote.order_id, { ...rest, link: quoteLink(access_token, req) })
      }
    }

    return NextResponse.json({
      data: orders.map((order) => ({ ...order, quote: quotesByOrder.get(order.id) ?? null })),
    })
  } catch {
    return NextResponse.json({ error: "Failed to fetch orders" }, { status: 500 })
  }
}
