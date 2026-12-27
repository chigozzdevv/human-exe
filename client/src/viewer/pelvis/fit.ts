import { Box3, Matrix4 } from 'three'
import type { Body } from '#player'
import pelvis from '../../../../data/parameters/pelvis.json' with {type:'json'}

export function pelvicFrame(body:Body) {
  const [a,b,c,x,d,e,f,y,g,h,i,z]=pelvis[body]
  return new Matrix4().set(a,b,c,x/1000,d,e,f,y/1000,g,h,i,z/1000,0,0,0,1)
}

const common=['urethra']
export const pairedDucts=['testis_l','testis_r','epididymis_l','epididymis_r','deferent_l','deferent_r']
const additional={male:['seminal',...pairedDucts],female:['cervix']}
export const pelvicAdditions=(body:Body)=>[...common,...additional[body]]
export const regionalParts=new Set(['uterus','ovary_l','ovary_r','fallopian_tubes','vagina','prostate','bladder',
  ...additional.female,...additional.male,...common])
export const reproductive=new Set(['uterus','cervix','vagina','fallopian_tubes','ovary_r','ovary_l',
  ...additional.male,'prostate','reproductive'])
export const localView=(key?:string|null)=>!!key&&(key==='pelvic'||reproductive.has(key))

export function pelvicBounds(parts:Map<string,Box3>){
  const box=new Box3()
  for(const name of reproductive){
    const part=parts.get(name)
    if(part)box.union(part)
  }
  return box
}
