const numbers = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(' ')
const words = new Map(numbers.map((word, i) => [word, i]))
for (const [i, word] of ['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'].entries()) {
  words.set(word, 20 + 10 * i)
  for (let j = 1; j < 10; j++) words.set(word + ' ' + numbers[j], 20 + 10 * i + j)
}
words.set('one hundred', 100)
const quantities = new RegExp('\\b(' + [...words.keys()].sort((a, b) => b.length - a.length).join('|') + ')\\b', 'g')

export function normalize(raw: string) {
  return raw.toLowerCase().trim()
    .replace(/(?<=[a-z])[-‐‑‒–—](?=[a-z])/g, ' ')
    .replace(/[’‘]/g, "'")
    .replace(/[,.?!]+(?=\s|$)/g, ' ')
    .replace(/\s+/g, ' ').trim()
    .replace(quantities, word => String(words.get(word)))
}

export function minutes(amount: string, unit: string) {
  return Number(amount) * (unit.startsWith('h') ? 60 : 1)
}
