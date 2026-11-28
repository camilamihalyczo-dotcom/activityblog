// El reconocimiento de voz escribe los números con cifras ("412.50",
// "1,197", "8th", "7:30", "14.3%", "1883"), pero las palabras clave del Voice
// Lab están en palabras ("hundred", "eighth", "thirty", "eighty-three").
// Estas funciones pasan lo reconocido a palabras para poder compararlo.
// Ante la duda se agregan TODAS las formas posibles (ej. 1883 → "one thousand
// eight hundred eighty three" y también "eighteen eighty three").

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']
const SCALES = [
  [1e9, 'billion'],
  [1e6, 'million'],
  [1e3, 'thousand'],
]

function below100(n) {
  if (n < 20) return [ONES[n]]
  const t = TENS[Math.floor(n / 10)]
  return n % 10 ? [t, ONES[n % 10]] : [t]
}

function below1000(n) {
  const out = []
  if (n >= 100) {
    out.push(ONES[Math.floor(n / 100)], 'hundred')
    n %= 100
    if (n) out.push(...below100(n))
    return out
  }
  return below100(n)
}

// 1197 → ["one", "thousand", "one", "hundred", "ninety", "seven"]
export function integerWords(n) {
  if (!Number.isFinite(n) || n < 0) return []
  if (n === 0) return ['zero']
  const out = []
  let rest = Math.floor(n)
  for (const [value, name] of SCALES) {
    if (rest >= value) {
      out.push(...below1000(Math.floor(rest / value)), name)
      rest %= value
    }
  }
  if (rest) out.push(...below1000(rest))
  return out
}

// Forma "de año": 1883 → eighteen eighty three; 1905 → nineteen oh five;
// 2025 → twenty twenty five.
function yearWords(n) {
  if (n < 1100 || n > 2099 || n % 1000 < 10) return []
  const hi = Math.floor(n / 100)
  const lo = n % 100
  if (lo === 0) return [...below100(hi), 'hundred']
  return [...below100(hi), ...(lo < 10 ? ['oh', ONES[lo]] : below100(lo))]
}

const ORDINAL = { one: 'first', two: 'second', three: 'third', five: 'fifth', eight: 'eighth', nine: 'ninth', twelve: 'twelfth' }
function ordinalOf(word) {
  if (ORDINAL[word]) return ORDINAL[word]
  if (word.endsWith('y')) return `${word.slice(0, -1)}ieth`
  return `${word}th`
}

// Una "palabra" reconocida → todas las palabras que puede representar.
export function expandToken(raw) {
  const token = String(raw || '').trim()
  if (!/\d/.test(token)) return [token]
  const words = []
  if (/%/.test(token)) words.push('percent')
  if (/\$/.test(token)) words.push('dollars')
  const core = token.replace(/^[^\d]+/, '').replace(/[^\da-z]+$/i, '')

  // Hora: 7:30 → seven thirty
  let m = core.match(/^(\d{1,2}):(\d{2})$/)
  if (m) {
    words.push(...integerWords(Number(m[1])))
    const min = Number(m[2])
    if (min) words.push(...(min < 10 ? ['oh', ONES[min]] : below100(min)))
    return words
  }
  // Ordinal: 8th → eighth, 21st → twenty first
  m = core.match(/^([\d,]+)(st|nd|rd|th)$/i)
  if (m) {
    const w = integerWords(Number(m[1].replace(/,/g, '')))
    if (w.length) words.push(...w.slice(0, -1), ordinalOf(w[w.length - 1]))
    return words
  }
  // Decimal: 14.3 → fourteen point three; 412.50 → … point five zero y
  // también "four hundred twelve fifty" (así se dicen los precios).
  m = core.match(/^([\d,]+)\.(\d+)$/)
  if (m) {
    const int = Number(m[1].replace(/,/g, ''))
    words.push(...integerWords(int), 'point', ...m[2].split('').map((d) => ONES[Number(d)]))
    words.push(...integerWords(Number(m[2])))
    return words
  }
  // Entero (con o sin comas): 1,197 → one thousand one hundred ninety seven
  m = core.match(/^[\d,]+$/)
  if (m) {
    const n = Number(core.replace(/,/g, ''))
    words.push(...integerWords(n), ...yearWords(n))
    return words
  }
  // Mezcla rara (ej. "19.2M"): se pasan a palabras los números que tenga.
  for (const part of core.match(/\d+/g) || []) words.push(...integerWords(Number(part)))
  return words
}

// Texto reconocido → lista de palabras (con los números pasados a palabras).
export function expandNumbers(text) {
  return String(text || '')
    .split(/\s+/)
    .filter(Boolean)
    .flatMap(expandToken)
}
