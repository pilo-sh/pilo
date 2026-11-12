export interface Place { name: string; lat: number; lng: number; label?: string }

export interface View { lng: number; lat: number; r: number; cx: number; cy: number; width: number; height: number }

const RAD = Math.PI / 180
const wrap = (lng: number) => ((((lng + 180) % 360) + 360) % 360) - 180

export function facing(places: Place[], centre?: number): { lng: number; lat: number } {
  let x = 0, y = 0, lat = 0
  for (const p of places) { x += Math.cos(p.lng * RAD); y += Math.sin(p.lng * RAD); lat += p.lat }
  const lng = centre ?? (places.length ? Math.atan2(y, x) / RAD : 0)
  return { lng: wrap(lng), lat: places.length ? lat / places.length : 0 }
}

export function project(lat: number, lng: number, v: View) {
  const sl = Math.sin(lat * RAD), cl = Math.cos(lat * RAD)
  const d = (lng - v.lng) * RAD
  const s0 = Math.sin(v.lat * RAD), c0 = Math.cos(v.lat * RAD)
  const cd = Math.cos(d)
  return { x: round(v.cx + v.r * cl * Math.sin(d), 2), y: round(v.cy - v.r * (c0 * sl - s0 * cl * cd), 2), z: round(s0 * sl + c0 * cl * cd, 4) }
}

const round = (n: number, digits: number) => Math.round(n * 10 ** digits) / 10 ** digits

export function dotPaths(v: View): [string, string, string] {
  const pts = landPoints()
  const s0 = Math.sin(v.lat * RAD), c0 = Math.cos(v.lat * RAD)
  const sl0 = Math.sin(v.lng * RAD), cl0 = Math.cos(v.lng * RAD)
  const bands: string[][] = [[], [], []]
  for (let i = 0; i < pts.length; i++) {
    const cd = pts.cosLng[i]! * cl0 + pts.sinLng[i]! * sl0
    const sd = pts.sinLng[i]! * cl0 - pts.cosLng[i]! * sl0
    const sl = pts.sinLat[i]!, cl = pts.cosLat[i]!
    const z = s0 * sl + c0 * cl * cd
    if (z <= 0.04) continue
    const y = v.cy - v.r * (c0 * sl - s0 * cl * cd)
    if (y > v.height + 4) continue
    const x = v.cx + v.r * cl * sd
    bands[z < 0.38 ? 0 : z < 0.72 ? 1 : 2]!.push(`M${Math.round(x)} ${Math.round(y)}h0`)
  }
  return [bands[0]!.join(''), bands[1]!.join(''), bands[2]!.join('')]
}

export interface Pin { x: number; y: number; z: number; places: number[] }

export function pins(places: Place[], v: View, merge: number): Pin[] {
  const out: Pin[] = []
  places.forEach((p, i) => {
    const q = project(p.lat, p.lng, v)
    if (q.z <= 0.06 || q.y > v.height - 6) return
    const near = out.find((o) => Math.hypot(o.x - q.x, o.y - q.y) < merge)
    if (near) near.places.push(i)
    else out.push({ x: q.x, y: q.y, z: q.z, places: [i] })
  })
  return out
}

export function callouts(list: Pin[], v: View, count: number, gap: number) {
  const chosen = list.filter((p) => Math.abs(p.x - v.cx) < v.r * 0.5).slice(0, count)
  const byX = [...chosen].sort((a, b) => a.x - b.x)
  const half = Math.ceil(byX.length / 2)
  const sides = chosen.length === 1 ? [chosen] : [byX.slice(0, byX.length - half), byX.slice(byX.length - half)]
  const top = v.cy - v.r * 0.82, bottom = Math.min(v.height - gap, v.cy + v.r * 0.82)
  return sides.flatMap((col, s) => {
    const side: 'left' | 'right' = chosen.length === 1 || s === 1 ? 'right' : 'left'
    const x = side === 'right'
      ? Math.min(v.cx + v.r * 0.6, Math.max(v.cx + v.r * 0.45, ...col.map((p) => p.x + gap)))
      : Math.max(v.cx - v.r * 0.6, Math.min(v.cx - v.r * 0.45, ...col.map((p) => p.x - gap)))
    const sorted = [...col].sort((a, b) => a.y - b.y)
    const ys: number[] = []
    sorted.forEach((p, k) => ys.push(Math.max(p.y - gap * 0.6, k ? ys[k - 1]! + gap : top)))
    const over = ys.length ? ys[ys.length - 1]! - bottom : 0
    if (over > 0) for (let k = ys.length - 1; k >= 0; k--) ys[k] = Math.max(top, Math.min(ys[k]! - over, k < ys.length - 1 ? ys[k + 1]! - gap : Infinity))
    return sorted.map((pin, k) => ({ pin, x, y: ys[k]!, side }))
  })
}

