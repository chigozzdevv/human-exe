export type Link={from:string,to:string,name:string,pool:string,flow:number}
export type Change=Link & {index:number}

export function extend(source:Link[],changes:Change[]){
  const network:Link[]=source.slice()
  for(const {index,...row} of changes)network[index]=row
  return network
}
