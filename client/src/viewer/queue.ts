export function queue<T extends {total:number}>() {
  const heap:T[]=[]
  function push(next:T) {
    let i=heap.length
    heap.push(next)
    while(i){
      const j=(i-1)>>1
      if(heap[j].total<=next.total)break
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
        const j=l+1<heap.length&&heap[l+1].total<heap[l].total?l+1:l
        if(tail.total<=heap[j].total)break
        heap[i]=heap[j]
        i=j
      }
      heap[i]=tail
    }
    return head
  }
  return {push,pop,heap}
}
