import type { Matrix4 } from 'three'
import type { axes } from './axis.ts'
import type { Grid } from './archive.ts'

// The landmarks use micrometres relative to the H01 anchor.
const terminals:Grid[]=[
  [126.752,-140.192,92.070],[-134.368,100.448,-33.594],
  [63.264,-137.632,88.902],[132.896,-80.288,125.862],[72.992,42.592,-5.082],
  [28.448,70.240,138.534],[-95.456,45.664,76.230],[-88.8,4.192,87.846],
  [-288.992,-11.68,80.454],[-356.576,150.112,93.126],[-326.88,309.856,.198],
  [-101.6,375.904,-33.594],[171.808,-19.360,.198],[136.992,26.72,138.534],
  [257.824,104.544,49.83],[420.128,241.76,77.286],[110.88,437.856,52.998],
  [244,394.336,87.846],[399.136,438.88,49.83],[-50.912,251.488,-33.594],
  [-56.032,437.856,-31.482],[-337.632,303.2,65.67],[-190.176,-43.936,139.59],
]

export function branches(medial:ReturnType<typeof axes>,projection:Matrix4){
  const paths=terminals.map(([x,y,z])=>medial.trace(x,y,z))
  for(const path of paths)medial.crossings.add(path.at(-1)!)
  return paths.map(path=>medial.sample(projection,path))
}
