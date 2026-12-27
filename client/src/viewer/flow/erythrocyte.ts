import { LatheGeometry, Vector2 } from 'three'

export function erythrocyte(detail=28) {
  const profile = Array.from({length: detail+1}, (_,i) => {
    const a = i*Math.PI/detail, r = Math.sin(a)
    return new Vector2(3.8*r, -Math.cos(a)*(.46+2.3*r*r))
  })
  return new LatheGeometry(profile,detail-4)
}
