import { z } from 'zod'
import { FILTER_OPERATORS } from './lib/filter-builder.ts'

const id = z.union([z.string(), z.number()])
const values = z.record(z.string(), z.unknown())
const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
const hoursRange = z.object({ from: clock, to: clock })

export const SlotsAnswer = z.object({
  days: z.array(
    z.object({
      date: isoDay.describe('the day, YYYY-MM-DD'),
      slots: z.array(z.object({ id: id.describe('the slot’s id, sent back with the booking'), start: z.string().describe('YYYY-MM-DDTHH:mm, the host’s wall-clock time') })),
    }),
  ),
  timezone: z.string().optional().describe('the zone the times are in, in words ("Eastern Time"), when the block has no timezoneNote'),
})
export type SlotsAnswerShape = z.infer<typeof SlotsAnswer>

export const actKinds = {
  'cart.add': z.object({ productId: id, variantId: id.optional(), quantity: z.number().int().min(1) }),
  'form.submit': values.describe('the form’s named fields'),
  subscribe: z.object({ email: z.string(), consent: z.boolean().optional() }),
  'checkout.place': values.describe('the checkout’s named fields'),
  'checkout.quote': z.object({ country: z.string(), shipping: z.string() }),
  'record.save': z.object({
    id: id.optional(),
    data: values.optional().describe('a new record'),
    patch: values.optional().describe('the fields an edit changed'),
    section: z.string().optional(),
    group: z.string().optional(),
    draft: z.boolean().optional(),
  }),
  'board.move': z.object({ id, from: z.string(), to: z.string() }),
  'record.remove': z.object({ id }),
  'record.default': z.object({ id }),
  'record.toggle': z.object({ id, enabled: z.boolean() }),
  'permission.set': z.object({ roleId: z.string(), resourceId: z.string(), permission: z.enum(['read', 'write', 'create', 'delete']), allowed: z.boolean() }),
  'invite.send': z.object({ email: z.string(), roleId: z.string() }),
  'import.run': z.object({ mapping: z.record(z.string(), z.string()), mergeIds: z.array(z.string()) }),
  'selection.submit': z.object({ ids: z.array(id) }),
  'vote.cast': z.object({ id }),
  'feedback.submit': values.describe('the feedback’s fields'),
  'address.choose': z.object({ kind: z.enum(['keep', 'use']), address: values }),
  'checkout.option': z.object({ id: z.string(), note: z.string().optional() }),
  'checkout.details': z.object({ kind: z.string(), enabled: z.boolean(), values }),
  'checkout.pay': z.object({ method: z.string().optional(), plan: z.string().optional(), saveCard: z.boolean().optional() }),
  'checkout.wallet': z.object({ id: z.string() }),
  'checkout.code': z.object({ code: z.string().nullable().describe('null removes the code') }),
  'calendar.layer': z.object({ id: z.string(), visible: z.boolean() }),
  'plan.reschedule': z.object({
    id: z.string(),
    start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe('the first day, ISO'),
    end: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe('the last day, ISO, included'),
  }),
  'view.save': z.object({
    name: z.string().min(1).describe('the view’s name, as typed'),
    conditions: z
      .array(
        z.object({
          field: z.string().describe('a field’s key'),
          operator: z.enum(FILTER_OPERATORS).describe('one of the operators the field’s type offers (parts/filter-builder.ts)'),
          value: z.string().optional().describe('as the form posts it: text, a number as written, a date YYYY-MM-DD, an option’s value; absent when the operator takes none'),
        }),
      )
      .describe('the complete conditions, in order'),
    match: z.enum(['all', 'any']).describe('all: every condition holds; any: at least one'),
  }),
  'domain.verify': z.object({ id: z.string().min(1).describe('the domain’s id: the host checks its DNS records now') }),
  'delivery.retry': z.object({ id: z.string().min(1).describe('the webhook delivery’s id: the host sends that event to the endpoint again now') }),
  'view.columns': z.object({ keys: z.array(z.string().min(1)).min(1).describe('the keys of the columns to show, in the list’s order, the first column always included') }),
  'review.submit': z.object({
    productId: id.describe('the reviewed product’s id, as the block’s product.id'),
    rating: z.number().int().min(1).max(5).describe('the overall stars, 1 to 5'),
    title: z.string().optional().describe('the review’s title, absent when left empty'),
    body: z.string().min(1).describe('the review, in the customer’s words'),
    criteria: z.record(z.string(), z.number().int().min(1).max(5)).optional().describe('the stars per criterion, by the criterion’s key; a criterion left unrated is absent'),
    recommend: z.boolean().optional().describe('whether they would recommend it; absent: not answered'),
    name: z.string().optional().describe('the first name to sign with, when the block asks it'),
    email: z.string().optional().describe('the address to check the review with, when the block asks it; never shown'),
    photos: z.array(z.unknown()).optional().describe('the pictures the customer chose, as File objects'),
  }),
  'order.cancel': z.object({ id: id.describe('the order’s id: the host cancels it if it has not left yet') }),
  'order.reorder': z.object({ id: id.describe('the order’s id: the host puts its products that can still be bought back in the cart') }),
  'hours.save': z.object({
    week: z
      .record(z.enum(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']), z.array(hoursRange))
      .describe('every day of the week, its opening ranges in order; [] when closed'),
    exceptions: z
      .array(z.object({ date: isoDay.describe('the day, YYYY-MM-DD'), label: z.string().optional().describe('why, as typed'), ranges: z.array(hoursRange).describe('the hours that day; [] when closed') }))
      .describe('the dated exceptions, in date order'),
    accepting: z.boolean().optional().describe('the bookings switch, when the block shows one'),
  }),
  'checkout.party': z.object({
    bookingId: id.optional().describe('the booked item’s id, as the block’s booking.id'),
    size: z.number().int().min(1).describe('how many people come'),
    guests: z.array(z.record(z.string(), z.string())).min(1).describe('each guest’s answers by field key, the person who books first'),
  }),
  'options.save': z.object({
    productId: id.optional().describe('the product the groups belong to, as the block’s product.id'),
    groups: z
      .array(
        z.object({
          id: id.optional().describe('the group’s id; absent for a group added in the block'),
          name: z.string().min(1).describe('the group’s name, as typed'),
          choice: z.enum(['single', 'multi']).describe('single: one option; multi: several'),
          min: z.number().int().min(0).describe('the fewest options the buyer picks: 0 when optional'),
          max: z.number().int().min(1).optional().describe('the most the buyer picks: 1 for a single choice; absent: no limit'),
          active: z.boolean().describe('false: kept but not shown to buyers'),
          options: z
            .array(
              z.object({
                id: id.optional().describe('the option’s id; absent for an option added in the block'),
                name: z.string().min(1).describe('the option’s name, as typed'),
                price: z.number().int().describe('what it adds to the price, in cents (negative: less)'),
                available: z.boolean().describe('false: out of stock for now'),
              }),
            )
            .min(1)
            .describe('the options in the order shown'),
        }),
      )
      .describe('every group, in the order the buyer sees them; a group or an option left out was removed'),
  }),
} as const

export const queryKinds = {
  search: { args: z.object({ q: z.string() }), answer: z.object({ items: z.array(values), after: z.union([z.string(), z.number()]).nullish() }) },
  more: { args: z.object({ after: z.union([z.string(), z.number()]) }), answer: z.object({ items: z.array(values), after: z.union([z.string(), z.number()]).nullish() }) },
  'vat.check': { args: z.object({ vat: z.string(), company: z.string() }), answer: z.object({ valid: z.boolean(), name: z.string().optional() }) },
  slots: {
    args: z.object({ from: isoDay.optional().describe('the first day wanted'), to: isoDay.optional().describe('the last day wanted, included') }).describe('both optional: the host picks its default window'),
    answer: SlotsAnswer,
  },
} as const

export type ActKind = keyof typeof actKinds
export type QueryKind = keyof typeof queryKinds
export type ActionKind = ActKind | QueryKind | 'link'

export type PayloadOf<K extends ActKind> = z.infer<(typeof actKinds)[K]>

export const isActKind = (k: string): k is ActKind => k in actKinds
export const isQueryKind = (k: string): k is QueryKind => k in queryKinds
