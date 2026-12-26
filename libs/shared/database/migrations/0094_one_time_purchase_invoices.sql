-- Invoices of one-time purchases (#509): off by default, and no seller details yet. Additive: the
-- previous release reads neither column.
ALTER TABLE "billing_settings" ADD COLUMN "one_time_purchase_invoices" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "billing_settings" ADD COLUMN "invoice_issuer" jsonb;