export const COUNT = 16000

const LAND =
  'AAAAAAAAABAAQkBIAAhJIQshJISEhIAUEBJCAkDAAJk6IQNgYAAMhJEDMjIADsTYgZk5Mkdi7sjMuplpcfEsbu3MprzXNv/6Stvf+zt/f+3t/u2Vv7/+9t732tv5/ztvf+ft/f+dt/v21v7+2lt5eztv9++tvN21t/L3Vsbu31t5Oysn5e+snJ2Xk3J3VmbO3Um5OSMr5+ak7JyR03JzQn7OzUmZOSMv5+aE7Jy70zNzQn7OzInZOTG3Z+bk/Jybk3NzRm7Pzen5OTU35+bk3Jyb03NzSm7Ozem5OTW35+bU3Jybk3Nzak7Pzek5OTUn5+T0nJyb03Nzam7Pzak5OTW35+bUnJybU3Nyam7Ozam5OTWn5+bUnJybUXNzakbOzak5OTGj5ubUnJybUXNyakbNzeg5OTOj5uTEjJqTkXN6akbNyYg5NSOj5+TEjJqREXNqTk7NyYkZNScmZ9SEnJqTE3NqRkzMyYk5NSMmZtSEmJiRE3NqRkzOqQk5NSMmZtSUmJyTE3JqRk7MqAk5MSOmZtSEjJ6RUzJiRkzNiAkZPSOmZvSEmJoREzJ6RkzN6AkZNSOmZNSEmJpREzJqRkzJ6Ak5NSOmZNSEmJLRUzJqTkzJqAkxJaemZNSEmJJRU3JqTkzJqSkxJaem5NSUmJJTUnJqSk3JKSkxJaem5JSUmJJTUGJKSknJKSkxJaek5NSUkpJTUGJKSknJKCklJaekxFSckpJTUGpKSknJKCglJaekxJSUkpJTUEpKSkmJKCklBaek1BSckgJTUEoKSkmpKCklBaeklBSckgJTUkoKSkmpKCklBaamlBSUkkJTUkoKSEmpoSklBaaklBSQmkJBUkoKTEmhqSA1BYaElFSQkkJBQEoqDAkpKSA1hYaklBSQkkJBQGoqDAmpKSAlhYaA1BQQkkJBQGoKCgGpKSAkhYaA1BQQglJBQEoKCwGpISAEhYKA1BQUglJCQGgKCQGpKSAUhYCA0BQWglJCQCgKCQGpKSAEpYCAUBQWAlJCQCgKCQEhICgEpYCAUBQSAlJQQAgKCQEhICQEpICAUBQSAlJAQQgKCQUhISQEpICCUFQSAkJCQQhoCQUhoCQEhISCUFASCkJCQShICQUhqCwEpISCUFASCkJAUQgICQUhoCwUpISCUFASCkJAUQgICQUhoCQUhICCEFASCkJAUSgISQUBoCQUlYCCEFASigJAQSgoQAUBoCQVFYCCAFAQCgJAQSgqQAUBoCAVFICCQFQACgJAQSgqAAWBqAAVBICCUFQACgJAQSgqAAWBqAAVBICiUFQACgJRASgoAAWBqAAVBKACUFQACgJRASoqAAWgqAAVBKICUFAACgJRESooAAWgqAAVFKICUFAACkBRASooBAWgoAgVFKIiUFQECkhRESooBAWkoAgUEIICUFQMCkhBESooBgXkoAgUEIICUFQMCkhBESogBgWkoAgUEIICUFAMCkhBESogBkWkoAgUEIICUECMCkhBESogBAWgoBgVkIIiUECICkhBESggBAWgoBAUkIICUEAMCkBBASggBAWggBAUkKICUEAICkBBASggBAWggBAUgIICUEAICkBBASggBQWggBAUgIIiUEAICkABISgCBQWggBAUgYICUAQKCkABISgKBUWgiBAUgIICUAQKCkARISgABUWgiBQUgCICUBQKCkARISgCBUWgKBQUgCIDUAQKikBRKSgCRUSgKBQUgCICUASKiEBRCCgCRQSgKBQQgaICUASKiEBRKCgCRQSgCBQRgaIQUASKiEBRKCICRUSgCBQRgaIQVASKiEARKCICRQGoCBQRgaJQVASKiFARKCICRQGoCBQRgSJQRASKglARKCICRaGoCBQBoSJQRASKglARKAICRaCICBQBoSJQBASKgBARKAJCRaAICBQBoSJQBASKgBERKAJCRaAICBQBISJQBASKQBERKAJCRaAICBQBIyJQBASKQBEQKAJCRKAICBQBIyBQBISIQBEQKAJGRKAICBQBIiBQBISIQBEQKAJGQKAICBABIiBQAISAQAEQIABEQKAACBGBIiBAAIiAQAEQIAAEQIAACAGBAiAAAAiAAAEQAAAEQIAAEAAAAiAAAAiAAAEQAAAEQIAAEAAAAiAAAAiEAAEgAAAEQgAAEAAAAgAAAAgEAAAgAAAEAAAAEAAAAEAAAAgAAAAgAAAEQAAAEAgAAEAAAACAAAAgEAAAgAAAEAAAAEAgAACAAAAgAAAAgEAAAAAAAEAAAAAAgQAgAAAAgAAAAAAAAEAAAAAAgQAAAAAAgAAAAAAAAEAAAAAAAQAAAAAAgAAAAAACAAAAAAAAAQAAAAAAgAEAAAACAAAAAAAAAQAAAAQAAAAAEAACAAAAAAAAAQAAAAQAAAAAAAAAAAAAAAAAAQAAAAQAAAAAAAACAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAAAAAAACAAACSkRICQgBISUgpISUjJASUFJKSkZpKSkdJaWn9LSWjtPSWlpOS29paT0/p+f1/Jyf1/Nzfl7Pz/v5Pb/v9/f9vN6f3/N7fn/v7//9PQAAAAA='

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

