
import { randomBytes } from "crypto"
import Stripe from "stripe"
import { createClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/database.types"
import { translations, type Language } from "@/locales"
import { sendResendEmail } from "@/lib/emails"
import { sendAdminNotification } from "@/lib/email/sendAdminNotification"

export type QuoteRow = Database["public"]["Tables"]["quotes"]["Row"]
export type OrderRow = Database["public"]["Tables"]["project_orders"]["Row"]
export type QuotePart = "deposit" | "balance"

export const QUOTE_CURRENCIES = ["USD", "SEK", "EUR"] as const

export function getServiceSupabase() {
  return createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  )
}

export function getStripe() {
  const key = process.env.STRIPE_SECRET_KEY
  return key ? new Stripe(key) : null
}

export function newAccessToken() {
  return randomBytes(24).toString("hex")
}

/** Splits a total into a 50% deposit and the remaining balance, in whole cents. */
export function splitAmount(total: number) {
  const totalCents = Math.round(total * 100)
  const depositCents = Math.ceil(totalCents / 2)
  return {
    total: totalCents / 100,
    deposit: depositCents / 100,
    balance: (totalCents - depositCents) / 100,
  }
}

export function toCents(amount: number) {
  return Math.round(Number(amount) * 100)
}

export function formatMoney(amount: number, currency: string) {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amount)
  } catch {
    return `${amount} ${currency}`
  }
}

export function siteUrl(req?: Request) {
  const isVercelProduction = process.env.VERCEL_ENV === "production"
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/$/, "")

  // Never send localhost links from the live site, even if the setting is wrong.
  if (configured && !(isVercelProduction && configured.includes("localhost"))) return configured

  // Vercel sets these automatically: the real domain in production, the preview URL otherwise.
  const vercelProduction = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim()
  if (isVercelProduction && vercelProduction) return `https://${vercelProduction}`

  const origin = req?.headers.get("origin")
  if (origin) return origin

  const vercelUrl = process.env.VERCEL_URL?.trim()
  if (vercelUrl) return `https://${vercelUrl}`

  return "http://localhost:3000"
}

export function quoteLink(token: string, req?: Request) {
  return `${siteUrl(req)}/quote/${token}`
}

export function isExpired(quote: Pick<QuoteRow, "expires_at">) {
  return Boolean(quote.expires_at && new Date(quote.expires_at).getTime() < Date.now())
}

/** Which part (if any) the customer can pay right now. */
export function payablePart(quote: QuoteRow): QuotePart | null {
  if (quote.status === "sent" && !isExpired(quote)) return "deposit"
  if (quote.status === "balance_due") return "balance"
  return null
}

const asLanguage = (value: string | null | undefined): Language =>
  value === "so" || value === "ar" ? value : "en"

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")

/** Long links: add invisible break points so email apps (e.g. Outlook) wrap them instead of cutting them off. */
const wrappableUrl = (url: string) =>
  escapeHtml(url)
    .replace(/([/?=&])/g, "$1<wbr>")
    .replace(/([a-f0-9]{16})(?=[a-f0-9])/g, "$1<wbr>")

type CustomerEmailKind = "quote" | "balance" | "deposit" | "paid"

/** Sends a customer email in the order's language. Never throws. */
export async function sendQuoteCustomerEmail(
  kind: CustomerEmailKind,
  quote: QuoteRow,
  order: Pick<OrderRow, "customer_email" | "language" | "id">,
  req?: Request
) {
  if (!order.customer_email) return { ok: false as const }

  const lang = asLanguage(order.language)
  const t = translations[lang].quotePage
  const subject = {
    quote: t.email.quoteSubject,
    balance: t.email.balanceSubject,
    deposit: t.email.depositSubject,
    paid: t.email.paidSubject,
  }[kind]
  const intro = {
    quote: t.email.quoteIntro,
    balance: t.email.balanceIntro,
    deposit: t.email.depositIntro,
    paid: t.email.paidIntro,
  }[kind]

  const rows: [string, string][] = [
    [t.reference, order.id.slice(0, 8).toUpperCase()],
    [t.total, formatMoney(Number(quote.total_amount), quote.currency)],
    [t.deposit, formatMoney(Number(quote.deposit_amount), quote.currency)],
    [t.balance, formatMoney(Number(quote.balance_amount), quote.currency)],
  ]
  if (quote.delivery_days) {
    rows.push([t.delivery, t.deliveryDays.replace("{days}", String(quote.delivery_days))])
  }

  const link = quoteLink(quote.access_token, req)
  const dir = lang === "ar" ? "rtl" : "ltr"
  const html = `
    <div dir="${dir}" style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e5e7eb; border-radius: 12px;">
      <h1 style="color: #2563eb; margin-top: 0;">Raygal Royal</h1>
      <p style="font-size: 16px; color: #111827;">${escapeHtml(intro)}</p>
      <table style="width: 100%; margin: 20px 0; font-size: 15px; border-collapse: collapse;">
        ${rows
          .map(
            ([label, value]) =>
              `<tr><td style="padding: 6px 0; color: #6b7280;">${escapeHtml(label)}</td><td style="padding: 6px 0; font-weight: 700; color: #111827; text-align: ${dir === "rtl" ? "left" : "right"};">${escapeHtml(value)}</td></tr>`
          )
          .join("")}
      </table>
      ${
        quote.scope
          ? `<p style="font-weight: 700; margin-bottom: 4px;">${escapeHtml(t.scope)}</p><p style="white-space: pre-wrap; color: #374151; margin-top: 0;">${escapeHtml(quote.scope)}</p>`
          : ""
      }
      <p style="margin: 28px 0;">
        <a href="${link}" style="display: inline-block; background: #2563eb; color: #ffffff; text-decoration: none; font-weight: 700; padding: 14px 24px; border-radius: 10px;">${escapeHtml(t.email.viewQuote)}</a>
      </p>
      <p style="font-size: 13px; color: #6b7280; word-break: break-all; overflow-wrap: anywhere; word-wrap: break-word;">
        <a href="${link}" style="color: #2563eb; text-decoration: underline;">${wrappableUrl(link)}</a>
      </p>
      <hr style="border: 0; border-top: 1px solid #e5e7eb; margin: 20px 0;" />
      <p style="color: #9ca3af; font-size: 13px;">${escapeHtml(t.email.footer)}</p>
    </div>
  `

  try {
    const result = await sendResendEmail({ to: order.customer_email, subject, html })
    if (!result.ok) console.error(`Quote email (${kind}) not sent:`, result.errorBody)
    return result
  } catch (error) {
    console.error(`Quote email (${kind}) failed:`, error)
    return { ok: false as const }
  }
}

