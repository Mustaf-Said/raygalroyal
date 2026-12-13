"use client"

import { Suspense, useCallback, useEffect, useState } from "react"
import { useParams, useSearchParams } from "next/navigation"
import { Check, Loader2, Lock, MessageCircle, Clock, CalendarDays } from "lucide-react"
import { useLanguage } from "@/app/components/LanguageProvider"
import { cn } from "@/lib/utils"

const WHATSAPP_NUMBER = "46722889588"

type QuoteData = {
  reference: string
  plan: string | null
  service: string | null
  description: string | null
  totalAmount: number
  depositAmount: number
  balanceAmount: number
  currency: string
  scope: string | null
  deliveryDays: number | null
  expiresAt: string | null
  status: "sent" | "deposit_paid" | "balance_due" | "paid" | "cancelled"
  expired: boolean
  payable: "deposit" | "balance" | null
  depositPaidAt: string | null
  balancePaidAt: string | null
}

const formatMoney = (amount: number, currency: string) => {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amount)
  } catch {
    return `${amount} ${currency}`
  }
}

function QuoteContent() {
  const { token } = useParams<{ token: string }>()
  const searchParams = useSearchParams()
  // Read once: the address bar is cleaned after load, but we still need to know the customer just paid.
  const [sessionId] = useState(() => searchParams.get("session_id"))
  const { t } = useLanguage()
  const q = t.quotePage

  const [quote, setQuote] = useState<QuoteData | null>(null)
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [paying, setPaying] = useState(false)
  const [payError, setPayError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const query = sessionId ? `?session_id=${encodeURIComponent(sessionId)}` : ""
      const response = await fetch(`/api/quotes/${token}${query}`, { cache: "no-store" })
      if (!response.ok) {
        setNotFound(true)
        return
      }
      const json = (await response.json()) as { data: QuoteData }
      setQuote(json.data)
    } catch {
      setNotFound(true)
    } finally {
      setLoading(false)
    }
  }, [token, sessionId])

  useEffect(() => {
    void load()
  }, [load])

  // Remove ?session_id from the address bar once the payment is confirmed.
  useEffect(() => {
    if (quote && sessionId && typeof window !== "undefined") {
      window.history.replaceState(null, "", `/quote/${token}`)
    }
  }, [quote, sessionId, token])

  const pay = async () => {
    setPaying(true)
    setPayError(null)
    try {
      const response = await fetch(`/api/quotes/${token}/checkout`, { method: "POST" })
      const json = (await response.json().catch(() => null)) as { url?: string } | null
      if (!response.ok || !json?.url) {
        setPayError(q.payError)
        setPaying(false)
        return
      }
      window.location.href = json.url
    } catch {
      setPayError(q.payError)
      setPaying(false)
    }
  }

  const whatsappUrl = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(
    q.whatsappMessage.replace("{ref}", quote?.reference ?? "-")
  )}`

  if (loading) {
    return (
      <section className="min-h-[60vh] flex items-center justify-center bg-white dark:bg-gray-950 px-6">
        <div className="flex items-center gap-3 text-gray-500">
          <Loader2 className="w-5 h-5 animate-spin" />
          {sessionId ? q.confirming : q.loading}
        </div>
      </section>
    )
  }

  if (notFound || !quote) {
    return (
      <section className="min-h-[60vh] flex items-center justify-center bg-white dark:bg-gray-950 px-6">
        <div className="max-w-md text-center space-y-6">
          <p className="text-lg text-gray-700 dark:text-gray-300">{q.notFound}</p>
          <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-green-600 text-white font-bold">
            <MessageCircle className="w-5 h-5" />
            {q.questions}
          </a>
        </div>
      </section>
    )
  }

  const planName = quote.plan && quote.plan in t.pricing
    ? (t.pricing[quote.plan as "support" | "basic" | "pro" | "enterprise"] as { name: string }).name
    : quote.plan
  const serviceName = quote.service && quote.service in t.services.items
    ? t.services.items[quote.service as keyof typeof t.services.items].title
    : quote.service
  const depositPaid = Boolean(quote.depositPaidAt)
  const balancePaid = Boolean(quote.balancePaidAt)
  const statusText = quote.status === "cancelled"
    ? q.cancelled
    : quote.expired
      ? q.expired
      : q.status[quote.status]
  const justPaid = Boolean(sessionId)
  const thanksText = justPaid && quote.status === "paid"
    ? q.thanksBalance
    : justPaid && quote.status === "deposit_paid"
      ? q.thanksDeposit
      : null
  const payAmount = quote.payable === "deposit" ? quote.depositAmount : quote.balanceAmount

  return (
    <section className="py-16 md:py-24 bg-white dark:bg-gray-950">
      <div className="max-w-3xl mx-auto px-6 space-y-8">
        <div className="text-center space-y-3">
          <p className="text-sm font-bold text-blue-600 uppercase tracking-widest">
            {q.reference}: <span className="font-mono">{quote.reference}</span>
          </p>
          <h1 className="text-4xl md:text-5xl font-black text-gray-900 dark:text-white">{q.title}</h1>
          <p className={cn(
            "inline-block px-4 py-1.5 rounded-full text-sm font-semibold",
            quote.status === "paid"
              ? "bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-400"
              : quote.status === "cancelled" || quote.expired
                ? "bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-300"
                : "bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300"
          )}>
            {statusText}
          </p>
        </div>

        {thanksText && (
          <div className="flex items-center gap-3 p-5 rounded-2xl bg-green-50 dark:bg-green-900/20 border border-green-100 dark:border-green-900 text-green-800 dark:text-green-300 font-semibold">
            <Check className="w-6 h-6 shrink-0" />
            {thanksText}
          </div>
        )}

        <div className="rounded-3xl border border-gray-100 dark:border-gray-800 bg-gray-50 dark:bg-gray-900 p-6 md:p-8 space-y-6">
          <div className="grid sm:grid-cols-2 gap-4 text-sm">
            {planName && (
              <div>
                <div className="text-gray-500">{q.package}</div>
                <div className="font-bold text-gray-900 dark:text-white">{planName}</div>
              </div>
            )}
            {serviceName && (
              <div>
                <div className="text-gray-500">{q.service}</div>
                <div className="font-bold text-gray-900 dark:text-white">{serviceName}</div>
              </div>
            )}
            {quote.deliveryDays && (
              <div className="flex items-start gap-2">
                <Clock className="w-4 h-4 mt-0.5 text-blue-600" />
                <div>
                  <div className="text-gray-500">{q.delivery}</div>
                  <div className="font-bold text-gray-900 dark:text-white">{q.deliveryDays.replace("{days}", String(quote.deliveryDays))}</div>
                </div>
              </div>
            )}
            {quote.expiresAt && quote.status === "sent" && (
              <div className="flex items-start gap-2">
                <CalendarDays className="w-4 h-4 mt-0.5 text-blue-600" />
                <div>
                  <div className="text-gray-500">{q.validUntil}</div>
                  <div className="font-bold text-gray-900 dark:text-white">{new Date(quote.expiresAt).toLocaleDateString()}</div>
                </div>
              </div>
            )}
          </div>

          {quote.scope && (
            <div>
              <div className="text-sm font-bold text-gray-500 uppercase tracking-wider mb-2">{q.scope}</div>
              <p className="whitespace-pre-wrap text-gray-800 dark:text-gray-200">{quote.scope}</p>
            </div>
          )}

          {quote.description && (
            <details className="text-sm">
              <summary className="cursor-pointer font-semibold text-gray-500">{q.yourRequest}</summary>
              <p className="mt-2 whitespace-pre-wrap text-gray-600 dark:text-gray-400">{quote.description}</p>
            </details>
          )}

          <div className="border-t border-gray-200 dark:border-gray-800 pt-6 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-gray-900 dark:text-white">{q.total}</span>
              <span className="text-2xl font-black text-gray-900 dark:text-white">{formatMoney(quote.totalAmount, quote.currency)}</span>
            </div>
            {[
              { label: q.deposit, amount: quote.depositAmount, paid: depositPaid },
              { label: q.balance, amount: quote.balanceAmount, paid: balancePaid },
            ].map((row) => (
              <div key={row.label} className="flex items-center justify-between text-sm">
                <span className="flex items-center gap-2 text-gray-600 dark:text-gray-400">
                  <span className={cn(
                    "w-5 h-5 rounded-full flex items-center justify-center",
                    row.paid ? "bg-green-600 text-white" : "border-2 border-gray-300 dark:border-gray-700"
                  )}>
                    {row.paid && <Check className="w-3 h-3" />}
                  </span>
                  {row.label}
                </span>
                <span className="font-semibold text-gray-900 dark:text-white">
                  {formatMoney(row.amount, quote.currency)}
                  {row.paid && <span className="ml-2 text-green-600 text-xs font-bold uppercase">{q.paid}</span>}
                </span>
              </div>
            ))}
          </div>
        </div>

        {quote.payable && (
          <div className="space-y-3">
            <button
              onClick={() => void pay()}
              disabled={paying}
              className="w-full py-5 rounded-2xl font-black text-lg text-white flex items-center justify-center gap-3 disabled:opacity-60 transition-all active:scale-[0.99]"
              style={{
                background: "linear-gradient(135deg, #2563eb 0%, #7c3aed 60%, #c026d3 100%)",
                boxShadow: "0 0 30px rgba(99,102,241,0.4)",
              }}
            >
              {paying ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  {q.redirecting}
                </>
              ) : (
                (quote.payable === "deposit" ? q.payDeposit : q.payBalance).replace("{amount}", formatMoney(payAmount, quote.currency))
              )}
            </button>
            {payError && <p className="text-sm text-center text-red-600 dark:text-red-400">{payError}</p>}
            <p className="flex items-center justify-center gap-2 text-xs text-gray-500">
              <Lock className="w-3.5 h-3.5" />
              {q.secureNote}
            </p>
          </div>
        )}

        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="w-full py-4 rounded-2xl border-2 border-green-600 text-green-700 dark:text-green-400 font-bold flex items-center justify-center gap-2 hover:bg-green-50 dark:hover:bg-green-900/20 transition-colors"
        >
          <MessageCircle className="w-5 h-5" />
          {q.questions}
        </a>
      </div>
    </section>
  )
}

export default function QuotePage() {
  return (
    <Suspense fallback={<section className="min-h-[60vh] bg-white dark:bg-gray-950" />}>
      <QuoteContent />
    </Suspense>
  )
}
