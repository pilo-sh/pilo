export interface SharedFields {
  actions: { change?: string; cancel?: string; updatePayment?: string; downloadAll?: string; invoices?: string; invoice?: string }
  invoices: { id: string | number; number: string; date: string; status: 'paid' | 'open' | 'failed' | 'void'; statusLabel?: string; amount: number; currency?: string }[]
  options: { visibleInvoices?: number }
  payment: { brand: string; last4: string; expires?: string }
  plan: { name: string; description?: string; price: number; interval: string; renewsOn?: string; status?: 'active' | 'trial' | 'past_due' | 'cancelling'; statusLabel?: string; nextInvoice?: number; currency?: string }
}
