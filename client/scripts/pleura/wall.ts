import { readFileSync } from 'node:fs'
import { Manifold } from '../alignment/solid.ts'

export function field(data:Buffer) {
  const [x,y,z]=new Uint32Array(data.buffer,data.byteOffset,3)
  const [ox,oy,oz]=new Float32Array(data.buffer,data.byteOffset+12,3)
  const grid=new Int16Array(data.buffer,data.byteOffset+24)
  if(x*y*z!==grid.length)throw Error('Incomplete pleural volume')
  const stride=x*y
  function sample([a,b,c]:number[]){
    const i=a-ox,j=b-oy,k=c-oz
    if(i<0||j<0||k<0||i>=x-1||j>=y-1||k>=z-1)return -8
    const u=Math.floor(i),v=Math.floor(j),w=Math.floor(k)
    const t=i-u,s=j-v,r=k-w
    const at=w*stride+v*x+u
    const p=(grid[at]*(1-t)+grid[at+1]*t)*(1-s)+(grid[at+x]*(1-t)+grid[at+x+1]*t)*s
    const n=at+stride
    const q=(grid[n]*(1-t)+grid[n+1]*t)*(1-s)+(grid[n+x]*(1-t)+grid[n+x+1]*t)*s
    return (p*(1-r)+q*r)*.001
  }
  const min:[number,number,number]=[ox,oy,oz]
  const max:[number,number,number]=[ox+x-1,oy+y-1,oz+z-1]
  return {sample,bounds:{min,max}}
}

export function lobe(file:string,spacing=2.0,tolerance=.18){
  const {sample,bounds}=field(readFileSync(file))
  const rough=Manifold.levelSet(sample,bounds,spacing,0,.038)
  if(rough.isEmpty()||rough.status()!=='NoError')throw Error('Invalid primary pulmonary surface')
  const [tissue,...fragments]=rough.decompose().sort((a,b)=>b.volume()-a.volume())
  rough.delete()
  let debris=0
  for(const item of fragments){
    debris+=Math.abs(item.volume())
    item.delete()
  }
  const surface=tissue.simplify(tolerance)
  tissue.delete()
  const volume=surface.volume()/1000
  const genus=surface.genus()
  const mesh=surface.getMesh()
  const position=Array.from(mesh.vertProperties,x=>Math.round(x*10000))
  const index=Array.from(mesh.triVerts)
  surface.delete()
  return {position,index,volume,genus,debris}
}
