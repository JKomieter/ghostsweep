"use client"

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { ReactNode } from "react"
import { PaywallProvider } from "./upgrade_paywall"

// Going back to a page shows what it had straight away, then checks for changes. Kept in memory only, and
// logging out reloads the page (utils/client-logout), so nothing is left for the next person.
const queryClient = new QueryClient({ defaultOptions: { queries: { gcTime: 30 * 60_000 } } })

export function DashboardProvider({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <PaywallProvider>
        {children}
      </PaywallProvider>
    </QueryClientProvider>
  )
}
