export function revision(input:object) {
  const data=JSON.stringify(input)
  let hash=2166136261
  for(let i=0;i<data.length;i++)hash=Math.imul(hash^data.charCodeAt(i),16777619)
  return (hash>>>0).toString(16)
}
