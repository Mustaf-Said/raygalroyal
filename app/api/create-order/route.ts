import { createClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/database.types"
import { sendAdminNotification } from "@/lib/email/sendAdminNotification"

type ProjectOrderInsert = Database["public"]["Tables"]["project_orders"]["Insert"]

const ALLOWED_PLANS = new Set(["support", "basic", "pro", "enterprise"])
// Orders in these states can no longer be edited from the browser.
const LOCKED_STATUSES = new Set(["paid", "completed", "cancelled", "refunded", "quote_sent", "deposit_paid", "balance_due"])
const ALLOWED_BUDGETS = new Set(["notSure", "under500", "b500_1500", "b1500_3000", "over3000"])
const PLAN_LABELS: Record<string, string> = {
  support: "Support",
  basic: "Standard",
  pro: "Professional",
  enterprise: "Enterprise",
}
const BUDGET_LABELS: Record<string, string> = {
  notSure: "Not sure yet",
  under500: "Under $500",
  b500_1500: "$500 – $1,500",
  b1500_3000: "$1,500 – $3,000",
  over3000: "$3,000+",
}
// New requests wait for a price agreed in chat (no payment at this point).
const NEW_REQUEST_STATUS = "quote_requested"

type CreateOrderBody = {
  id?: unknown
  plan?: unknown
  description?: unknown
  file_url?: unknown
  customer_email?: unknown
  service?: unknown
  language?: unknown
  budget_range?: unknown
}

const asText = (value: unknown, maxLength: number) =>
  typeof value === "string" ? value.trim().slice(0, maxLength) || null : null

export async function POST(req: Request) {
  let body: CreateOrderBody
  try {
    body = (await req.json()) as CreateOrderBody
  } catch {
    return Response.json({ error: "Invalid request body" }, { status: 400 })
  }

  const supabase = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  )

  const plan = asText(body.plan, 32)
  if (!plan || !ALLOWED_PLANS.has(plan)) {
    return Response.json({ error: "Invalid plan" }, { status: 400 })
  }

  // Only copy fields the customer is allowed to set.
  // status, amount, currency, provider and payment_id are decided by the server.
  const budget = asText(body.budget_range, 32)
  const payload: ProjectOrderInsert = {
    plan,
    description: asText(body.description, 5000),
    file_url: asText(body.file_url, 1000),
    customer_email: asText(body.customer_email, 320),
    service: asText(body.service, 64),
    language: asText(body.language, 8),
    budget_range: budget && ALLOWED_BUDGETS.has(budget) ? budget : null,
  }

  if (!payload.customer_email || !payload.description) {
    return Response.json({ error: "Email and project details are required" }, { status: 400 })
  }

  const orderId = typeof body.id === "string" && body.id.trim().length > 0 ? body.id.trim() : null

  let query
  if (orderId) {
    const { data: existing, error: lookupError } = await supabase
      .from("project_orders")
      .select("id, status")
      .eq("id", orderId)
      .maybeSingle()

    if (lookupError) {
      return Response.json({ error: "Failed to load order" }, { status: 500 })
    }
    if (!existing) {
      return Response.json({ error: "Order not found" }, { status: 404 })
    }
    if (LOCKED_STATUSES.has(existing.status ?? "")) {
      return Response.json({ error: "This order can no longer be changed" }, { status: 409 })
    }

    query = supabase
      .from("project_orders")
      .update(payload)
      .eq("id", orderId)
      .select()
      .single()
  } else {
    query = supabase
      .from("project_orders")
      .insert({ ...payload, status: NEW_REQUEST_STATUS })
      .select()
      .single()
  }

  const { data, error } = await query

  if (error) {
    console.error("create-order error:", error)
    return Response.json({ error: "Failed to save order" }, { status: 500 })
  }

  if (!orderId && data) {
    try {
      await sendAdminNotification({
        type: "quote_request",
        details: {
          Reference: data.id.slice(0, 8).toUpperCase(),
          Package: PLAN_LABELS[data.plan ?? ""] ?? data.plan ?? "",
          Service: data.service ?? "",
          Budget: BUDGET_LABELS[data.budget_range ?? ""] ?? "Not given",
          Email: data.customer_email ?? "",
          Language: data.language ?? "",
          Details: data.description ?? "",
          File: data.file_url ?? "",
        },
      })
    } catch (notifyError) {
      // The request is saved; a failed email must not fail the customer's request.
      console.error("Quote request notification failed:", notifyError)
    }
  }

  return Response.json({ data })
}
