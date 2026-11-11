import { z } from 'zod'
import { copy, data, design, media } from './define.ts'

const id = data(z.union([z.string(), z.number()]), 'the record’s id in the tool that answers it')
const cents = z.number().int().describe('an amount in cents')

export const Product = z.object({
  id,
  name: copy('the product’s name'),
  price: cents,
  compareAt: cents.optional().describe('the price before the merchant’s reduction'),
  currency: design('ISO 4217, EUR by default').optional(),
  image: media().nullable().optional().describe('the main picture; null or absent: the product has none yet'),
  images: z.array(media()).optional(),
  alt: copy('what the main picture shows').optional(),
  brand: copy('the brand or maker').optional(),
  category: copy('the product’s category, e.g. "Knitwear"').optional(),
  summary: copy('one short line on the product').optional(),
  badge: copy('a short tag the merchant set ("New", "Handmade")').optional(),
  rating: z.number().min(0).max(5).optional().describe('the average of the shop’s own stored reviews'),
  reviewCount: z.number().int().describe('how many stored reviews the rating averages').optional(),
  available: z.boolean().describe('false: sold out; true or absent: can be bought').optional(),
  stock: z.number().int().optional().describe('the real stock, when the merchant shows it'),
  maxQuantity: z.number().int().min(1).optional().describe('the most one order may hold of it, as the merchant set it (one per customer, a limited run)'),
  options: z.array(z.object({ name: copy('the option’s name, e.g. "Size"'), values: z.array(copy()).describe('its values, e.g. "S", "M", "L"') })).describe('the product’s options and their values, e.g. sizes').optional(),
  highlights: z
    .array(z.object({ label: copy('the property ("Material", "Capacity")'), value: copy('its value, as the merchant states it ("Washed linen", "50 cl")') }))
    .max(4)
    .optional()
    .describe('a few key facts the merchant set, shown on the product’s card'),
})
export type ProductRecord = z.infer<typeof Product>

export const CartLine = z.object({
  id,
  product: Product.pick({ id: true, name: true, image: true, alt: true }).describe('the product on the line'),
  variant: copy('the chosen options, written out ("Navy · 42")').optional(),
  unitPrice: cents,
  compareAt: cents.optional(),
  quantity: z.number().int().min(1).describe('how many, at least 1'),
  maxQuantity: z.number().int().describe('the most the line may hold').optional(),
  note: copy('a line note: a gift, a delivery delay').optional(),
})
export type CartLineRecord = z.infer<typeof CartLine>

export const Totals = z.object({
  subtotal: cents,
  discount: cents.optional(),
  discountLabel: copy('what the discount is, e.g. a code’s name').optional(),
  shipping: cents.nullable().optional().describe('null: computed at the next step'),
  shippingLabel: copy('the delivery method, e.g. "Standard delivery"').optional(),
  fees: cents.optional().describe('fees the shop charges on top (service, handling), when it does'),
  feesLabel: copy('what the fees are ("Service fee")').optional(),
  tax: cents.optional(),
  taxIncluded: z.boolean().describe('true: the prices include tax').optional(),
  total: cents,
  currency: design('ISO 4217, EUR by default').optional(),
})
export type TotalsRecord = z.infer<typeof Totals>

export const Address = z.object({
  name: copy('the recipient’s name'),
  line1: copy('street and number'),
  line2: copy('a second address line: building, floor').optional(),
  postalCode: copy('the postcode'),
  city: copy('the town'),
  country: copy('the country'),
  phone: copy('a phone number for the delivery').optional(),
})
export type AddressRecord = z.infer<typeof Address>

export const LineSummary = z.object({
  id: id.optional(),
  name: copy('the product’s name, as it was ordered'),
  variant: copy('the chosen options, written out ("Navy · 42")').optional(),
  quantity: z.number().int().min(1),
  total: cents.describe('the line’s total in cents (quantity × unit price, after the line’s reduction)'),
  image: media().nullable().optional(),
  alt: copy('what the picture shows').optional(),
})
export type LineSummaryRecord = z.infer<typeof LineSummary>
export const OrderLine = z.union([CartLine, LineSummary])
export type OrderLineRecord = z.infer<typeof OrderLine>
export { lineOf, type LineView } from './lib/lines.ts'

