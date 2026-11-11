export const LABELS = {
  'rail.front': ['Face', 'Front'],
  'rail.back': ['Dos', 'Back'],
  'rail.side': ['Côté montré', 'Side shown'],
  'rail.backOf': ['{name}, de dos', '{name}, back'],
  'rail.view': ['Voir la pièce', 'View the piece'],
  'rail.choose': ['Choisir la taille', 'Choose a size'],
  'rail.soldOut': ['Épuisé', 'Sold out'],
  'rail.added': ['Ajouté au panier', 'Added to the cart'],
  'rail.pieces': ['Les pièces', 'The pieces'],
} as const satisfies Record<string, readonly [string, string]>

export function picturesOf(p: { image?: string | null; images?: string[] }): { front: string | null; back: string | null } {
  const all = [p.image, ...(p.images ?? [])].filter((s, i, list): s is string => !!s && list.indexOf(s) === i)
  return { front: all[0] ?? null, back: all[1] ?? null }
}
