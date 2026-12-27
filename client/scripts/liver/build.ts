import {MeshoptSimplifier} from 'meshoptimizer'
import {surface} from '../volume.ts'
import {meshParts,saveMesh} from '../glb.ts'
import {liverVolume,source} from './vast.ts'

const {volume,meta}=await liverVolume(process.argv[2])
await MeshoptSimplifier.ready
const parts=[
  surface('reticulum',volume,id=>id===1,286000,38,4,.171),
  surface('mitochondria',volume,id=>id===2,55000,104,4),
]
const asset={version:'2.0',generator:'Human.exe',
  copyright:'Adapted from Cheng Xing and Gary Bader, Multiscale human liver vEM, v1, '+source+' · CC BY-SA 4.0 https://creativecommons.org/licenses/by-sa/4.0/'}
const {info,raw}=meshParts(asset,parts,meta)
saveMesh('hepatocyte',info,raw)
