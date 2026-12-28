import { IcosahedronGeometry, Vector3 } from 'three'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { protein,scene } from '../../simulation/molecular/library.ts'
import { proteinSpace } from './fold.ts'

type Carrier='albumin'|'unloaded'|'oxygenated'
const forms=new Map<Carrier,Vector3[]>()

// Fit a smooth low-resolution envelope to the deposited backbone, in angstroms.
export function envelope(carrier:Carrier,fine:boolean){
  let points=forms.get(carrier)
  if(!points){
    const {pivot,backbone}=proteinSpace(protein(scene(carrier).structure))
    points=backbone.map(p=>p.sub(pivot))
    forms.set(carrier,points)
  }
  const shell=new IcosahedronGeometry(1,fine?4:1)
  shell.deleteAttribute('uv')
  shell.deleteAttribute('normal')
  const g=mergeVertices(shell)
  shell.dispose()
  const pos=g.getAttribute('position'),v=new Vector3()
  for(let i=0;i<pos.count;i++){
    v.fromBufferAttribute(pos,i).normalize()
    let radial=0
    for(const atom of points){
      const along=atom.dot(v)
      if(along<=radial)continue
      const perpendicular=atom.lengthSq()-along*along
      radial=Math.max(radial,along-perpendicular*.047)
    }
    v.multiplyScalar(radial+3.4)
    pos.setXYZ(i,v.x,v.y,v.z)
  }
  g.computeVertexNormals()
  return g
}
