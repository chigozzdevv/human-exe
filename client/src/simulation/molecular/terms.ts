const names=new Set([
  'molecule','molecules','molecular level','molecular','molecular detail','molecular view',
  'molecular mechanism','molecular interaction','molecular interactions','molecular structure',
  'chemistry','mechanism','reaction','chemical reaction','atomic detail','atomic level',
])
export function molecularRequest(text:string){
  return names.has(text.replace(/^what(?: happens| is happening|'s happening) at (?:the )?/,''))
}
export function identifyStructure(text:string){
  return /^(?:which|what) (?:molecule|reaction|protein|enzyme|compound|structure|receptor|ion|chemical) (?:is this|am i seeing|am i looking at|is shown|is that)$/.test(text)
}
