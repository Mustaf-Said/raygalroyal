"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { clearAdminAuth, getAdminAuthHeaders } from "@/lib/adminClientAuth"
import { getFreelancerAccessToken } from "@/lib/freelancerAuth"

type Order = {
  id: string
  customer_email: string
  plan: string
  service: string
  provider: string
  status: string
  amount: number | null
  payment_id: string | null
  budget_range: string | null
  description: string | null
  currency: string | null
  quote: OrderQuote | null
}

type OrderQuote = {
  id: string
  status: "sent" | "deposit_paid" | "balance_due" | "paid"
  total_amount: number
  deposit_amount: number
  balance_amount: number
  currency: string
  expires_at: string | null
  link: string
}

const QUOTE_STATUS_LABELS: Record<OrderQuote["status"], string> = {
  sent: "Quote sent – waiting for 50% deposit",
  deposit_paid: "Deposit paid – work in progress",
  balance_due: "Final 50% requested",
  paid: "Paid in full",
}

const money = (amount: number, currency: string) => {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(Number(amount))
  } catch {
    return `${amount} ${currency}`
  }
}

const BUDGET_LABELS: Record<string, string> = {
  notSure: "Not sure",
  under500: "< $500",
  b500_1500: "$500–1,500",
  b1500_3000: "$1,500–3,000",
  over3000: "$3,000+",
}

