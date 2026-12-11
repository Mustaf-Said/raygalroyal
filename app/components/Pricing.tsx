"use client"

import { useState } from "react"
import { motion } from "framer-motion"
import { Check, Sparkles, Zap, Rocket, Gift, Clock, Wallet } from "lucide-react"
import { useLanguage } from "./LanguageProvider"
import { useModals } from "./ModalProvider"
import { cn } from "@/lib/utils"

// The 25% discount toggle is hidden for now. Set to true to show it again
// (and set DISCOUNT_ENABLED=true in Vercel so the server applies the coupon).
const SHOW_DISCOUNT_TOGGLE = false

type PlanKey = "support" | "basic" | "pro" | "enterprise"

const BADGE_ICONS = [Gift, Clock, Wallet]

export default function Pricing() {
  const { t } = useLanguage()
  const { openOrderModal } = useModals()

  const [discountActive, setDiscountActive] = useState(false)

  const plans: { key: PlanKey; icon: typeof Check; popular?: boolean }[] = [
    { key: "support", icon: Check },
    { key: "basic", icon: Zap },
    { key: "pro", icon: Sparkles, popular: true },
    { key: "enterprise", icon: Rocket },
  ]

  const renderCard = (plan: (typeof plans)[number], index: number) => {
    const planText = t.pricing[plan.key] as { name: string; features: readonly string[] }
    const Icon = plan.icon

    return (
      <motion.div
        key={plan.key}
        initial={{ opacity: 0, y: 30 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        transition={{ delay: index * 0.1 }}
        className={cn(
          "relative flex flex-col p-5 rounded-3xl border transition-all duration-500",
          plan.popular
            ? "bg-gray-900 dark:bg-blue-600 border-gray-900 dark:border-blue-600 shadow-2xl scale-105 z-10 text-white"
            : "bg-white dark:bg-gray-900 border-gray-100 dark:border-gray-800 text-gray-900 dark:text-white hover:border-blue-500/50"
        )}
      >
        {plan.popular && (
          <div className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 px-3 py-1 bg-linear-to-r from-blue-400 to-indigo-500 text-white text-xs font-black uppercase tracking-widest rounded-full shadow-lg text-center whitespace-nowrap">
            {t.pricing.mostPopular}
          </div>
        )}

        <div className={cn(
          "w-10 h-10 rounded-xl flex items-center justify-center mb-4",
          plan.popular ? "bg-white/10" : "bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400"
        )}>
          <Icon className="w-5 h-5" />
        </div>

        <h3 className="text-lg font-bold mb-1.5">{planText.name}</h3>

        <div className="min-h-14 mb-5">
          <p className={cn(
            "text-sm font-medium",
            plan.popular ? "text-white/80" : "text-gray-500 dark:text-gray-400"
          )}>
            {t.quote.taglines[plan.key]}
          </p>
          <span className={cn(
            "inline-block mt-2 text-xs font-bold px-2.5 py-1 rounded-full",
            plan.popular ? "bg-white/15 text-white" : "bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400"
          )}>
            {t.quote.priceLabel}
          </span>
          {SHOW_DISCOUNT_TOGGLE && discountActive && plan.key !== "support" && (
            <span className="block w-fit bg-green-500/10 text-green-400 text-xs font-semibold px-2 py-0.5 rounded-full mt-2 animate-fade-in">
              {t.pricing.discount.enterprise_badge}
            </span>
          )}
        </div>

        <div className="space-y-2 mb-5 flex-1">
          {planText.features.map((feature: string) => (
            <div key={feature} className="flex items-start gap-2">
              <div className={cn(
                "mt-0.5 p-0.5 rounded-full shrink-0",
                plan.popular ? "bg-white/20" : "bg-blue-50 dark:bg-blue-900/20"
              )}>
                <Check className={cn("w-3 h-3", plan.popular ? "text-white" : "text-blue-600 dark:text-blue-400")} />
              </div>
              <span className="text-xs font-medium opacity-90">{feature}</span>
            </div>
          ))}
        </div>

        <button
          onClick={() => openOrderModal(null, plan.key)}
          className="w-full py-2.5 rounded-xl font-black text-sm transition-all duration-300 active:scale-95 relative overflow-hidden group cursor-pointer"
          style={plan.popular ? {
            background: "rgba(255,255,255,0.95)",
            color: "#0f0c29",
            boxShadow: "0 0 30px rgba(99,102,241,0.4), inset 0 1px 0 rgba(255,255,255,0.8)",
            border: "1px solid rgba(255,255,255,0.6)",
          } : {
            background: "linear-gradient(135deg, #2563eb 0%, #7c3aed 60%, #c026d3 100%)",
            boxShadow: "0 0 20px rgba(99,102,241,0.5), inset 0 1px 0 rgba(255,255,255,0.15)",
            border: "1px solid rgba(255,255,255,0.15)",
            color: "#fff",
          }}
        >
          <span className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300 rounded-xl"
            style={{
              background: plan.popular
                ? "linear-gradient(135deg, rgba(99,102,241,0.08), rgba(192,38,211,0.05))"
                : "linear-gradient(135deg, rgba(255,255,255,0.2), rgba(255,255,255,0.05))"
            }} />
          <span className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-500 rounded-xl blur-md -z-10"
            style={{ background: "linear-gradient(135deg, #2563eb, #c026d3)" }} />
          <span className="relative z-10 tracking-wide">{t.quote.cta}</span>
        </button>
      </motion.div>
    )
  }

  return (
    <section id="pricing" className="py-20 mb-5 bg-white dark:bg-gray-950 overflow-hidden">
      <div className="max-w-7xl mx-auto px-6">
        <div className="text-center max-w-3xl mx-auto mb-8">
          <motion.h2
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="text-4xl md:text-5xl font-black text-gray-900 dark:text-white mb-6"
          >
            {t.pricing.title}
          </motion.h2>
          <motion.p
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: 0.1 }}
            className="text-xl text-gray-600 dark:text-gray-400"
          >
            {t.pricing.subtitle}
          </motion.p>
        </div>

        {/* Trust badges */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ delay: 0.2 }}
          className="flex flex-wrap items-center justify-center gap-3 mb-16"
        >
          {t.quote.badges.map((badge: string, i: number) => {
            const BadgeIcon = BADGE_ICONS[i] ?? Check
            return (
              <span
                key={badge}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900 text-sm font-semibold text-gray-700 dark:text-gray-300"
              >
                <BadgeIcon className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                {badge}
              </span>
            )
          })}
        </motion.div>

        {/* Discount toggle (hidden while SHOW_DISCOUNT_TOGGLE is false) */}
        {SHOW_DISCOUNT_TOGGLE && (
          <div className="flex items-center justify-center gap-3 -mt-8 mb-16">
            <span className={cn(
              "text-sm font-medium transition-colors duration-200",
              !discountActive ? "text-gray-900 dark:text-white" : "text-gray-500"
            )}>
              {t.pricing.discount.regular_label}
            </span>

            <button
              role="switch"
              aria-checked={discountActive}
              onClick={() => setDiscountActive(v => !v)}
              className={cn(
                "relative w-14 h-7 rounded-full border transition-all duration-300 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer",
                discountActive ? "bg-blue-600 border-blue-600" : "bg-gray-200 dark:bg-gray-800 border-gray-300 dark:border-gray-600"
              )}
            >
              <span className={cn(
                "absolute top-0.5 left-0.5 w-6 h-6 bg-white rounded-full shadow-md transition-transform duration-300",
                discountActive ? "translate-x-7" : "translate-x-0"
              )} />
            </button>

            <span className={cn(
              "text-sm font-medium transition-colors duration-200",
              discountActive ? "text-gray-900 dark:text-white" : "text-gray-500"
            )}>
              {t.pricing.discount.toggle_label}
            </span>

            <span className="bg-blue-600 text-center text-white text-xs font-bold px-3 py-1 rounded-full uppercase tracking-wide animate-pulse">
              {t.pricing.discount.badge}
            </span>
          </div>
        )}

        {/* All 4 cards in one row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {plans.map((plan, index) => renderCard(plan, index))}
        </div>
      </div>
    </section>
  )
}
