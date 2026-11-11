export const isFile = (v: string) => /\.(?:mp4|webm|ogv|mov|m4v)(?:[?#]|$)/i.test(v)
export const embedUrl = (asset: (v: string) => string, v: string) => `${asset(v)}${v.includes('?') ? '&' : '?'}autoplay=1`

export type Reel = { file: boolean; src: string; poster?: string; name: string }

export const reelOf = (asset: (v: string) => string, s: { video: string; poster?: string; name: string }): Reel =>
  isFile(s.video)
    ? { file: true, src: asset(s.video), poster: s.poster ? asset(s.poster) : undefined, name: s.name }
    : { file: false, src: embedUrl(asset, s.video), name: s.name }
