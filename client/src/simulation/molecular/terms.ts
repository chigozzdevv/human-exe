export function term(text:string){
  return text.normalize('NFKC').toLowerCase().replace(/[αβγδ]/g,c=>({α:'alpha',β:'beta',γ:'gamma',δ:'delta'})[c]!)
    .replace(/[‐‑‒–—-]/g,' ').replace(/[′’]/g,"'").replace(/\s+/g,' ').trim()
}

const names=new Set([
  'molecule','molecules','molecular level','molecular','molecular detail','molecular view',
  'molecular mechanism','molecular interaction','molecular interactions','molecular structure',
  'chemistry','mechanism','reaction','chemical reaction','atomic detail','atomic level','molecular scale',
  'chemical level','molecular close up','molecular closeup','molecular scene','molecular process',
])
export function molecularRequest(text:string){
  return names.has(text.replace(/^what(?: happens| is happening|'s happening) at (?:the )?/,''))
}
export function identifyStructure(text:string){
  return /^(?:which|what) (?:molecule|reaction|protein|enzyme|compound|structure|receptor|ion|chemical|residue|amino acid) (?:is this|am i seeing|am i looking at|is shown|is that|is highlighted)$/.test(text)
    || /^(?:what(?:'s| is)|why is (?:this|that)) highlighted(?: here)?$/.test(text)
}