export const OrderStatus = z.enum(['pending', 'paid', 'preparing', 'shipped', 'delivered', 'cancelled', 'returned', 'refunded'])
export const Order = z.object({
  id,
  number: copy('the order’s number as the shop shows it'),
  date: copy('the date as the shop writes it'),
  status: OrderStatus.describe('where the order stands'),
  statusLabel: copy('the status in the shop’s words, instead of the block’s own').optional(),
  lines: z.array(OrderLine).describe('full cart lines, or summaries (name, quantity, total) when the tool keeps only those'),
  totals: Totals.describe('the order’s amounts'),
  shippingAddress: Address.describe('where it is delivered').optional(),
  tracking: z
    .object({
      carrier: copy('who carries it, e.g. "Colissimo"').optional(),
      number: copy('the carrier’s tracking number').optional(),
      url: design('the carrier’s tracking page').optional(),
      events: z.array(z.object({ date: copy('when it happened, as the carrier writes it'), label: copy('what happened, e.g. "Out for delivery"'), place: copy('where it happened').optional(), done: z.boolean().describe('true: this event has happened') })).describe('the carrier’s tracking events').optional(),
    }).describe('the carrier’s tracking, once shipped')
    .optional(),
})
export type OrderRecord = z.infer<typeof Order>
export const DetailedOrder = Order.extend({ lines: z.array(CartLine).describe('the order’s lines, each with its product and unit price') })
export type DetailedOrderRecord = z.infer<typeof DetailedOrder>

export const Review = z.object({
  id,
  author: copy('who wrote the review, as the shop shows it'),
  rating: z.number().min(1).max(5).describe('the stars given, 1 to 5'),
  title: copy('the review’s title').optional(),
  text: copy('the review, in the customer’s words'),
  date: copy('when it was written, as the shop writes it').optional(),
  verified: z.boolean().optional().describe('bought in the shop, as the shop recorded it'),
  images: z.array(media()).optional(),
  reply: copy('the merchant’s reply').optional(),
})
export type ReviewRecord = z.infer<typeof Review>

export const Person = z.object({
  id: id.optional(),
  name: copy('the person’s name'),
  role: copy('their role or job title').optional(),
  company: copy('where they work').optional(),
  avatar: media().optional(),
  url: design('a page about them').optional(),
})
export type PersonRecord = z.infer<typeof Person>

export const Avatar = z.object({ name: copy('the avatar’s name'), alt: copy('who the picture shows'), src: media().optional() })
export type AvatarRecord = z.infer<typeof Avatar>

export const Quote = z.object({ text: copy('the testimonial, in the customer’s own words'), author: Person.describe('who said it'), rating: z.number().min(1).max(5).describe('the stars they gave, 1 to 5').optional(), source: copy('where it was collected, e.g. "Google reviews"').optional() })
export type QuoteRecord = z.infer<typeof Quote>

export const Article = z.object({
  id,
  title: copy('the article’s title'),
  excerpt: copy('a sentence or two from the article').optional(),
  image: media().optional(),
  alt: copy('what the cover picture shows').optional(),
  section: copy('the section it belongs to, e.g. "Guides"').optional(),
  author: Person.describe('who wrote it').optional(),
  date: copy('when it was published, as the site writes it').optional(),
  readingTime: copy('how long it takes to read, e.g. "6 min"').optional(),
})
export type ArticleRecord = z.infer<typeof Article>

export const Category = z.object({ id, name: copy('the category’s name'), image: media().optional(), alt: copy('what the category’s picture shows').optional(), count: z.number().int().describe('how many products it holds').optional(), summary: copy('one short line on the category').optional() })
export type CategoryRecord = z.infer<typeof Category>

export const Row = data(z.record(z.string(), z.unknown()))

export const records = <T extends z.ZodType>(shape: T, description?: string) => data(z.array(shape), description)

export const ScheduleItem = z.object({
  id: data(z.string(), 'the item’s id'),
  parentId: data(z.string(), 'the id of the item it belongs under, if any').optional(),
  label: copy('the item’s name'),
  start: z
    .number()
    .describe('axis coordinate in the same unit as range, e.g. epoch milliseconds or trace milliseconds')
    .optional(),
  end: z.number().describe('axis coordinate where it ends, in the same unit as start').optional(),
  dates: copy('its dates, as the host writes them').optional(),
  baseline: z.object({
    start: z.number().describe('where it started, in the same unit as the item’s start'),
    end: z.number().describe('where it ended, in the same unit as the item’s end'),
    dates: copy('the original schedule in the host’s words').optional(),
  }).refine((r) => r.end >= r.start, { message: 'baseline.end must not precede baseline.start' }).describe('the original schedule, to compare with').optional(),
  progress: z.number().min(0).max(100).describe('how far along it is, 0 to 100').optional(),
  owners: records(Person).describe('who is in charge of it').optional(),
  status: copy('its status, in the host’s words').optional(),
  tone: z.enum(['neutral', 'info', 'success', 'warning', 'danger']).describe('the status colour').optional(),
  detail: copy('one more line about it').optional(),
})
export type ScheduleItemRecord = z.infer<typeof ScheduleItem>

