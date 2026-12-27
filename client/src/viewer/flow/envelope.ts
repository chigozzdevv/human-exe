import { Box3, BufferGeometry, Float32BufferAttribute, Vector3 } from 'three'

type Channel = {a:Vector3,b:Vector3,r:number,end?:number}

export function envelope(links:Channel[],step:number) {
  const b=new Box3()
  let radius=0
  for(const {a,b:end,r,end:last=r} of links) {
    if(!Number.isFinite(a.x+a.y+a.z+end.x+end.y+end.z+r+last) || Math.min(r,last)<step) throw Error('Unresolved channel')
    b.expandByPoint(a)
    b.expandByPoint(end)
    radius=Math.max(radius,r,last)
  }
  b.expandByScalar(radius+step*4)
  const [width,height,depth]=b.getSize(new Vector3()).toArray().map(x=>Math.ceil(x/step)+1)
  const span=width*height
  if(!links.length || step<=0 || !(span*depth<12e6)) throw Error('Invalid tissue grid')
  const n=span*depth
  const field=new Float32Array(n).fill(step*4)
  const {x,y,z}=b.min
  const smooth=step*1.23
  for(const {a,b,r,end=r} of links) {
    const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z
    const scale=1/(dx*dx+dy*dy+dz*dz||1)
    const pad=Math.max(r,end)+smooth
    const left=Math.floor((Math.min(a.x,b.x)-pad-x)/step),right=Math.ceil((Math.max(a.x,b.x)+pad-x)/step)
    const base=Math.floor((Math.min(a.y,b.y)-pad-y)/step),top=Math.ceil((Math.max(a.y,b.y)+pad-y)/step)
    const near=Math.floor((Math.min(a.z,b.z)-pad-z)/step),far=Math.ceil((Math.max(a.z,b.z)+pad-z)/step)
    for(let k=near;k<=far;k++) for(let j=base;j<=top;j++) {
      const row=span*k+width*j
      const v=y+step*j-a.y,w=z+step*k-a.z
      const dot=dy*v+dz*w
      for(let i=left;i<=right;i++) {
        const u=x+step*i-a.x
        const t=Math.max(0,Math.min(1,(u*dx+dot)*scale))
        const d=Math.sqrt((u-t*dx)**2+(v-t*dy)**2+(w-t*dz)**2)-(r+t*(end-r))
        const prior=field[row+i]
        const h=Math.max(0,smooth-Math.abs(d-prior))
        field[row+i]=Math.min(prior,d)-.25*h*h/smooth
      }
    }
  }
  // Resolve diagonal contacts before surface nets would put four faces on one edge.
  const pending:number[]=[]
  function bridge(i:number,a:number,b:number){
    if(field[i+a]<0||field[i+b]<0||field[i+a+b]>=0)return
    const corner=i+(field[i+a]<field[i+b]?a:b)
    field[corner]=-.06*step
    pending.push(corner)
  }
  function connect(i:number){
    for(let u=-1;u<=1;u+=2)for(let v=-1;v<=1;v+=2){
      bridge(i,u,width*v)
      bridge(i,u,span*v)
      bridge(i,width*u,span*v)
    }
  }
  for(let i=0;i<n;i++)if(field[i]<0)connect(i)
  for(const i of pending)connect(i)
  const vertex=new Int32Array(n),coords:number[]=[],indices:number[]=[]
  const corners=[0,1,width,width+1,span,span+1,span+width,span+width+1]
  const axes=[1,width,span]
  // Neighbouring channels share the same boundary vertices where they merge.
  for(let k=0;k<depth-1;k++) for(let j=0;j<height-1;j++) for(let i=0;i<width-1;i++) {
    const at=span*k+width*j+i
    const inside=field[at]<0
    if((field[at+1]<0)===inside && (field[at+width]<0)===inside && (field[at+width+1]<0)===inside &&
      (field[at+span]<0)===inside && (field[at+span+1]<0)===inside && (field[at+span+width]<0)===inside && (field[at+span+width+1]<0)===inside) continue
    let u=0,v=0,w=0,count=0
    for(let l=0;l<7;l++) {
      const offset=at+corners[l]
      const start=field[offset]
      for(let axis=0;axis<3;axis++) {
        if(l&(1<<axis)) continue
        const end=field[offset+axes[axis]]
        if((end<0)===(start<0)) continue
        const t=start/(start-end)
        u+=axis===0?t:l&1
        v+=axis===1?t:(l>>1)&1
        w+=axis===2?t:(l>>2)&1
        count++
      }
    }
    const here=vertex[at]=coords.length/3
    coords.push(x+(i+u/count)*step,y+(j+v/count)*step,z+(k+w/count)*step)
    for(let d=0;d<3;d++) {
      if(inside===(field[at+axes[d]]<0)) continue
      const a=axes[(d+(inside?1:2))%3],b=axes[(d+(inside?2:1))%3]
      const p=vertex[at-a],q=vertex[at-a-b],s=vertex[at-b]
      indices.push(here,p,q,here,q,s)
    }
  }
  const mesh=new BufferGeometry()
  mesh.setAttribute('position',new Float32BufferAttribute(coords,3))
  mesh.setIndex(indices)
  mesh.computeVertexNormals()
  return mesh
}