/** Creates a Stripe Checkout session for the part the customer can pay now. */
export async function createQuoteCheckoutSession(quote: QuoteRow, order: OrderRow, req: Request) {
  const stripe = getStripe()
  if (!stripe) throw new Error("Stripe is not configured")

  const part = payablePart(quote)
  if (!part) throw new Error("Nothing to pay for this quote right now")

  const amount = part === "deposit" ? Number(quote.deposit_amount) : Number(quote.balance_amount)
  const ref = order.id.slice(0, 8).toUpperCase()
  const link = quoteLink(quote.access_token, req)

  return stripe.checkout.sessions.create({
    mode: "payment",
    customer_email: order.customer_email ?? undefined,
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: quote.currency.toLowerCase(),
          unit_amount: toCents(amount),
          product_data: {
            name: part === "deposit"
              ? `Raygal Royal project ${ref} – 50% deposit`
              : `Raygal Royal project ${ref} – final 50%`,
          },
        },
      },
    ],
    // No client_reference_id / metadata.orderId on purpose: the older webhook
    // handlers treat those as "fully paid" orders. Quote payments use quote_id.
    metadata: {
      quote_id: quote.id,
      quote_part: part,
      project_order_id: order.id,
    },
    success_url: `${link}?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: link,
  })
}

/**
 * Records a paid quote checkout session. Safe to call more than once
 * (from the webhook and from the customer's return to the quote page).
 * Returns true when this call changed the quote.
 */
export async function recordQuotePayment(session: Stripe.Checkout.Session) {
  const quoteId = session.metadata?.quote_id
  const part = session.metadata?.quote_part as QuotePart | undefined
  if (!quoteId || (part !== "deposit" && part !== "balance")) return false
  if (session.payment_status !== "paid") return false

  const supabase = getServiceSupabase()
  const { data: quote } = await supabase.from("quotes").select("*").eq("id", quoteId).maybeSingle()
  if (!quote) return false

  const expectedCents = toCents(part === "deposit" ? Number(quote.deposit_amount) : Number(quote.balance_amount))
  if (session.amount_total !== expectedCents || session.currency?.toUpperCase() !== quote.currency) {
    console.error("Quote payment amount mismatch", { quoteId, part, expectedCents, got: session.amount_total })
    return false
  }

  const now = new Date().toISOString()
  const fromStatus = part === "deposit" ? "sent" : "balance_due"
  const toStatus = part === "deposit" ? "deposit_paid" : "paid"

  const { data: updated } = await supabase
    .from("quotes")
    .update(
      part === "deposit"
        ? { status: toStatus, deposit_session_id: session.id, deposit_paid_at: now, updated_at: now }
        : { status: toStatus, balance_session_id: session.id, balance_paid_at: now, updated_at: now }
    )
    .eq("id", quoteId)
    .eq("status", fromStatus)
    .select("*")
    .maybeSingle()

  if (!updated) return false // already recorded

  const { data: order } = await supabase
    .from("project_orders")
    .update({
      status: toStatus,
      provider: "stripe",
      payment_id: session.id,
      amount: Number(updated.total_amount),
      currency: updated.currency,
      updated_at: now,
    })
    .eq("id", updated.order_id)
    .select("id, customer_email, language, plan")
    .maybeSingle()

  if (order) {
    await sendQuoteCustomerEmail(part === "deposit" ? "deposit" : "paid", updated, order)
    try {
      await sendAdminNotification({
        type: part === "deposit" ? "quote_deposit_paid" : "quote_paid",
        details: {
          Reference: order.id.slice(0, 8).toUpperCase(),
          Email: order.customer_email ?? "",
          Paid: formatMoney((session.amount_total ?? 0) / 100, updated.currency),
          Total: formatMoney(Number(updated.total_amount), updated.currency),
        },
      })
    } catch (error) {
      console.error("Quote payment admin notification failed:", error)
    }
  }

  return true
}