export default function AdminPaymentsPage() {
  const router = useRouter()
  const [loading, setLoading] = useState(true)
  const [orders, setOrders] = useState<Order[]>([])
  const [statusFilter, setStatusFilter] = useState("all")
  const [providerFilter, setProviderFilter] = useState("all")
  const [quoteOrder, setQuoteOrder] = useState<Order | null>(null)
  const [quoteForm, setQuoteForm] = useState({ total: "", currency: "USD", scope: "", deliveryDays: "", validDays: "14" })
  const [quoteSaving, setQuoteSaving] = useState(false)
  const [quoteError, setQuoteError] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ text: string; link?: string } | null>(null)
  const [copiedLink, setCopiedLink] = useState<string | null>(null)
  const [busyQuoteId, setBusyQuoteId] = useState<string | null>(null)

  const getHeaders = useCallback(async () => {
    const headers = getAdminAuthHeaders()
    if (!headers.Authorization) {
      if (getFreelancerAccessToken()) {
        router.push("/freelancer/dashboard")
      } else {
        router.push("/admin/login")
      }
      return null
    }

    const adminCheck = await fetch("/api/freelancers?admin=1", { cache: "no-store", headers })

    if (adminCheck.status === 403) {
      router.push("/freelancer/dashboard")
      return null
    }

    if (!adminCheck.ok) {
      clearAdminAuth()
      router.push("/admin/login")
      return null
    }

    return headers
  }, [router])

  const fetchOrders = useCallback(async () => {
    setLoading(true)
    const headers = await getHeaders()
    if (!headers) {
      return
    }

    try {
      const params = new URLSearchParams({ status: statusFilter, provider: providerFilter })
      const response = await fetch(`/api/admin/orders?${params.toString()}`, {
        cache: "no-store",
        headers,
      })

      const json = (await response.json().catch(() => null)) as { data?: Order[] } | null
      if (!response.ok) {
        throw new Error("Failed to load orders")
      }

      setOrders(json?.data ?? [])
    } catch {
      setOrders([])
    } finally {
      setLoading(false)
    }
  }, [getHeaders, providerFilter, statusFilter])

  useEffect(() => {
    void fetchOrders()
  }, [fetchOrders])

  const openQuoteForm = (order: Order) => {
    setQuoteOrder(order)
    setQuoteError(null)
    setQuoteForm({ total: "", currency: order.currency === "SEK" || order.currency === "EUR" ? order.currency : "USD", scope: "", deliveryDays: "", validDays: "14" })
  }

  const copyLink = async (link: string) => {
    try {
      await navigator.clipboard.writeText(link)
      setCopiedLink(link)
      setTimeout(() => setCopiedLink(null), 2000)
    } catch {
      window.prompt("Copy this link:", link)
    }
  }

  const sendQuote = async () => {
    if (!quoteOrder) return
    const total = Number(quoteForm.total)
    if (!Number.isFinite(total) || total < 10) {
      setQuoteError("Enter the total price (at least 10).")
      return
    }

    setQuoteSaving(true)
    setQuoteError(null)
    const headers = await getHeaders()
    if (!headers) return

    try {
      const response = await fetch("/api/admin/quotes", {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: quoteOrder.id,
          totalAmount: total,
          currency: quoteForm.currency,
          scope: quoteForm.scope,
          deliveryDays: quoteForm.deliveryDays ? Number(quoteForm.deliveryDays) : null,
          validDays: Number(quoteForm.validDays || 14),
        }),
      })
      const json = (await response.json().catch(() => null)) as { data?: { link: string; emailSent: boolean }; error?: string } | null
      if (!response.ok || !json?.data) {
        setQuoteError(json?.error || "Could not send the quote.")
        return
      }

      setNotice({
        text: json.data.emailSent
          ? `Quote sent to ${quoteOrder.customer_email}. You can also share the link on WhatsApp:`
          : "Quote created, but the email could not be sent. Send this link to the customer yourself:",
        link: json.data.link,
      })
      setQuoteOrder(null)
      void fetchOrders()
    } finally {
      setQuoteSaving(false)
    }
  }

  const requestBalance = async (order: Order) => {
    if (!order.quote) return
    const confirmed = window.confirm(
      `Mark this project as complete and ask ${order.customer_email} to pay the final ${money(order.quote.balance_amount, order.quote.currency)}?`
    )
    if (!confirmed) return

    setBusyQuoteId(order.quote.id)
    const headers = await getHeaders()
    if (!headers) return

    try {
      const response = await fetch(`/api/admin/quotes/${order.quote.id}/request-balance`, { method: "POST", headers })
      const json = (await response.json().catch(() => null)) as { data?: { link: string; emailSent: boolean }; error?: string } | null
      if (!response.ok || !json?.data) {
        setNotice({ text: json?.error || "Could not request the final payment." })
        return
      }
      setNotice({
        text: json.data.emailSent
          ? `Final payment requested from ${order.customer_email}. Link:`
          : "Final payment requested, but the email could not be sent. Send this link yourself:",
        link: json.data.link,
      })
      void fetchOrders()
    } finally {
      setBusyQuoteId(null)
    }
  }

  const renderQuoteCell = (order: Order) => {
    const quote = order.quote
    if (!quote) {
      if (order.status === "quote_requested" || order.status === "quote_sent") {
        return (
          <button onClick={() => openQuoteForm(order)} className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700">
            Send quote
          </button>
        )
      }
      return <span className="text-gray-400">-</span>
    }

    return (
      <div className="space-y-1.5 min-w-56">
        <div className="text-sm font-semibold">{money(quote.total_amount, quote.currency)}</div>
        <div className="text-xs text-gray-500">{QUOTE_STATUS_LABELS[quote.status]}</div>
        <div className="flex flex-wrap gap-1.5">
          <button onClick={() => void copyLink(quote.link)} className="px-2.5 py-1 rounded-lg bg-gray-100 dark:bg-gray-800 text-xs font-semibold">
            {copiedLink === quote.link ? "Copied!" : "Copy link"}
          </button>
          {quote.status === "sent" && (
            <button onClick={() => openQuoteForm(order)} className="px-2.5 py-1 rounded-lg bg-gray-100 dark:bg-gray-800 text-xs font-semibold">
              New quote
            </button>
          )}
          {quote.status === "deposit_paid" && (
            <button
              onClick={() => void requestBalance(order)}
              disabled={busyQuoteId === quote.id}
              className="px-2.5 py-1 rounded-lg bg-green-600 text-white text-xs font-semibold disabled:opacity-50"
            >
              {busyQuoteId === quote.id ? "Sending..." : "Request final 50%"}
            </button>
          )}
        </div>
      </div>
    )
  }

  const quoteTotal = Number(quoteForm.total)
  const quoteHalf = Number.isFinite(quoteTotal) && quoteTotal > 0 ? Math.ceil(quoteTotal * 50) / 100 : 0

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950 p-6">
      <div className="max-w-6xl mx-auto bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-3xl p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-6">
          <h1 className="text-3xl font-black text-gray-900 dark:text-white">Payments</h1>
          <Link href="/admin/orders" className="px-4 py-2 rounded-xl bg-gray-200 dark:bg-gray-800 font-semibold">Back to Dashboard</Link>
        </div>

        <div className="flex gap-3 mb-6">
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2 rounded-xl bg-gray-50 dark:bg-gray-800">
            <option value="all">All Statuses</option>
            <option value="quote_requested">Quote requested</option>
            <option value="quote_sent">Quote sent</option>
            <option value="deposit_paid">Deposit paid</option>
            <option value="balance_due">Final 50% requested</option>
            <option value="pending">Pending</option>
            <option value="paid">Paid</option>
            <option value="completed">Completed</option>
            <option value="failed">Failed</option>
          </select>
          <select value={providerFilter} onChange={(e) => setProviderFilter(e.target.value)} className="px-3 py-2 rounded-xl bg-gray-50 dark:bg-gray-800">
            <option value="all">All Providers</option>
            <option value="stripe">Stripe</option>
            <option value="paypal">PayPal</option>
          </select>
        </div>

        {notice && (
          <div className="mb-6 p-4 rounded-2xl bg-blue-50 dark:bg-blue-900/20 border border-blue-100 dark:border-blue-900 text-sm">
            <div className="flex items-start justify-between gap-3">
              <p className="text-gray-800 dark:text-gray-200">{notice.text}</p>
              <button onClick={() => setNotice(null)} className="text-gray-500 font-bold" aria-label="Close">×</button>
            </div>
            {notice.link && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <code className="px-2 py-1 rounded bg-white dark:bg-gray-800 break-all">{notice.link}</code>
                <button onClick={() => void copyLink(notice.link!)} className="px-3 py-1 rounded-lg bg-blue-600 text-white font-semibold">
                  {copiedLink === notice.link ? "Copied!" : "Copy"}
                </button>
              </div>
            )}
          </div>
        )}

        {loading ? (
          <p className="text-gray-500">Loading...</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-gray-100 dark:border-gray-800">
                  <th className="py-3">Customer</th>
                  <th className="py-3">Plan</th>
                  <th className="py-3">Service</th>
                  <th className="py-3">Provider</th>
                  <th className="py-3">Budget</th>
                  <th className="py-3">Amount</th>
                  <th className="py-3">Status</th>
                  <th className="py-3">Quote</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => (
                  <tr key={order.id} className="border-b border-gray-50 dark:border-gray-800/50">
                    <td className="py-3 pr-3 align-top">
                      <div>{order.customer_email}</div>
                      {order.description && (
                        <div className="text-xs text-gray-500 max-w-64 line-clamp-2" title={order.description}>{order.description}</div>
                      )}
                    </td>
                    <td className="py-3">{order.plan}</td>
                    <td className="py-3">{order.service}</td>
                    <td className="py-3 uppercase">{order.provider}</td>
                    <td className="py-3">{order.budget_range ? BUDGET_LABELS[order.budget_range] ?? order.budget_range : "-"}</td>
                    <td className="py-3">{order.amount ? money(order.amount, order.currency || "USD") : "-"}</td>
                    <td className="py-3 capitalize">{order.status?.replace(/_/g, " ")}</td>
                    <td className="py-3 align-top">{renderQuoteCell(order)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {quoteOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50" onClick={() => !quoteSaving && setQuoteOrder(null)}>
          <div className="w-full max-w-lg bg-white dark:bg-gray-900 rounded-3xl p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div>
              <h2 className="text-xl font-black text-gray-900 dark:text-white">Send quote</h2>
              <p className="text-sm text-gray-500">To {quoteOrder.customer_email} · {quoteOrder.plan}</p>
              {quoteOrder.description && (
                <p className="mt-2 text-sm text-gray-600 dark:text-gray-300 whitespace-pre-wrap max-h-28 overflow-auto">{quoteOrder.description}</p>
              )}
            </div>

            <div className="grid grid-cols-3 gap-3">
              <label className="col-span-2 text-sm font-semibold">
                Total price
                <input
                  type="number"
                  min={10}
                  step="0.01"
                  value={quoteForm.total}
                  onChange={(e) => setQuoteForm((f) => ({ ...f, total: e.target.value }))}
                  className="mt-1 w-full px-3 py-2 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700"
                  placeholder="2000"
                />
              </label>
              <label className="text-sm font-semibold">
                Currency
                <select
                  value={quoteForm.currency}
                  onChange={(e) => setQuoteForm((f) => ({ ...f, currency: e.target.value }))}
                  className="mt-1 w-full px-3 py-2 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700"
                >
                  <option value="USD">USD</option>
                  <option value="SEK">SEK</option>
                  <option value="EUR">EUR</option>
                </select>
              </label>
            </div>

            {quoteHalf > 0 && (
              <p className="text-sm text-gray-600 dark:text-gray-300">
                Customer pays <strong>{money(quoteHalf, quoteForm.currency)}</strong> now and{" "}
                <strong>{money(Math.round((quoteTotal - quoteHalf) * 100) / 100, quoteForm.currency)}</strong> on delivery.
              </p>
            )}

            <label className="block text-sm font-semibold">
              What&apos;s included
              <textarea
                value={quoteForm.scope}
                onChange={(e) => setQuoteForm((f) => ({ ...f, scope: e.target.value }))}
                rows={4}
                className="mt-1 w-full px-3 py-2 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700"
                placeholder={"5 pages, contact form, basic SEO\n1 month support"}
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="text-sm font-semibold">
                Delivery (days)
                <input
                  type="number"
                  min={1}
                  value={quoteForm.deliveryDays}
                  onChange={(e) => setQuoteForm((f) => ({ ...f, deliveryDays: e.target.value }))}
                  className="mt-1 w-full px-3 py-2 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700"
                  placeholder="14"
                />
              </label>
              <label className="text-sm font-semibold">
                Quote valid (days)
                <input
                  type="number"
                  min={1}
                  max={90}
                  value={quoteForm.validDays}
                  onChange={(e) => setQuoteForm((f) => ({ ...f, validDays: e.target.value }))}
                  className="mt-1 w-full px-3 py-2 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700"
                />
              </label>
            </div>

            {quoteError && <p className="text-sm text-red-600">{quoteError}</p>}

            <div className="flex justify-end gap-3 pt-2">
              <button onClick={() => setQuoteOrder(null)} disabled={quoteSaving} className="px-4 py-2 rounded-xl bg-gray-100 dark:bg-gray-800 font-semibold">
                Cancel
              </button>
              <button onClick={() => void sendQuote()} disabled={quoteSaving} className="px-4 py-2 rounded-xl bg-blue-600 text-white font-semibold disabled:opacity-50">
                {quoteSaving ? "Sending..." : "Send quote"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
