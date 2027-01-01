import type { Elements, InputId } from '../src/ui/elements.ts'
import { checkLumen } from './graphics.ts'
import datasets from '../assets/datasets.json' with { type: 'json' }
import type { Decision, Intent } from '../src/assistant/intent.ts'
import type { Scene } from '../src/assistant/scene.ts'

declare const preparations: Record<string, number>
const eventIds = Object.keys(preparations)
declare global {
  interface Window {
    referenceMale:boolean
    checkMolecules?:boolean
    webkit: { messageHandlers: { probe: { postMessage(message: string): void }, frame?:{postMessage(key:string):Promise<string>} } }
  }
}
const report = (line: string) => window.webkit.messageHandlers.probe.postMessage(String(line))
const logError=console.error
console.error=(...errors)=>{
  logError(...errors)
  if(errors.some(v=>String(v).includes('THREE.WebGLProgram'))) report('failure '+errors.join(' '))
}
const assert = (ok: unknown, context: string | null) => { if (!ok) throw Error(context ?? "Browser check failed") }
const el = <K extends keyof Elements>(id: K): Elements[K] => {
  const node = document.querySelector<Elements[K]>('#' + id)
  if (!node) throw Error('Missing element ' + id)
  return node
}
const next = () => new Promise<number>(resolve => requestAnimationFrame(resolve))
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
function checkGraphics(stage:string) {
  const canvas=el('scene')
  if(canvas.hidden)return
  const gl=canvas.getContext('webgl2')
  const error=gl?.getError()
  assert(gl && error===gl.NO_ERROR,stage+' graphics error '+error)
}
function set(id: InputId, value: number | string, action = 'input') {
  el(id).value = String(value)
  el(id).dispatchEvent(new Event(action, { bubbles: true }))
}
let pending: Decision | 'unavailable' | undefined
const eventFiles = new Set(eventIds.flatMap(id => (datasets.groups as Record<string, string[]>)['event-' + id]))
const requested = new Set<string>()
const anatomy = new Set<string>()
let eventRequests = 0
function checkDownloads() {
  assert(requested.size === eventFiles.size, 'Missing event files')
  assert(eventRequests === requested.size, 'Repeated event download')
}
const fetchAsset = window.fetch.bind(window)
window.fetch = async (input, init) => {
  const path = new URL(input instanceof Request ? input.url : input, location.href).pathname
  if (path === '/api/config') return Response.json({ assistant: true, assets: null, sync: false })
  if (path !== '/api/assistant') {
    const pack = String(input).match(/\/models\/([a-z0-9-]+)\.[a-f0-9]{64}\.bin$/)?.[1]
    if (pack) anatomy.add(pack)
    const hash = String(input).match(/\/data-([a-f0-9]{64})\.json$/)?.[1]
    if (hash && eventFiles.has(hash)) {
      requested.add(hash)
      eventRequests++
    }
    return fetchAsset(input, init)
  }
  if (!pending) throw Error('Unexpected assistant request')
  const { prompt, scene } = JSON.parse(String(init?.body)) as { prompt: string, scene?: Scene }
  assert(prompt === el('prompt').value, 'Prompt changed before dispatch')
  const reply = pending
  pending = undefined
  if (reply === 'unavailable') return new Response(null, { status: 503 })
  if (reply.intent?.op === 'bound' && !scene?.operations.includes('bound')) {
    return Response.json({issues:[{text:prompt, kind:'operation', options:['molecular']}]})
  }
  return Response.json(reply)
}
async function submit(decision: Decision | 'unavailable') {
  assert(!pending && !el('run').disabled, 'Request unavailable')
  pending = decision
  el('run').click()
  const start = performance.now()
  do {
    await next()
    assert(performance.now() - start < 4500, 'Chat did not return')
  } while (pending || document.querySelector('.prompt-pending'))
  await next()
}
async function preparation(event: string, selection: number) {
  await editPrompt()
  set('prompt', event)
  await next()
  await submit({intent:{op:'start',event}})
  if (preparations[event] === 1) return
  assert(el('selection').options.length === preparations[event], 'Preparation count for '+event)
  set('selection', selection, 'change')
  await next()
  el('run').click()
  await next()
}
async function correction() {
  const choices = () => [...document.querySelectorAll<HTMLButtonElement>('.prompt-options [role=option]')]
  const issue = () => document.querySelector('.prompt-issue')?.textContent ?? ''
  const press = async (key: string) => {
    el('prompt').dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
    await next()
  }
  set('prompt','Show me pizza in 5 seconds')
  await next()
  await submit('unavailable')
  assert(el('prompt').value === 'Show me pizza in 5 seconds' && !el('run').disabled, 'A failed request must leave the draft ready to resend')
  await submit({issues:[
    {text:'pizza', kind:'event', categories:['Foods and meals'], options:['pasta','water','bread','standard-meal']},
    {text:'5 seconds', kind:'seconds', options:[]},
  ]})
  assert(issue().includes('Pizza isn’t supported yet. Replace with 👇') && issue().includes('1 of 2'), 'Inline corrections should open on submit')
  assert(choices().map(el => el.textContent).join(',') === 'Pasta,Bread,Standard meal', 'Only related events should appear')
  const panel = document.querySelector('.prompt-review')!.getBoundingClientRect()
  assert(panel.left >= 0 && panel.right <= innerWidth && panel.bottom <= innerHeight, 'Suggestions must fit the screen')
  choices()[0].click()
  await next()
  assert(issue().includes('2 of 2') && el('prompt').value === 'Show me Pasta in 5 seconds', 'Continue to the next issue')
  assert(el('run').disabled && choices().length === 6, 'Show playback durations')
  choices().find(el => el.textContent === '30s')!.click()
  await next()
  assert(!el('run').disabled && el('prompt').value === 'Show me Pasta in 30 seconds', 'Ready for review before sending')
  document.querySelector<HTMLButtonElement>('.prompt-tools button')!.click()
  await next()
  assert(el('run').disabled && issue().includes('2 of 2'), 'Undo should reopen the issue')
  await press('Escape')
  assert(!issue() && el('prompt').value === 'Show me Pasta in 5 seconds', 'Close suggestions without losing the draft')
  document.querySelector<HTMLButtonElement>('.prompt-tools button:last-child')!.click()
  await next()
  assert(issue().includes('2 of 2'), 'Review should reopen the issue')
  set('prompt','What happens if I drink coffee and take paracetamol together?')
  await next()
  await submit({issues:[{text:'drink coffee and take paracetamol together',kind:'combination',
    options:['coffee','paracetamol'], phrases:['drink coffee','take paracetamol']}]})
  choices()[1].click()
  await next()
  assert(el('prompt').value === 'What happens if I take paracetamol?', 'Preserve the verb when choosing one event')
  set('prompt','Show me something unknown')
  await next()
  await submit({issues:[{text:'something unknown',kind:'event',categories:[],options:[]}]})
  assert(!choices().length && issue().includes('Edit the underlined text.'), 'Do not dump the catalogue')
  set('prompt','Show me kombucha in 30 seconds')
  await next()
  await submit({issues:[{text:'kombucha', kind:'event', categories:['Drinks'], options:['coffee','water']}]})
  assert(document.querySelector('.prompt-ink mark')?.textContent === 'kombucha', 'Missing underline')
  assert(el('run').disabled, 'An unresolved issue must not start a simulation')
  assert(choices().length === 2, 'Unrelated correction options')
  await press('ArrowDown')
  await press('Enter')
  assert(el('prompt').value === 'Show me Coffee in 30 seconds', 'The correction changed the rest of the prompt')
  assert(!document.querySelector('.prompt-options, .prompt-ink, #seek'), 'Correction should leave the draft editable')
}
async function checkAtlasActions() {
  const movements: string[] = []
  const collect = (e: Event) => movements.push((e as CustomEvent<string>).detail)
  window.addEventListener('atlas-camera', collect, true)
  const actions: Intent[] = [{op:'anatomy', target:'heart'}, {op:'identify'}, {op:'closer'}, {op:'wider'}, {op:'back'}, {op:'reset'}]
  for (const intent of actions) {
    set('prompt', intent.op)
    await next()
    await submit({intent})
    assert(!el('prompt').value, 'Rejected atlas action ' + intent.op)
    if (intent.op === 'identify') assert(document.querySelector('#describe .response')?.textContent, 'Missing structure name')
    await ready()
  }
  window.removeEventListener('atlas-camera', collect, true)
  assert(movements.join(',') === 'in,out,reset', 'Incorrect camera actions ' + movements.join(','))
}
function summarize(values: number[]) {
  values.sort((a, b) => a - b)
  const sample = (p: number) => +values[Math.floor((values.length - 1) * p)].toFixed(2)
  return { n: values.length, median: sample(0.5), p95: sample(0.95), max: sample(1) }
}
function checkPicker() {
  const header = document.querySelector('header')!
  const picker = header.querySelector('.body-picker')
  const edge = header.getBoundingClientRect().right - parseFloat(getComputedStyle(header).paddingRight)
  assert(picker && Math.abs(picker.getBoundingClientRect().right - edge) < 1, 'Right-aligned body picker')
  assert(picker?.querySelectorAll('button').length === 2 && picker.querySelectorAll('[aria-pressed=true]').length === 1, 'Body toggle')
  assert(!header.querySelector('#reference, .row'), 'Unexpected playback header controls')
}
async function editPrompt() {
  const edit = document.getElementById('edit')
  if (!edit) return
  edit.click()
  await next()
}
async function menuAction(name:string) {
  document.querySelector<HTMLButtonElement>('.brand')!.click()
  await next()
  const item=Array.from(document.querySelectorAll<HTMLButtonElement>('#app-menu button')).find(n=>n.textContent===name)
  if(!item||!item.getClientRects().length)throw Error('Missing menu entry '+name)
  item.click()
  await next()
}
async function checkPlaybackChat() {
  const dock = el('describe')
  const position = el('seek').value
  assert(dock.contains(el('transport')) && !dock.querySelector('textarea'), 'One playback control')
  assert(dock.querySelector('#edit') && !dock.querySelector('#open-chat'), 'Prompt editing belongs in playback')
  await menuAction('Ask about this moment')
  assert(document.activeElement === el('prompt') && !dock.querySelector('#transport'), 'Chat replaces playback')
  assert(dock.contains(el('play')), 'Playback is available inside chat')
  set('prompt','Play at 5x')
  await next()
  await submit({issues:[{kind:'rate',text:'5x',options:[]}]})
  assert(dock.querySelectorAll('.prompt-options button').length === 3, 'Offer valid speeds in playback')
  set('prompt','')
  await next()
  dock.querySelector<HTMLButtonElement>('#close-chat')!.click()
  await next()
  assert(el('seek').value === position && dock.contains(el('transport')), 'Chat preserves playback position')
}
async function send(message:string, intent: Intent){
  document.querySelector<HTMLButtonElement>('#open-chat')!.click()
  await next()
  set('prompt',message)
  await next()
  await submit({intent})
  if (document.querySelector('.prompt-ink mark')) {
    assert(intent.op === 'bound', 'Unexpected correction for ' + intent.op)
    el('prompt').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))
    await next()
    return 'Unsupported'
  }
  const result=document.querySelector('#describe .response span')?.textContent
  if(result){
    document.querySelector<HTMLButtonElement>('#close-chat')!.click()
    await next()
  }
  return result
}
async function passageCheck(drink=false) {
  await editPrompt()
  const prompt=drink?'Coffee in 30 seconds':'Nicotine patch in 30 seconds'
  set('prompt',prompt)
  await next()
  await submit({intent:{op:'start', event: drink ? 'coffee' : 'nicotine-patch', selection:0, seconds:30}})
  await ready()
  if(el('play').textContent==='Pause')el('play').click()
  set('seek',6.32)
  await next()
  const original=Number(el('seek').value)
  const explanation=await send(drink?'How does caffeine reach my brain?':'How does nicotine reach my brain?', {op:'passage',target:'brain'})
  assert(explanation?.includes('left carotid')&&Number(el('seek').value)===original,'Explanation moved playback. '+explanation)
  const chapter=drink?'gut-to-brain':'arm-to-brain'
  const message=await send('Replay how it reaches the brain at half speed', {op:'replay',target:chapter,rate:.5})
  assert(!message&&el('rate').value==='0.5','Replay should start at half speed. '+message)
  await ready()
  const position=Number(el('seek').value)
  window.humanSync?.capture()
  const clip=window.humanSync?.load()?.position.clip
  assert(clip?.chapter===chapter&&position>0&&position<clip.end&&el('play').textContent==='Pause','Wrong replay position '+position)
  const result=await send('Go back', {op:'restore'})
  assert(result?.includes('Returned')&&Number(el('seek').value)===original,'Return after replay. '+result)
  if(drink){
    const time=el('seek').value
    await send('Show me the cell surface', {op:'inspect',target:'surface'})
    await settleInspection('cell surface',time)
    assert(el('scene').dataset.scale==='cortical'&&el('stage-bottom').hidden,'Cell surface left the atlas')
    await send('Go back', {op:'restore'})
    await settleInspection('cell surface return',time)
    assert(el('scene').dataset.scale==='body','Cell surface did not return to the body')
  }
  const time=el('seek').value
  const nextPlace=await send('Where does it go next?', {op:'next'})
  assert(nextPlace?.startsWith('The next view is ')&&el('seek').value===time,'Lost the current location')
  await send('Show me the molecular level', {op:'molecular'})
  await settleInspection('active molecule',time)
  const tracking=await send('Follow it to the brain at half speed', {op:'follow',target:'brain',rate:.5})
  assert(!tracking&&el('rate').value==='0.5','Tracking did not resume at the requested speed')
  const start=performance.now()
  while(el('scene').dataset.magnifying){
    assert(el('seek').value===time,'Skipped the start of the route')
    assert(performance.now()-start<16000,'Camera did not return from the molecule')
    await next()
  }
  while(Number(el('seek').value)===original){
    assert(performance.now()-start<17000,'Clock did not resume')
    await next()
  }
  assert(Number(el('seek').value)>original&&Number(el('seek').value)<original+.6,'Unexpected jump on return')
  const back=await send('Go back', {op:'restore'})
  assert(back?.includes('Returned')&&el('seek').value===time,'Lost the saved time after following the route')
  report('Verified chat replay, tracking and exact return for '+prompt)
}
async function ready(checkStart=false) {
  const start=performance.now()
  while(document.querySelector('#choose .load')){
    const error=document.querySelector('#choose .load button')
    assert(!error,error?.textContent??'Anatomy failed')
    assert(performance.now()-start<25000,'Anatomy did not become ready')
    if(checkStart)assert(Number(el('seek').value)===0,'Playback moved before the anatomy was ready')
    await next()
  }
  await next()
  return Math.round(performance.now()-start)
}
async function play(request: string, expected: string, seconds: number, chart: boolean) {
  await editPrompt()
  set('prompt', request)
  await next()
  await submit({intent:{op:'start',event:expected,selection:0,seconds}})
  assert(window.humanSync?.load()?.plan.event === expected, 'wrong event for ' + request)
  assert(Number(el('seek').max) === seconds, 'wrong duration for ' + request)
  if (!chart) {
    checkPicker()
    assert(el('edit').closest('#transport'), 'Edit prompt belongs in the playback bar')
  }
  const setupMs=chart?0:await ready(true)
  const start = performance.now()
  const sections=new Map<string,number[]>()
  let previous = start
  const intervals = [],cadence:number[]=[]
  let stamp=0
  while (el('play').textContent === 'Pause') {
    const current=await next()
    assert(!document.querySelector('#choose .location'), 'Anatomy labels must stay out of playback')
    if(stamp)cadence.push(current-stamp)
    stamp=current
    const now = performance.now()
    const name=el('title').textContent??'body'
    if(!sections.has(name))sections.set(name,[])
    sections.get(name)!.push(now-previous)
    intervals.push(now - previous)
    previous = now
  }
  const duration = previous - start
  if(!chart)checkGraphics(request)
  assert(el('play').textContent === 'Restart', request + ' stopped at ' + el('seek').value + 's (' + document.visibilityState + ')')
  assert(el('chart').hidden !== chart, request + ' unexpected presentation ' + el('scale').textContent)
  if (!chart) await checkPlaybackChat()
  if (!chart && expected==='losartan') {
    for (const t of [7.14,7.42,7.84,8.64,7.84]) {
      set('seek',t)
      await ready()
      assert(!el('scene').hidden && el('chart').hidden && Math.abs(Number(el('seek').value)-t)<.01,'Artery replay at '+t)
    }
  }
  const seeks = []
  for (let i = 0; i < 60; i++) {
    const before = performance.now()
    const t = (i * 37 % 61) * Number(el('seek').max) / 60
    set('seek', t)
    await next()
    assert(el('seek').getAttribute('aria-valuetext')?.startsWith(t.toFixed(2)), 'seek ' + t + ' ' + el('seek').value)
    seeks.push(performance.now() - before)
  }
  const time = el('time').textContent, value = el('value').textContent
  if(!chart) {
    await menuAction('Measurements')
    assert(el('signal').getClientRects().length,'Signal selector is visible')
  }
  el('inspect').click()
  set('seek', 0)
  await next()
  el('restore').click()
  await next()
  assert(el('time').textContent === time && el('value').textContent === value, 'bookmark')
  if(!chart)checkGraphics(request+' seeking')
  if(expected==='coffee')report(JSON.stringify({views:[...sections.entries()].map(([name,v])=>[name,summarize(v)])}))
  report(JSON.stringify({ request, setupMs, duration, fps: +(intervals.length * 1000 / duration).toFixed(2),
    frameMs: summarize(intervals), cadenceMs: cadence.length?summarize(cadence):null, seekMs: summarize(seeks), scale: el('scale').textContent }))
}
async function frames() {
  async function capture(key:string) {
    await ready()
    await wait(480)
    await ready()
    checkGraphics(key)
    report(await window.webkit.messageHandlers.frame!.postMessage(key))
  }
  assert(!el('scene').hidden,'Frame test requires WebGL 2')
  await capture('body')
  for (const [organ,target] of [['Heart','heart'],['Stomach','stomach'],['Small intestine','small_intestine']]) {
    set('prompt',organ)
    await next()
    await submit({intent:{op:'anatomy',target}})
    await wait(810)
    await capture(organ.toLowerCase().replace(' ','-'))
  }
  set('prompt','Show me what happens inside my body after drinking coffee. Compress eight hours into 30 seconds and slow down at the brain.')
  await next()
  await submit({intent:{op:'start',event:'coffee',seconds:30,minutes:480,focus:'brain'}})
  await ready(true)
  await wait(600)
  if (el('play').textContent==='Pause') el('play').click()
  for(const t of [.2,.7,1.2,2,3,4,5.5,6.7,8,9.5,11,13,15,17,19,21,23,25,26.5,27,27.4,27.7,28,28.3,28.6,29,29.3,30]){
    set('seek',t)
    await capture('stage-'+String(t*10).padStart(3,'0'))
  }
  report('complete')
}
async function settleInspection(key:string,time:string){
  const start=performance.now()
  await ready()
  while(el('scene').dataset.magnifying){
    assert(el('seek').value===time,'Inspection changed the clock '+key)
    assert(performance.now()-start<16000,'Inspection stalled '+key)
    await next()
  }
  assert(el('seek').value===time,'Inspection moved playback '+key)
  checkGraphics(key)
}
async function checkMolecules(){
  let runs=0,isolated=0
  assert(!el('scene').hidden,'Molecular verification requires WebGL')
  const body=window.referenceMale?'male':'female'
  for(const id of eventIds){
    for(let i=0;i<preparations[id];i++){
      await preparation(id,i)
      await ready()
      if(el('play').textContent==='Pause')el('play').click()
      await next()
      const key=id+'/'+i+'/'+body
      const plan=window.humanSync?.load()?.plan
      assert(plan?.event===id&&plan.body===body&&(plan.selection??0)===i,'Incorrect route '+key)
      set('seek',Number(el('seek').max)*.199)
      await next()
      const time=el('seek').value
      await send('Show me what happens at the molecular level', {op:'molecular'})
      await settleInspection(key,time)
      const molecule=el('scene').dataset.molecule
      assert(molecule,'Molecular inspection '+key)
      const location=await send('Where am I?', {op:'position'})
      assert(location&&el('scene').dataset.molecule===molecule,'Lost molecular location '+key)
      const label=await send('What molecule is this?', {op:'explain'})
      assert(label&&el('scene').dataset.molecule===molecule,'Molecular explanation '+key)
      const ligand=await send('Isolate the bound ligand', {op:'bound'})
      await settleInspection('ligand '+key,time)
      window.humanSync?.capture()
      const clip=window.humanSync?.load()?.position.clip
      if(clip?.chapter.startsWith('solute-')){
        const selected=clip.chapter.slice('solute-'.length)
        assert(el('scene').dataset.molecule===selected&&/^(bound|component)-/.test(selected),'Mismatched bound atoms '+key)
        isolated++
      }else{
        assert(ligand==='Unsupported'&&el('scene').dataset.molecule===molecule,'Unavailable ligand changed the scene '+key)
      }
      await send('Go back', {op:'restore'})
      await settleInspection('return '+key,time)
      await send('Replay the molecular level at half speed', {op:'replayMolecular',rate:.5})
      assert(el('rate').value==='0.5'&&el('play').textContent==='Pause','Molecular replay '+key)
      await send('Go back', {op:'restore'})
      assert(time===el('seek').value,'Return from replay '+key)
      await send('Follow it from here at half speed', {op:'follow',rate:.5})
      assert(el('rate').value==='0.5'&&el('play').textContent==='Pause','Follow '+key)
      const started=performance.now()
      while(el('seek').value===time){
        assert(performance.now()-started<16000,'Following stalled '+key)
        await next()
      }
      const advance=Number(el('seek').value)-Number(time)
      assert(advance>0&&advance<.6,'Following jumped to another time '+key)
      await send('Go back', {op:'restore'})
      assert(time===el('seek').value,'Return from follow '+key)
      checkGraphics(key)
      runs++
      if(runs%5===0)report('Inspected and replayed '+runs+' runs on '+body+' through '+id)
    }
  }
  assert(isolated>0,'No bound atoms were isolated on '+body)
  checkDownloads()
  report(JSON.stringify({body,runs,events:eventIds.length,isolated}))
  report('complete')
}
async function verifyRestore() {
  const start = performance.now()
  while (!document.getElementById('seek')) {
    assert(performance.now() - start < 16000, 'Saved event did not reopen')
    await next()
  }
  await ready()
  const saved = window.humanSync?.load()
  const reference = document.querySelectorAll('.body-picker button')[window.referenceMale ? 0 : 1]
  assert(reference?.getAttribute('aria-pressed') === 'true', 'Picker lost the saved body')
  assert(saved?.position.body === (window.referenceMale ? 'female' : 'male'), 'Changed body after reload')
  assert(Number(el('seek').value) === 12.5 && el('play').textContent !== 'Pause', 'Lost the paused position')
  checkGraphics('Restored event')
  report('Verified saved body, time and paused playback after reload')
  report('complete')
}

