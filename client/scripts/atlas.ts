import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { compress } from './columns.ts'
import { splitSurfaces } from './surfaces.ts'
import { airwayPack } from './alignment/airways.ts'
import { packCortex } from './pial/pack.ts'
import { aligned } from './alignment/pack.ts'
import { corpuscle } from './renal/corpuscle.ts'
import { fittedTract } from './tract.ts'
import sources from '../../studio/assets/atlas/manifest.json' with { type: 'json' }

import details from '../../studio/assets/interiors/manifest.json' with { type: 'json' }

let reference:ReturnType<typeof corpuscle>|undefined

export async function packAtlas(group:'atlas'|'interiors',folder:string) {
  const digest = (data: Buffer) => createHash('sha256').update(data).digest('hex')
  const filter=readFileSync('../studio/assets/interiors/glomerulus.glb')
  if(digest(filter)!==details.glomerulus)throw Error('Source changed for glomerulus')
  const renal=await (reference??=corpuscle(filter))
  const contents = Object.fromEntries(await Promise.all(Object.entries(group==='atlas' ? sources : details).map(async ([id, expected]) => {
    const raw = readFileSync('../studio/assets/' + group + '/' + id + (id==='tract'?'.vtk':id==='kidney'||id==='cortex'?'.vol':'.glb'))
    if (digest(raw) !== expected) throw Error('Source changed for ' + id)
    const content=id.startsWith('renal-')?await renal.pack(raw):id==='brain'?await packCortex(raw):id==='tract'?fittedTract(raw):id.startsWith('chest-')?await airwayPack(raw,id.slice(6)):
      /^(overview|anatomy)-/.test(id)?aligned(raw,id,expected,{renal}):raw
    return [id,content] as const
  })))
  const payloads: Record<string,Buffer> = {}
  for (const [id, content] of Object.entries(contents)) {
    writeFileSync('assets/' + id + '.bin.gz', gzipSync(content, { level: 6 }))
    if (/^(overview|anatomy)-/.test(id)) {
      const { core, muscles } = splitSurfaces(content)
      payloads[id] = core
      payloads['layers-' + id] = muscles
    } else payloads[id] = content
  }
  const atlas=Object.fromEntries(Object.entries(payloads).map(([id,content])=>{
    const original = gzipSync(content, { level: 6 })
    const base=id.startsWith('anatomy-')?payloads[id.replace('anatomy-','overview-')]:
      id.startsWith('layers-')?payloads[id.slice(7)]:undefined
    const {buffer,columns,shared}=compress(content,original,base)
    const sha256=digest(buffer)
    writeFileSync(folder+'/'+id+'.'+sha256+'.bin',buffer)
    return [id, { bytes: content.length, transfer:buffer.length, sha256, columns,shared }] as const
  }))
  writeFileSync('assets/'+group+'.json', JSON.stringify(atlas))
  return atlas
}
