export type Place = {
  id: string
  name: string
  location: string
  description?: string
  photo?: { src: string; alt: string }
  status?: string
  rating?: number
  price?: number
  currency?: string
  priceSuffix?: string
  pin?: { number: number; x: number; y: number }
}
