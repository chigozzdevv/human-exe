export const operations = {
  start: 'Start one catalogue event or restart it with new settings.',
  anatomy: 'Explore an atlas structure outside playback. target = anatomy ID.',
  reset: 'Reset the camera to the whole body.',
  closer: 'Zoom in.',
  wider: 'Zoom out.',
  back: 'Go up one anatomical level.',
  identify: 'Identify this structure.',
  position: 'Identify the current site and time.',
  explain: 'Explain what is happening here.',
  next: 'Name the next stop without moving.',
  advance: 'Travel to the next stop and pause on arrival.',
  follow: 'Continue along the route.',
  replay: 'Replay a chapter at a chosen rate. target = chapter.',
  inspect: 'Go straight to a view at the same time. target = place.',
  replayMolecular: 'Replay the current molecular interaction.',
  molecular: 'Open molecular detail for this step.',
  protein: 'Open the active protein or binding site.',
  atoms: 'Highlight the closest atom pair or active residue.',
  restore: 'Return to the saved position, rate and view.',
  resume: 'Play or resume.',
  pause: 'Pause the film.',
  speed: 'Change playback rate.',
  seek: 'Jump to a source time.',
  change: 'Report measurement change over the preceding time interval.',
  current: 'Read the current measurement.',
  signal: 'Select and read one measurement. target = signal ID.',
  compare: 'Compare the available series for this measurement.',
  source: 'Describe the source and limits of this event.',
  peak: 'Read the modeled time of maximum concentration.',
  faster: 'Compare a shorter elimination half-life.',
  slower: 'Compare a longer elimination half-life.',
  location: 'Show where the substance is now.',
  largest: 'Rank tissues by modeled amount of a species.',
  balance: 'Account for the modeled input and remaining amounts.',
  allocation: 'Explain how total clearance is divided between pathways.',
  products: 'Describe breakdown products and their amounts.',
  clearance: 'Explain urinary clearance and recovery.',
  method: 'Explain how the products were modeled.',
  passage: 'Explain transport between two sites without moving. target = destination.',
  markers: 'Explain visual tracers, particles or dots.',
  redCells: 'Explain the red blood cells.',
  colors: 'Explain the structure colors.',
  evidence: 'Explain evidence for this structure or interaction and its limits.',
  reference: 'Identify source, species, method or resolution of a structure.',
  distance: 'Report structural contact distances if available.',
  sample: 'Inspect a concentration in a fixed volume.',
  replaySample: 'Play a changing concentration in a fixed volume.',
  count: 'Estimate the number of molecules in a sample.',
  single: 'Isolate one free molecule or ion.',
  bound: 'Isolate the deposited ligand or cofactor.',
  free: 'Show the independent chemical structure for the deposited ligand.',
  formula: 'Report chemical formula and molar mass.',
  calculation: 'Explain how this count was computed.',
  phase: 'Explain the current phase of this study.',
  landmark: 'Jump to the study reference point.',
} as const

export type Operation = keyof typeof operations
export type Unit = 'seconds' | 'minutes' | 'hours' | 'days' | 'percent'
export type Intent = {
  op: Operation
  event?: string
  selection?: number
  seconds?: number
  minutes?: number
  focus?: string
  target?: string
  from?: string
  through?: boolean
  rate?: number
  amount?: number
  unit?: Unit
  local?: boolean
  species?: string
  signal?: string
}
export const issueKinds = ['event', 'combination', 'selection', 'focus', 'target', 'chapter', 'view', 'rate', 'seconds', 'minutes', 'operation'] as const
export type Issue = {
  text: string
  kind: typeof issueKinds[number]
  options: string[]
  categories?: string[]
  phrases?: string[]
  editOnly?: boolean
  event?: string
  selection?: number
}
export type Decision = { intent: Intent, issues?: never } | { issues: Issue[], intent?: never }
