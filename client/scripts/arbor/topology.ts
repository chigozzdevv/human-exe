import { queue } from '../../src/viewer/queue.ts'
import type { Joint } from './contact.ts'
import type { Lineage } from './reference.ts'
import { posterior,territory,type Territory } from './territory.ts'

type Patch=Territory&{
  i:number,tree:Lineage[],branches:number[],radius:number,record:{id:string,reconstructed:boolean}
}
export type Reconstruction={items:Patch[],joints:Joint[]}
export type Parent={
  child:number,parent:number,route:number,full:Joint,light:Joint,match?:string
}

type Pair={a:Joint,b:Joint}
type Choice=Parent&{depth:number,total:number}

function match(a:Patch,b:Patch){
  for(const child of a.tree)for(const root of b.tree){
    if(!child.name||!root.name)continue
    const direct=child.ancestors.indexOf(root.name)
    if(direct>=0)return {cost:direct===0?0:Math.min(.58,.16*direct),source:direct===0&&child.source&&root.source?child.source:undefined}
    if(child.name===root.name)return {cost:.18}
  }
  if(a.label&&b.label&&a.label===b.label)return {cost:.21}
  return {cost:1.13}
}

function downstream(child:Patch,upstream:Patch){
  // The table traces intrahepatic portal branches back from the venous outlet.
  if(child.vein&&/portal vein/i.test(child.label))return false
  return upstream.tree.some(branch=>child.tree.some(source=>source.name&&source.name!==branch.name&&
    branch.ancestors.includes(source.name)&&!source.ancestors.includes(branch.name)))
}

function hepaticSide(name:string) {
  if(/^(anterior|posterior) .*hepatic artery|right hepatic artery/.test(name))return 'right'
  if(/^(medial|lateral) .*hepatic artery|left hepatic artery/.test(name))return 'left'
}

function drainsInto(child:string,parent:string){
  const outlet=child.match(/(?:^|tributary of )((?:left|middle|right) hepatic vein)$/)?.[1]
  if(!outlet)return true
  if(child!==outlet)return parent.endsWith(outlet)
  if(parent===outlet)return true
  // The left and middle veins can merge before their common outlet into the vena cava.
  return outlet!=='right hepatic vein'&&/^(?:left|middle) hepatic vein$/.test(parent)
}

function compatibility(a:Patch,b:Patch) {
  const child=a.label.toLowerCase(),parent=b.label.toLowerCase()
  if(/^(left|right) (anterior choroidal|posterior communicating) artery$/.test(child)&&!/internal carotid artery/.test(parent))return Infinity
  if(child==='basilar artery'&&!/vertebral artery$/.test(parent))return Infinity
  if(/^precommunicating part of .*posterior cerebral artery$/.test(child)&&parent!=='basilar artery')return Infinity
  if(/^postcommunicating part of .*posterior cerebral artery$/.test(child)&&
    parent!==child.replace('postcommunicating','precommunicating'))return Infinity
  if(posterior.test(child)&&parent!=='basilar artery'&&!posterior.test(parent))return Infinity
  if(/^(left|right) thalamo(geniculate|perforating) artery$/.test(child)&&
    !parent.endsWith(child.replace(/thalamo(geniculate|perforating)/,'posterior cerebral')))return Infinity
  if(/^(left|right) superior cerebellar artery$/.test(child)&&parent!=='basilar artery')return Infinity
  if(child==='hemiazygos vein'&&parent!=='azygos vein')return Infinity
  if(child==='azygos vein'&&parent!=='superior vena cava')return Infinity
  if(/^(left|right) lateral circumflex femoral artery$/.test(child)&&/perforating arteries/.test(parent))return Infinity
  if(/^(left|right) inferior epigastric artery$/.test(child)&&!parent.endsWith('external iliac artery'))return Infinity
  if(/(subcostal|middle suprarenal) artery$/.test(child)&&!/aorta/.test(parent))return Infinity
  if(/inferior phrenic artery$/.test(child)&&parent!==child&&!/aorta/.test(parent))return Infinity
  if(child==='inferior phrenic vein'&&parent!==child&&parent!=='left renal vein')return Infinity
  if(/^(left|right) ascending lumbar vein$/.test(child)&&parent!==child.replace('ascending lumbar','common iliac'))return Infinity
  if(/\brenal artery$/.test(child)&&/suprarenal/.test(parent))return Infinity
  if(child==='celiac artery'&&!/aorta/.test(parent))return Infinity
  if(child==='left gastric artery'&&!/celiac artery/.test(parent))return Infinity
  if(/^right gastro-?epiploic artery$/.test(child)&&!parent.endsWith('gastroduodenal artery'))return Infinity
  if(/^right gastro-?epiploic vein$/.test(child)&&parent!=='superior mesenteric vein')return Infinity
  if(/^left gastro-?epiploic vein$/.test(child)&&parent!=='splenic vein')return Infinity
  if(child==='middle colic artery'&&parent!=='superior mesenteric artery')return Infinity
  if(/^(left gastric vein|right gastric vein|hepatic portal vein)$/.test(child)&&parent!=='hepatic portal vein')return Infinity
  if(/hepatic artery/.test(child)&&!/hepatic artery|celiac/.test(parent))return Infinity
  if(/portal vein/.test(child)&&!/portal vein/.test(parent))return Infinity
  if(!/portal vein/.test(child)&&/portal vein/.test(parent)&&parent!=='hepatic portal vein')return Infinity
  if(/(left|right) portal vein/.test(child)&&/(left|right) portal vein/.test(parent)&&child.includes('left')!==parent.includes('left'))return Infinity
  if(!drainsInto(child,parent))return Infinity
  if(hepaticSide(child)&&hepaticSide(parent)&&hepaticSide(child)!==hepaticSide(parent))return Infinity
  if(/hepatic vein/.test(child)&&!/hepatic vein|vena cava/.test(parent))return Infinity
  const side=(s:string)=>s.match(/\b(left|right) (?:coronary|conus) artery/)?.[1]
  if(side(child)&&side(parent)&&side(child)!==side(parent))return 30
  if(/lumbar artery/.test(child)&&/lumbar artery/.test(parent))return 9
  if(/intercostal/.test(child)&&/intercostal/.test(parent))return 5
  if(/superior epigastric/.test(child)&&!/internal thoracic/.test(parent))return 8
  if(/aortic|arch of aorta/.test(child)&&!/aorta/.test(parent))return 14
  return 0
}

