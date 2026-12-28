export interface Reference {
  method:string
  organisms:string[]
  additional?:string[]
  resolution?:number
}

const common:Record<string,string>={
  'Homo sapiens':'human','Mus musculus':'mouse','Oryctolagus cuniculus':'rabbit','Mesocricetus auratus':'golden hamster',
  'Sus scrofa':'pig','Tetronarce californica':'Pacific electric ray','Aequorea victoria':'jellyfish',
}

const names=(organisms:string[])=>organisms.map(s=>common[s]??s).join(' and ')

export function sourceLabel({organisms,additional,method,resolution}:Reference){
  const source=names(organisms)
  if(method==='prediction')return 'This is an AlphaFold prediction for a '+source+' protein. It has no experimental resolution.'
  const origin=source==='synthetic construct'?'The site is from a synthetic construct.':
    'The protein region in focus is '+source+'.'
  const other=additional?' The wider construct also contains '+names(additional)+' sequence.':''
  return origin+other+' The reported resolution is '+Number(resolution!.toFixed(2))+' Å by '+method+'.'
}
