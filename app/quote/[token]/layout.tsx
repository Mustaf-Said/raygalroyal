import type { Metadata } from "next"

// Private quote links must never show up in search engines.
export const metadata: Metadata = {
  title: "Your quote | Raygal Royal",
  robots: { index: false, follow: false },
}

export default function QuoteLayout({ children }: { children: React.ReactNode }) {
  return children
}
