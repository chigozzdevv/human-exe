export function queue<T extends {total:number}>(tie?:(a:T,b:T)=>number) {
  const heap:T[]=[]
  function before(a:T,b:T) {
    return a.total<b.total||a.total===b.total&&!!tie&&tie(a,b)<0
  }
  function push(next:T) {
    let i=heap.length
    heap.push(next)
    while(i){
      const j=(i-1)>>1
      if(!before(next,heap[j]))break
      heap[i]=heap[j]
      i=j
    }
    heap[i]=next
  }
  function pop(){
    const head=heap[0],tail=heap.pop()!
    if(heap.length){
      let i=0
      while(i*2+1<heap.length){
        const l=i*2+1
        const j=l+1<heap.length&&before(heap[l+1],heap[l])?l+1:l
        if(!before(heap[j],tail))break
        heap[i]=heap[j]
        i=j
      }
      heap[i]=tail
    }
    return head
  }
  return {push,pop,heap}
}
