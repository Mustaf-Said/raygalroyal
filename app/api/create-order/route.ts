import { createClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/database.types"

type ProjectOrderInsert = Database["public"]["Tables"]["project_orders"]["Insert"]

const MIN_CUSTOM_AMOUNT = 10
const ALLOWED_PLANS = new Set(["support", "basic", "pro", "enterprise"])
// Orders in these states can no longer be edited from the browser.
const LOCKED_STATUSES = new Set(["paid", "completed", "cancelled", "refunded"])

type CreateOrderBody = {
  id?: unknown
  plan?: unknown
  description?: unknown
  file_url?: unknown
  customer_email?: unknown
  service?: unknown
  language?: unknown
  custom_amount?: unknown
  amount?: unknown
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
  const payload: ProjectOrderInsert = {
    plan,
    description: asText(body.description, 5000),
    file_url: asText(body.file_url, 1000),
    customer_email: asText(body.customer_email, 320),
    service: asText(body.service, 64),
    language: asText(body.language, 8),
    custom_amount: null,
    amount: null,
  }

  if (plan === "support") {
    const amount = Number(body.custom_amount ?? body.amount)

    if (!Number.isFinite(amount) || amount < MIN_CUSTOM_AMOUNT) {
      return Response.json(
        { error: `Invalid custom amount. Minimum is ${MIN_CUSTOM_AMOUNT}.` },
        { status: 400 }
      )
    }

    payload.custom_amount = amount
    payload.amount = amount
    payload.currency = "SEK"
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
      .insert({ ...payload, status: "pending" })
      .select()
      .single()
  }

  const { data, error } = await query

  if (error) {
    const errorMessage = error.message || "Failed to create order"
    const customAmountColumnMissing =
      (error.code === "42703" && errorMessage.toLowerCase().includes("custom_amount")) ||
      errorMessage.toLowerCase().includes("custom_amount")

    if (customAmountColumnMissing) {
      return Response.json(
        {
          error: "Database schema missing project_orders.custom_amount column",
          details: "Run supabase_setup.sql to add custom_amount before using the Support plan.",
          code: error.code,
        },
        { status: 500 }
      )
    }

    console.error("create-order error:", error)
    return Response.json({ error: "Failed to save order" }, { status: 500 })
  }

  return Response.json({ data })
}
