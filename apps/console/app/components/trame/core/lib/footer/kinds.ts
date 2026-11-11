export const SOCIAL_KINDS = ['instagram', 'facebook', 'tiktok', 'youtube', 'pinterest', 'x', 'threads', 'bluesky', 'linkedin', 'newsletter', 'blog', 'podcast'] as const
export const PAYMENT_KINDS = ['visa', 'mastercard', 'americanexpress', 'cb', 'paypal', 'applepay', 'googlepay', 'klarna', 'transfer', 'cash', 'voucher'] as const
export type SocialKind = (typeof SOCIAL_KINDS)[number]
export type PaymentKind = (typeof PAYMENT_KINDS)[number]