export const PlanOption = z.object({
  id: data(z.string(), 'the option’s id, one per plan and cycle, e.g. "pro-yearly": what a plan change posts as `plan`'),
  cycle: z.enum(['month', 'year']).describe('the billing cycle this price is for: month or year'),
  price: data(cents, 'the price of one cycle in cents (of one unit, when the plan has a unit), as the merchant set it'),
  saving: copy('the saving, only as the merchant states it, e.g. "2 months free"').optional(),
})
export type PlanOptionRecord = z.infer<typeof PlanOption>
export const Plan = z.object({
  id: data(z.string(), 'the plan’s id'),
  name: copy('the plan’s name, e.g. "Pro"'),
  summary: copy('one line on who it is for, e.g. "For small teams shipping every week"').optional(),
  unit: copy('what one price counts beyond the cycle, e.g. "per seat"; absent: a flat price').optional(),
  currency: design('the ISO 4217 code of its prices, e.g. "USD"; the app’s own when absent').optional(),
  options: z.array(PlanOption).min(1).max(2).describe('its prices, one option per billing cycle (monthly, yearly)'),
  features: z.array(copy('one inclusion, e.g. "Unlimited projects"')).optional().describe('what the plan includes, in the merchant’s words; the same words across plans line up in a comparison'),
  limits: z
    .array(z.object({ label: copy('what the limit counts, e.g. "Storage"'), value: copy('the limit as the merchant writes it, e.g. "100 GB", "Unlimited"') }))
    .optional()
    .describe('the quotas the plan sets, by label; the same label across plans makes one comparison row'),
  badge: copy('the merchant’s own mark for this plan, e.g. "Recommended"; never added by the block').optional(),
})
export type PlanRecord = z.infer<typeof Plan>

export const DnsRecord = z.object({
  id,
  type: z.enum(['TXT', 'CNAME', 'A', 'AAAA', 'MX']).describe('the record’s type, as the registrar names it'),
  name: data(z.string(), 'the host name to enter, as the registrar takes it, e.g. "@", "_dmarc" or "send"'),
  value: data(z.string(), 'the value to enter, whole, e.g. "v=spf1 include:mail.example ~all" or "cname.app.example"'),
  priority: z.number().int().min(0).optional().describe('the MX priority to enter, a whole number (lower first); MX records only'),
  ttl: z.number().int().min(0).optional().describe('the time to live to enter, in seconds; absent: the registrar’s default'),
  status: z.enum(['pending', 'verified', 'failed']).optional().describe('the host’s last check of this record: "pending" not seen yet, "verified" found as expected, "failed" found but wrong; absent: not checked'),
  message: copy('the host’s own words on this record’s check, e.g. "Found a different value: v=spf1 -all"').optional(),
})
export type DnsRecordRecord = z.infer<typeof DnsRecord>

export const WebhookDelivery = z.object({
  id,
  event: copy('the event that was sent, as the host names it, e.g. "invoice.paid"'),
  status: z.enum(['succeeded', 'failed', 'pending', 'retrying']).describe('how the delivery stands: "succeeded" the endpoint answered 2xx, "failed" it gave up or the last attempt failed, "pending" not sent yet, "retrying" a later attempt is scheduled'),
  code: z.number().int().min(100).max(599).optional().describe('the HTTP status the endpoint answered, e.g. 500; absent: no answer (a timeout, a refused connection, not sent yet)'),
  at: copy('when it was sent, in the host’s words, e.g. "Mar 4, 10:22:07"'),
  duration: copy('how long the endpoint took to answer, in the host’s words, e.g. "182 ms"').optional(),
  attempt: z.number().int().min(1).optional().describe('which attempt this is, counting from 1'),
  nextRetry: copy('when the host tries again, in its words, e.g. "in 4 minutes"').optional(),
  request: data(z.string(), 'the body that was sent, as the host stored it (usually JSON), shown whole in monospace').optional(),
  response: data(z.string(), 'the body the endpoint answered, as the host stored it, shown whole in monospace').optional(),
})
export type WebhookDeliveryRecord = z.infer<typeof WebhookDelivery>