function reverse(j:Joint) {
  return {from:j.to,to:j.from,start:j.end,end:j.start,gap:j.gap}
}

export function forest(full:Reconstruction,light:Reconstruction) {
  const {items}=full
  const count=items.length
  if(count!==light.items.length)throw Error('Vascular patch count changed with detail')
  const area=items.map(territory)
  const choices=queue<Choice>((a,b)=>a.child-b.child||a.route-b.route||a.parent-b.parent)
  const selected=new Map<number,Choice>()
  const roots:Pair[]=[]
  const neighbors=items.map((x,i)=>{
    const other=light.items[i]
    if(other.i!==x.i||x.i!==i||x.record.id!==other.record.id||x.key!==other.key||x.vein!==other.vein)throw Error('Mismatched vascular patch '+i)
    return [] as Pair[]
  })
  const broad=new Map(light.joints.map(j=>[j.to+','+j.from,j]))
  for(const a of full.joints){
    const b=broad.get(a.to+','+a.from)
    if(!b)continue
    if(a.to<0)roots.push({a,b})
    else{
      neighbors[a.to].push({a,b})
      neighbors[a.from].push({a:reverse(a),b:reverse(b)})
    }
  }

  function offer({a,b}:Pair,route:number,depth:number,preferred=false){
    const {from:child,to:parent}=a
    if(selected.has(child)||!area[child].includes(route))return
    const source=items[child]
    const d=Math.max(a.gap,b.gap)
    let cost=0,ref:string|undefined
    if(parent<0){
      if(posterior.test(source.label)||source.label==='Basilar artery'||source.label==='Hemiazygos vein')return
      if(/tributary of (left|right|middle) hepatic vein$|^right gastro-?epiploic artery$/i.test(source.label))return
      const anchor=source.branches.includes(route)||light.items[child].branches.includes(route)
      const enclosed=anchor&&source.record.reconstructed
      cost=enclosed||(preferred&&d===0)?0:(anchor?.13:.87)+d
    }else{
      if(source.record.reconstructed)return
      const host=items[parent]
      const penalty=compatibility(source,host)
      if(!Number.isFinite(penalty))return
      for(let i=parent;i>=0;i=selected.get(i)!.parent)if(downstream(source,items[i]))return
      const relation=match(source,host)
      const taper=Math.max(0,Math.min(4,source.radius/host.radius-1.28))
      const across=source.key===host.key||relation.cost===0?0:.53
      cost=penalty+.25+relation.cost*.86+.68*taper+across+d
      ref=relation.source
    }
    choices.push({child,parent,route,full:a,light:b,depth,total:cost+depth*.12,match:ref})
  }

  function connect(needed?:Set<number>){
    const previous=new Map(selected)
    selected.clear()
    for(const pair of roots){
      const route=-1-pair.a.to
      const prefer=needed?.has(route)&&previous.get(pair.a.from)?.route!==route
      offer(pair,route,0,prefer)
    }
    while(choices.heap.length){
      const candidate=choices.pop()!
      const {child,route,depth}=candidate
      if(selected.has(child))continue
      selected.set(child,candidate)
      for(const pair of neighbors[child])offer(pair,route,depth+1)
    }
    return items.filter(x=>!selected.has(x.i))
  }
  let missing=connect()
  if(missing.length){
    const needed=new Set(missing.flatMap(x=>area[x.i]))
    missing=connect(needed)
  }
  if(missing.length)throw Error('Unconnected vascular patches '+missing.map(q=>q.i+' '+q.label).join('; '))
  return [...selected.values()]
}
