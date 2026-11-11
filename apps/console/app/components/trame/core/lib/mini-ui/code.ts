export type CodeKind = 'keyword' | 'string' | 'number' | 'comment' | 'key' | 'call'
export interface CodeToken {
  text: string
  kind?: CodeKind
}

type Lang = 'js' | 'python' | 'shell' | 'json'
const LANGS: Record<string, Lang> = {
  js: 'js', jsx: 'js', ts: 'js', tsx: 'js', javascript: 'js', typescript: 'js', node: 'js',
  py: 'python', python: 'python',
  sh: 'shell', bash: 'shell', shell: 'shell', zsh: 'shell', console: 'shell', curl: 'shell',
  json: 'json',
}

const words = (s: string) => new Set(s.split(' '))
const KEYWORDS: Record<Lang, Set<string>> = {
  js: words('const let var function return if else for while of in new await async import export from default class extends try catch finally throw typeof instanceof true false null undefined this type interface as switch case break continue yield'),
  python: words('def return if elif else for while in not and or import from as class try except finally raise with lambda yield pass break continue None True False async await is global'),
  shell: words('if then else fi for do done while case esac export in echo'),
  json: words('true false null'),
}

export const langOf = (language?: string): Lang | undefined => (language ? LANGS[language.trim().toLowerCase()] : undefined)

const STRING = /"(?:[^"\\]|\\.)*"?|'(?:[^'\\]|\\.)*'?|`(?:[^`\\]|\\.)*`?/y
const NUMBER = /-?\b\d[\d_]*(?:\.\d+)?(?:e[+-]?\d+)?\b/iy
const IDENT = /[A-Za-z_$][\w$]*/y
const SPACE = /\s+/y

function scan(line: string, lang: Lang): CodeToken[] {
  const out: CodeToken[] = []
  const push = (text: string, kind?: CodeKind) => {
    const last = out[out.length - 1]
    if (!kind && last && !last.kind) last.text += text
    else out.push(kind ? { text, kind } : { text })
  }
  const at = (re: RegExp, i: number) => {
    re.lastIndex = i
    return re.exec(line)?.[0]
  }
  let i = 0
  let first = true
  while (i < line.length) {
    const rest = line.slice(i)
    const space = at(SPACE, i)
    if (space) {
      push(space)
      i += space.length
      continue
    }
    if ((lang === 'js' && rest.startsWith('//')) || ((lang === 'python' || lang === 'shell') && rest.startsWith('#'))) {
      push(rest, 'comment')
      break
    }
    if (lang === 'shell' && first && (rest.startsWith('$ ') || rest.startsWith('> '))) {
      push(rest.slice(0, 1), 'comment')
      i += 1
      continue
    }
    const str = at(STRING, i)
    if (str) {
      const key = lang === 'json' && /^\s*:/.test(line.slice(i + str.length))
      push(str, key ? 'key' : 'string')
      i += str.length
      first = false
      continue
    }
    if (lang === 'shell') {
      const flag = /--?[A-Za-z][\w-]*/y
      const f = at(flag, i)
      if (f && (i === 0 || /\s/.test(line[i - 1]!))) {
        push(f, 'keyword')
        i += f.length
        continue
      }
      const v = at(/\$\{?[A-Za-z_]\w*\}?/y, i)
      if (v) {
        push(v, 'key')
        i += v.length
        continue
      }
    }
    const num = at(NUMBER, i)
    if (num) {
      push(num, 'number')
      i += num.length
      first = false
      continue
    }
    const id = at(IDENT, i)
    if (id) {
      const kind: CodeKind | undefined = KEYWORDS[lang].has(id)
        ? 'keyword'
        : lang === 'shell'
          ? first ? 'call' : undefined
          : lang !== 'json' && /^\s*\(/.test(line.slice(i + id.length))
            ? 'call'
            : undefined
      push(id, kind)
      i += id.length
      first = false
      continue
    }
    push(line[i]!)
    if (lang === 'shell' && line[i] === '|') first = true
    i += 1
  }
  return out
}

export function tokenize(line: string, language?: string): CodeToken[] {
  const lang = langOf(language)
  if (!lang || !line) return [{ text: line }]
  return scan(line, lang)
}
