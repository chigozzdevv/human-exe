import core from '../../../../data/parameters/nkcc2.json' with {type:'json'}
import type { Protein } from './library.ts'

function scaffold(data:typeof core):Protein {
  const position=(i:number)=>data.atoms.slice(i*4,i*4+3).map(n=>data.scale*n)
  const trace=data.ranges.map(([a,b])=>data.ids.flatMap((i,k)=>{
    const r=data.residues[k]
    return r>=a&&r<=b?[position(i)]:[]
  }))
  const atoms:(number|string)[][]=[]
  for(let i=0;i<data.atoms.length/4;i++){
    const p=position(i)
    if(Math.hypot(...p)<11)atoms.push([data.elements[data.atoms[4*i+3]],...p])
  }
  const normal=[0,1,0]
  return {id:data.model,name:data.source,sha256:data.sha256,trace,atoms,count:0,axis:normal,contacts:[],names:[],bonds:[],
    membrane:{normal,source:data.source,offset:0,segments:data.segments.length},link:'https://alphafold.ebi.ac.uk/entry/'+data.source}
}
export const predictions:Record<string,Protein>={[core.model]:scaffold(core)}