export interface LandPoints { sinLat: Float64Array; cosLat: Float64Array; sinLng: Float64Array; cosLng: Float64Array; length: number }

let cache: LandPoints | undefined

export function landPoints(): LandPoints {
  if (cache) return cache
  const bits: number[] = []
  for (let i = 0; i < LAND.length; i += 4) {
    const n = (B64.indexOf(LAND[i]!) << 18) | (B64.indexOf(LAND[i + 1]!) << 12) | ((B64.indexOf(LAND[i + 2]!) & 63) << 6) | (B64.indexOf(LAND[i + 3]!) & 63)
    bits.push((n >> 16) & 255, (n >> 8) & 255, n & 255)
  }
  const golden = Math.PI * (3 - Math.sqrt(5))
  const idx: number[] = []
  for (let i = 0; i < COUNT; i++) if ((bits[i >> 3]! >> (i & 7)) & 1) idx.push(i)
  const out: LandPoints = { sinLat: new Float64Array(idx.length), cosLat: new Float64Array(idx.length), sinLng: new Float64Array(idx.length), cosLng: new Float64Array(idx.length), length: idx.length }
  idx.forEach((i, k) => {
    const s = 1 - (2 * i + 1) / COUNT
    const lng = (i * golden) % (2 * Math.PI)
    out.sinLat[k] = s
    out.cosLat[k] = Math.sqrt(1 - s * s)
    out.sinLng[k] = Math.sin(lng)
    out.cosLng[k] = Math.cos(lng)
  })
  cache = out
  return out
}
