import { bindingSite } from '../simulation/sites.ts'
import { compound,credits } from '../simulation/molecular/library.ts'
import { meals } from '../simulation/food/kernel.ts'
import { pairedTracks } from '../simulation/recording.ts'
import { checkTrack, ibuprofen, type Track } from '#simulation'
import type { Definition, Entry, EventFile, Playback } from './experience.ts'

export interface Recordings {
  [path: string]: unknown
}

function dataFor(id: string, file: string | undefined, recordings: Recordings): Track[] {
  const record = file && Object.hasOwn(recordings, file) ? recordings[file] as { id: string, tracks: Track[] } : null
  if (!record || record.id !== id || !Array.isArray(record.tracks) || !record.tracks.length)
    throw Error('Missing or mismatched recording for ' + id)
  return pairedTracks(record.tracks)
}

function validate(id: string, options: Playback, tracks: Track[]) {
  const { primary, scene, chapter, preparations, signals } = options
  if(Array.isArray(options.solutes)&&options.solutes.length!==tracks.length)
    throw Error('Unmatched solute signals for '+id)
  if(Array.isArray(options.molecular)&&options.molecular.length!==tracks.length)
    throw Error('Unmatched molecular sequences for '+id)
  if (options.defaultRun !== undefined && (!Number.isInteger(options.defaultRun) || !tracks[options.defaultRun]))
    throw Error('Invalid default preparation for ' + id)
  if (Array.isArray(primary) && primary.length !== tracks.length)
    throw Error('Missing primary readings for ' + id)
  if(options.pathway&&(options.transport||scene||Array.isArray(options.pathway)&&options.pathway.length!==tracks.length))
    throw Error('Conflicting or missing routes for '+id)
  if (options.poses && !options.rhythm) throw Error('Unbound molecular references for ' + id)
  if (options.rhythm && (options.model || scene || options.transport || options.pathway || !options.binding ||
      tracks.length !== 1 || !['cycle','daytime'].includes(options.rhythm)))
    throw Error('Conflicting rhythm for ' + id)
  if (scene) {
    if (scene.type === 'thorax') {
      if (!scene.organs?.length || scene.organs.some(part => !['heart', 'lungs'].includes(part)))
        throw Error('Unknown thorax binding for ' + id)
    } else if (scene.type === 'molecule') {
      if (!scene.asset || !scene.source) throw Error('Missing molecular reference for ' + id)
    } else if (scene.type !== 'digestion' || !scene.organ) throw Error('Unknown scene for ' + id)
  }
  if (chapter && (!['maximum', 'after-positive'].includes(chapter.rule) || !chapter.title || !chapter.id ||
      !tracks.some(t => !chapter.scenario || t.scenario === chapter.scenario))) throw Error('Invalid chapter for ' + id)
  for (const [i, track] of tracks.entries()) {
    const name = typeof primary === 'string' ? primary : primary[i]
    if (!track.groups.some(g => g.name === name)) throw Error('Missing ' + name + ' for ' + id)
    if (chapter && (!chapter.scenario || track.scenario === chapter.scenario) &&
        !track.groups.some(g => g.name === chapter.signal && (!chapter.unit || g.unit === chapter.unit)))
      throw Error('Missing chapter signal for ' + id)
    for (const [label, region] of Object.entries(options.regions ?? {})) {
      if (!['brain', 'vessels', 'muscles'].includes(region) || !track.groups.some(g => g.name === label))
        throw Error('Invalid anatomical signal ' + label + ' for ' + id)
    }
    for (const signal of Object.values(signals ?? {})) {
      if (!track.groups.some(g => g.series.some(s => s.name?.toLowerCase() === signal) || g.name.toLowerCase() === signal))
        throw Error('Missing named signal for ' + id)
    }
  }
  for (const [label, i] of Object.entries(preparations ?? {}))
    if (!Number.isInteger(i) || !tracks[i]) throw Error('Invalid preparation ' + label)
}

function bind(file: EventFile, recordings: Recordings): Entry {
  const { order, playback, ...entry } = file
  const { id } = entry
  if (!id || !entry.name || !entry.category || !Array.isArray(entry.aliases) || !playback)
    throw Error('Incomplete event definition ' + id)
  if (playback.kind === 'evidence') {
    if (!entry.gap || !playback.missing || 'recording' in playback || 'model' in playback)
      throw Error('Invalid evidence record for ' + id)
    return { ...entry, tracks: [] }
  }
  if (playback.kind !== 'directed' && playback.kind !== 'recorded') throw Error('Unknown playback for ' + id)
  if (playback.kind === 'recorded' && playback.model && (!['ibuprofen','meal'].includes(playback.model) || playback.recording))
    throw Error('Unsupported model or conflicting inputs for ' + id)
  const tracks = playback.kind === 'recorded' && playback.model === 'ibuprofen'
    ? ibuprofen() : playback.kind==='recorded'&&playback.model==='meal'?meals(playback.portions):dataFor(id, playback.recording, recordings)
  for (const track of tracks) checkTrack(track)
  if (playback.kind === 'recorded') validate(id, playback, tracks)
  const sources=playback.kind==='recorded'&&playback.molecular?credits(playback.molecular):{}
  for(const solutes of [playback.solutes].flat())for(const k of Object.values(solutes??{})){
    const model=compound(k)
    if('cid'in model)sources['PubChem · '+model.name]='https://pubchem.ncbi.nlm.nih.gov/compound/'+model.cid
    if('ccd'in model)sources[model.name+' · '+model.ccd]='https://www.rcsb.org/ligand/'+model.ccd
  }
  if(playback.kind==='recorded'){
    const paths=[playback.pathway].flat()
    for(const key of [playback.binding,...Object.values(playback.poses??{}),...paths.map(p=>p?.binding)]){
      const site=bindingSite(key)
      const source=site?.plane?.source??site?.membrane?.source
      if(source)sources['UniProt · '+source]='https://www.uniprot.org/uniprotkb/'+source
    }
  }
  return { ...entry,refs:{...entry.refs,...sources},tracks }
}

export function register(files: Record<string, unknown>, recordings: Recordings) {
  const entries = new Map<string, Entry>()
  const definitions = new Map<string, Definition>()
  const rows = Object.values(files) as EventFile[]
  const end = Number.MAX_SAFE_INTEGER
  rows.sort((a, b) => (a.order ?? end) - (b.order ?? end) || a.id.localeCompare(b.id))
  for (const row of rows) {
    if (definitions.has(row.id)) throw Error('Duplicate definition for ' + row.id)
    entries.set(row.id, bind(row, recordings))
    definitions.set(row.id, row.playback)
  }
  function find(id: string): Definition {
    const definition = definitions.get(id)
    if (!definition) throw RangeError('Unknown event ' + id)
    return definition
  }
  return { library: entries as ReadonlyMap<string, Entry>, find }
}
