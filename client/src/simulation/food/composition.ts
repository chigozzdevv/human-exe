import foods from '../../../../data/parameters/foods.json' with {type:'json'}

export type Portion={title:string,ingredients:number[],light:string,liquid?:boolean}
export const {serving,credit}=foods
export function composition(portion:Portion) {
  const ids=portion.ingredients
  if(!portion.title||!/^#[0-9a-f]{6}$/i.test(portion.light)||!Array.isArray(ids)||!ids.length||
    ids.some(id=>!Number.isInteger(id)||!Object.hasOwn(foods.rows,id)))throw Error('Invalid food reference')
  const range=ids.map(id=>foods.rows[String(id) as keyof typeof foods.rows])
  const amount=(key:'carbohydrate'|'fiber'|'protein'|'fat'|'water')=>
    range.reduce((total,row)=>total+row[key],0)*serving.grams/(range.length*100)
  const fiber=amount('fiber')
  const carb=amount('carbohydrate')-fiber
  const protein=amount('protein')
  const fat=amount('fat')
  const water=amount('water')
  if([carb,protein,fat,water,fiber].some(x=>!(x>=0&&x<=serving.grams))||!carb)
    throw RangeError('Unexpected nutrient amount')
  return {carb,protein,fat,water,fiber,portion}
}
export type Serving=ReturnType<typeof composition>
