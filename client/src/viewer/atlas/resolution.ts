export function resolution() {
  let playback=1.26,exploring=1.5
  let elapsed=0,missed=0,frames=0,overloaded=0,stable=0,slow=0
  function sample(dt:number,playing:boolean,moving:boolean,travelling:boolean) {
    if(playing) {
      elapsed+=dt
      frames++
      if(dt>.024)missed++
      if(dt>.048)overloaded++
      if(elapsed>=.38){
        if(missed>=3&&missed>frames*.12){
          if(overloaded>=3)playback=Math.max(.7,playback*.76)
          else if(playback>1)playback=Math.max(1,playback*.84)
          stable=0
        }else if(missed<=1)stable+=elapsed
        else stable=0
        if(stable>=5){playback=Math.min(1.36,playback+.12);stable=0}
        elapsed=missed=frames=overloaded=0
      }
      return playback
    }
    elapsed=missed=frames=overloaded=stable=0
    if(!(moving||travelling))return 1.55
    slow=dt>.052?slow+1:Math.max(0,slow-1)
    if(slow>12){exploring=Math.max(1,exploring*.8);slow=0}
    return travelling?Math.min(1.2,exploring):exploring
  }
  function ratio(width:number,height:number,dpr:number,dt:number,playing:boolean,moving:boolean,travelling:boolean){
    const limit=sample(dt,playing,moving,travelling)
    const pixels=playing?1740000:2750000
    return Math.min(Math.max(dpr,playing?1.18:1.45),limit,Math.sqrt(pixels/(width*height)))
  }
  return {ratio,get preview(){return playback<1}}
}