async function verify() {
  if (sessionStorage.getItem('check-restore')) return verifyRestore()
  report(navigator.userAgent+' · '+document.visibilityState)
  report('Mounted '+Boolean(document.getElementById('prompt'))+' · '+window.innerWidth+'×'+window.innerHeight)
  for (let i = 0; i < 120 && !document.getElementById('prompt'); i++) await wait(25)
  for(let i=0;i<240 && !el('scene').hidden && !el('scene').dataset.scale; i++) {
    if(i===15 || i===90) report('Waiting for anatomy '+document.visibilityState+' '+el('notice').textContent)
    await wait(25)
  }
  report('Stage '+JSON.stringify({buttons:document.querySelectorAll('.zoom button').length,scale:el('scene').dataset.scale,notice:el('notice').textContent}))
  assert(!document.querySelector('#browse, #structures, .tools, .systems'), 'Anatomy menus should be absent')
  assert(document.querySelectorAll('.zoom button').length === (el('scene').hidden ? 0 : 2), 'Zoom controls')
  assert(!document.querySelector('#finder, #matches, .prompt-field button[type="button"]:not(#sound)'), 'Event menu should be absent')
  const example = el('prompt').value
  assert(example.includes('90 seconds') && !el('run').disabled, 'Ready-to-send example')
  assert(!document.querySelector('#sound'), 'Narration control without a speech service')
  const box = el('describe').getBoundingClientRect()
  assert(Math.abs(box.top + box.height / 2 - innerHeight / 2) < innerHeight * .03, 'Centered opening prompt')
  checkPicker()
  const picker = document.querySelectorAll<HTMLButtonElement>('.body-picker button')
  const selected = window.referenceMale ? 1 : 0
  if (selected) {
    picker[selected].click()
    await next()
  }
  assert(el('prompt').value === example, 'Reference selection changed the example')
  assert(!document.querySelector('#app-menu')?.textContent?.includes('Inspect body'), 'Duplicate body control')
  assert(el('sources').textContent === 'Credits', 'Credits menu item')
  el('sources').click()
  assert(el('evidence').open && el('evidence').querySelector('h2')?.textContent === 'Credits', 'Credits dialog')
  el('evidence').close()
  el('prompt').focus()
  await ready()
  await wait(600)
  const gpu = !el('scene').hidden
  report('WebGL ' + gpu + ' · ' + el('scene').width + '×' + el('scene').height)
  assert(requested.size === 0, 'Event data downloaded before selection')
  if (gpu) assert([...anatomy].every(id => id === 'tract' || id.startsWith('overview-') || id.startsWith('chest-')), 'Unexpected model on the opening screen')
  if(window.checkMolecules)return checkMolecules()
  if(window.webkit.messageHandlers.frame) return frames()
  if(gpu) {
    checkLumen()
    report('Verified vessel depth, channel isolation, attenuation, containment, foreground focus, scale transitions and red cell coverage')
    set('prompt','Exercise in 10 seconds')
    await next()
    await wait(350)
    assert(!document.querySelector('#choose .load, #seek'),'Preparing a prompt must leave exploration active')
    for(const n of [1-selected,selected,1-selected,selected]) {
      picker[n].click()
      await next()
    }
    assert(el('prompt').value === 'Exercise in 10 seconds', 'Reference selection changed a draft')
    set('prompt','')
    await ready()
    assert(picker[selected].getAttribute('aria-pressed')==='true','Body changed after a delayed load')
  }
  await correction()
  el('prompt').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))
  await next()
  assert(!el('prompt').value && !document.querySelector('#describe h1'), 'Dismiss the opening prompt')
  await Promise.all(el('sidebar').getAnimations().map(animation => animation.finished))
  const bottom = el('run').getBoundingClientRect().bottom
  const line = el('prompt').clientHeight
  set('prompt', 'Follow coffee for eight hours in thirty seconds.\nSlow down at the brain.')
  await next()
  assert(el('prompt').clientHeight > line && !el('run').disabled, 'Multiline prompt')
  assert(!document.querySelector('#review'), 'No prompt summary')
  assert(Math.abs(el('run').getBoundingClientRect().bottom - bottom) < 1, 'Stationary send button')
  await wait(360)
  assert(!document.querySelector('#choose .load, #seek'),'Prompt preparation started playback')
  assert(requested.size === 0, 'Drafting and correcting a prompt fetched a simulation')
  if (gpu) await checkAtlasActions()
  await play('Coffee', 'coffee', 30, !gpu)
  if (gpu) assert(![...anatomy].some(id => id.startsWith('layers-')), 'Unrelated muscle surfaces downloaded during coffee')
  const coffee = datasets.groups['event-coffee']
  assert(requested.size === coffee.length && coffee.every(hash => requested.has(hash)), 'Unexpected event files for coffee')
  await play('Exercise in 10 seconds', 'exercise', 10, !gpu)
  if (gpu) assert(anatomy.has('layers-anatomy-' + (selected ? 'male' : 'female')), 'Selected muscle surfaces were missing during exercise')
  await play('Deep breathing in 10 seconds', 'breath', 10, !gpu)
  await play('Losartan in 10 seconds', 'losartan', 10, !gpu)
  if(gpu){
    document.querySelector<HTMLButtonElement>('.dismiss-details')!.click()
    await menuAction('Chart')
  }
  assert(!el('chart').hidden,'Chart from playback')
  el('values').click()
  assert(el('table').rows.length === 482, 'losartan rows')
  el('table-dialog').close()
  await wait(300)
  assert(window.humanSync?.load()?.plan.event === 'losartan', 'save')
  assert(eventIds.length === 117, 'catalog size')
  let runs = 0, signals = 0
  for (const id of eventIds) {
    for (let i = 0; i < preparations[id]; i++) {
      await preparation(id,i)
      set('seek', 15)
      await next()
      assert(!document.querySelector('#choose .location'), 'Unexpected playback label for ' + id)
      assert(el('readings').hidden === false, id + ' did not start')
      const saved = window.humanSync?.load()?.plan
      assert(saved?.event === id && saved.body === (window.referenceMale ? 'male' : 'female'), 'saved event and body for ' + id)
      const time = el('time').textContent
      for (const item of el('signal').options) {
        set('signal', item.value, 'change')
        await next()
        assert(el('value').textContent && el('time').textContent === time, 'signal ' + id)
        signals++
      }
      if(gpu)checkGraphics(id+' option '+(i+1))
      runs++
      if (runs % 20 === 0) report('Checked ' + runs + ' runs through ' + id)
    }
  }
  assert(runs===146,'All 146 runs')
  checkDownloads()
  if(gpu){
    await passageCheck()
    await passageCheck(true)
    checkGraphics('Chat replay')
  }
  report(JSON.stringify({ catalog: eventIds.length, runs, signals }))
  if (gpu) {
    if (el('play').textContent === 'Pause') el('play').click()
    set('seek', 12.5)
    document.querySelectorAll<HTMLButtonElement>('.body-picker button')[1 - selected].click()
    await next()
    window.humanSync?.capture()
    sessionStorage.setItem('check-restore', '1')
    location.reload()
    return
  }
  report('complete')
}
addEventListener('error', e => report('failure ' + e.message))
addEventListener('unhandledrejection', e => report('failure ' + e.reason))
addEventListener('load', () => verify().catch(e => report('failure ' + e.message + ' ' + e.stack)))
