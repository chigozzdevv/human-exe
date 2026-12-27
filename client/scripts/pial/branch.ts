import { Vector3 } from 'three'
import { inlet } from '../../src/viewer/flow/tree.ts'
import { fit } from './fit.ts'

type Tree={branches:number[][],roots:number[],tips:number[]}
export type Site={
  p:Vector3,target:Vector3,children:Site[],vertex:number,
  count:number,r:number,weight:number,adjacent:Site[]
}
export type Segment={a:Site,b:Site,r:number}

function split(tree:Tree,sign:number,venous:boolean,vertices:Vector3[]){
  const center=new Vector3(27*sign,13,-1)
  const scale=venous?.8:.72
  function add(vertex:number,p:Vector3,children:Site[]=[],weight=1){
    const count=children.reduce((n,c)=>n+c.count,0)||1
    const r=scale*Math.cbrt(count/tree.tips.length)
    return {p,target:p.clone(),children,count,r,vertex,weight,adjacent:[]} as Site
  }
  const branches=tree.branches.map(([,vertex])=>{
    const p=vertices[vertex].clone()
    const dir=p.clone().sub(center).normalize()
    p.addScaledVector(dir,venous?-.15:-1.1)
    return add(vertex,p)
  })
  const receipts=new Set(tree.tips)
  for(let j=branches.length-1;j>=0;j--){
    const [parent,vertex]=tree.branches[j]
    const {p,children}=branches[j]
    if(receipts.has(j)&&children.length){
      const copy=p.clone().addScaledVector(p.clone().sub(center).normalize(),venous?-.27:.27)
      children.push(add(vertex,copy,[],1.55))
    }
    if(!children.length&&!receipts.has(j))throw Error('Unserved cortical branch')
    // Resolve crowded sites into successive forks, grouping daughters that leave together.
    while(children.length>2) {
      let first=0,second=1,best=Infinity
      for(let i=1;i<children.length;i++)for(let k=0;k<i;k++){
        const a=children[i].p.clone().sub(p),b=children[k].p.clone().sub(p)
        const angle=a.angleTo(b)
        if(angle<best){first=k;second=i;best=angle}
      }
      const pair=[children.splice(second,1)[0],children.splice(first,1)[0]]
      const midpoint=pair[0].p.clone().lerp(pair[1].p,.5)
      children.push(add(vertex,p.clone().lerp(midpoint,.46),pair,.21))
    }
    const branch=branches[j]=add(vertex,p,children,receipts.has(j)?1.45:.9)
    if(parent>=0)branches[parent].children.push(branch)
  }
  const dock=inlet(sign,venous).p.multiplyScalar(1000)
  const root=add(branches[0].vertex,dock,[branches[0]],0)
  const nodes:Site[]=[],prev:number[]=[]
  function collect(s:Site,parent:number){
    const k=nodes.length
    prev.push(parent)
    nodes.push(s)
    for(const child of s.children)collect(child,k)
  }
  collect(root,-1)
  const index=new Map(nodes.map((s,i)=>[s,i]))
  const roots=tree.roots.map(i=>index.get(branches[i])!)
  const tips=tree.tips.map(i=>{
    const n=branches[i]
    return nodes.find(q=>q.vertex===n.vertex&&!q.children.length)!
  })
  if(tips.some(t=>!t)||new Set(tips).size!==tips.length)throw Error('Invalid pial terminals')
  function encode(){
    const lines=nodes.map(({vertex,p},i)=>[prev[i],vertex,...p.clone().sub(vertices[vertex]).multiplyScalar(1000).toArray().map(Math.round)])
    return {branches:lines,roots,tips:tips.map(t=>index.get(t)!)}
  }
  return {root,nodes,tips,encode}
}

export function cortex(supply:Tree,drain:Tree,sign:number,vertices:Vector3[],reserve:Segment[]){
  const left=split(supply,sign,false,vertices)
  const right=split(drain,sign,true,vertices)
  const paths:Segment[]=[]
  function connect(a:Site,b:Site,r:number){
    paths.push({a,b,r})
    a.adjacent.push(b)
    b.adjacent.push(a)
  }
  const nodes=[...left.nodes,...right.nodes]
  for(const n of nodes)for(const c of n.children)connect(n,c,c.r)
  for(const [k,a] of left.tips.entries())connect(a,right.tips[k],Math.max(a.r,right.tips[k].r))
  fit(nodes,paths,sign,reserve)
  return {supply:left.encode(),drain:right.encode()}
}
