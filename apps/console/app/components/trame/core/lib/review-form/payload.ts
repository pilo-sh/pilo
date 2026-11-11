export function reviewPayload(fields: Record<string, unknown>, productId: string | number): Record<string, unknown> {
  const out: Record<string, unknown> = { productId, rating: Number(fields.rating), body: String(fields.body ?? '') }
  if (typeof fields.title === 'string' && fields.title.trim()) out.title = fields.title
  const criteria: Record<string, number> = {}
  for (const [key, value] of Object.entries(fields)) {
    const m = /^criteria\[(.+)\]$/.exec(key)
    if (m && value) criteria[m[1]!] = Number(value)
  }
  if (Object.keys(criteria).length) out.criteria = criteria
  if (fields.recommend === 'yes' || fields.recommend === 'no') out.recommend = fields.recommend === 'yes'
  if (typeof fields.name === 'string') out.name = fields.name
  if (typeof fields.email === 'string') out.email = fields.email
  const photos = fields.photos === undefined ? [] : Array.isArray(fields.photos) ? fields.photos : [fields.photos]
  if (photos.length) out.photos = photos
  if ('website' in fields) out.website = fields.website
  return out
}
