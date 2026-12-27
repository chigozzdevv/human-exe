import { Vector3,type BufferGeometry } from 'three'

// Sample peripheral capillary faces within each solid angle of the reference tuft.
export function filtrationSites(geometry:BufferGeometry) {
  const pos=geometry.getAttribute('position')
  const p=new Vector3(),q=new Vector3()
  const samples=new Map<number,Vector3>()
  for(let i=0;i<pos.count;i++) {
    p.fromBufferAttribute(pos,i)
    q.copy(p).normalize()
    if(q.y>.65) continue
    const azimuth=Math.floor(12*(Math.atan2(q.x,q.z)/Math.PI+1))
    const band=Math.floor(5*(1+q.y))
    const id=band*25+azimuth
    const old=samples.get(id)
    if(!old || p.lengthSq()>old.lengthSq()) samples.set(id,p.clone())
  }
  return [...samples.values()]
}
