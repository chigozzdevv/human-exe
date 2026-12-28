interface Position {chain:string,seq:number}

export function category(text:string,name:string) {
  const prefix='_'+name+'.'
  const start=text.indexOf('\n'+prefix)
  if(start<0)return []
  const end=text.indexOf('\n#',start+1)
  if(end<0)throw Error('Unterminated '+name)
  const raw=text.slice(start,end)
  const tokens=raw.match(/\n;[\s\S]*?\n;(?=\s|$)|'[\s\S]*?'(?=\s|$)|"[\s\S]*?"(?=\s|$)|\S+/g)??[]
  const values=tokens.map(s=>s.replace(/^(?:\n;|['"])|(?:\n;|['"])$/g,''))
  const rows:Record<string,string>[]=[]
  if(!values[1]?.startsWith(prefix)){
    const row:Record<string,string>={}
    for(let i=0;i<values.length;i+=2){
      if(!values[i].startsWith(prefix)||values[i+1]==null)throw Error('Invalid property in '+name)
      row[values[i].slice(prefix.length)]=values[i+1]
    }
    return [row]
  }
  const size=values.findIndex(k=>!k.startsWith(prefix))
  if(size<1||values.length%size!==0)throw Error('Invalid loop in '+name)
  const keys=values.slice(0,size).map(k=>k.slice(prefix.length))
  for(let i=size;i<values.length;i+=size)rows.push(Object.fromEntries(keys.map((k,j)=>[k,values[i+j]])))
  return rows
}

export function origin(text:string,id:string,region:Position[],site:Position[]){
  const predicted=category(text,'ma_target_ref_db_details')
  if(predicted.length){
    const organisms=Array.from(new Set(predicted.map(r=>r.organism_scientific)))
    if(!organisms.every(s=>s&&s!=='?'))throw Error('Missing source in '+id)
    return {method:'prediction',organisms}
  }
  const chains=new Map(category(text,'struct_asym').map(r=>[r.id,r.entity_id]))
  const sources=[...category(text,'entity_src_gen'),...category(text,'entity_src_nat'),...category(text,'pdbx_entity_src_syn')]
  function identify(positions:Position[]){
    const organisms=new Set<string>()
    const groups=new Map<string,number[]>()
    for(const atom of positions){
      const entity=chains.get(atom.chain)
      if(!entity)throw Error('Unknown chain '+id+' '+atom.chain)
      if(!groups.has(entity))groups.set(entity,[])
      groups.get(entity)!.push(atom.seq)
    }
    for(const [entity,seq] of groups){
      // Fusion proteins can have different gene sources along the same chain.
      const selected=sources.filter(r=>r.entity_id===entity&&seq.some(n=>
        !(n<Number(r.pdbx_beg_seq_num)||n>Number(r.pdbx_end_seq_num))))
      if(!selected.length)throw Error('No protein source for '+id+' entity '+entity)
      for(const r of selected){
        const name=r.pdbx_gene_src_scientific_name??r.pdbx_organism_scientific??r.organism_scientific
        if(!name||name==='?'||name==='.')throw Error('Unspecified species '+id)
        organisms.add(name===name.toUpperCase()?name[0]+name.slice(1).toLowerCase():name)
      }
    }
    return [...organisms]
  }
  const organisms=identify(site)
  const additional=identify(region).filter(name=>!organisms.includes(name))
  const method=category(text,'exptl')[0]?.method
  const em=method==='ELECTRON MICROSCOPY'
  if(!em&&method!=='X-RAY DIFFRACTION')throw Error('Unknown technique '+id+' '+method)
  const resolution=Number(em?category(text,'em_3d_reconstruction')[0]?.resolution:category(text,'refine')[0]?.ls_d_res_high)
  if(!(resolution>0)||!organisms.length)throw Error('Missing reference data for '+id)
  return {method:em?'electron microscopy':'X-ray diffraction',resolution,organisms,additional:additional.length?additional:undefined}
}
