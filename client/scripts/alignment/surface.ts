import { Box3, Ray, Triangle, Vector3, type Mesh } from 'three'

export function vertices(mesh: Mesh, expansion = 0) {
  const { position, delta } = mesh.geometry.attributes
  const change = new Vector3()
  return Array.from({ length: position.count }, (_, i) => {
    const point = new Vector3().fromBufferAttribute(position, i)
    if (expansion && delta) point.addScaledVector(change.fromBufferAttribute(delta, i), expansion)
    return point.applyMatrix4(mesh.matrixWorld).multiplyScalar(1000)
  })
}

export function triangles(mesh: Mesh, points = vertices(mesh)) {
  const indices = mesh.geometry.index!.array
  const faces: Triangle[] = []
  for (let i = 0; i < indices.length; i += 3)
    faces.push(new Triangle(points[indices[i]], points[indices[i + 1]], points[indices[i + 2]]))
  return faces
}

// Use the outer component for containment because the male skin has an inward-facing lining.
export function outerShell(faces: Triangle[]) {
  const parent = new Map<Vector3, Vector3>()
  function root(v: Vector3): Vector3 {
    const p = parent.get(v)
    if (!p) return v
    const r = root(p)
    parent.set(v, r)
    return r
  }
  for (const { a, b, c } of faces) {
    const first = root(a)
    for (const other of [root(b), root(c)]) if (other !== first) parent.set(other, first)
  }
  const volume = new Map<Vector3, number>()
  const normal = new Vector3()
  for (const { a, b, c } of faces) {
    const key = root(a)
    volume.set(key, (volume.get(key) ?? 0) + a.dot(normal.crossVectors(b, c)))
  }
  const largest = [...volume].sort((a, b) => b[1] - a[1])[0][0]
  return faces.filter(face => root(face.a) === largest)
}

type Node = { box: Box3, faces: Triangle[] } | { box: Box3, left: Node, right: Node }

function tree(faces: Triangle[]): Node {
  const box = new Box3()
  for (const f of faces) box.expandByPoint(f.a).expandByPoint(f.b).expandByPoint(f.c)
  if (faces.length <= 10) return { box, faces }
  const { x, y, z } = box.getSize(new Vector3())
  const axis = x >= y && x >= z ? 'x' : y > z ? 'y' : 'z'
  const center = (f: Triangle) => f.a[axis] + f.b[axis] + f.c[axis]
  faces.sort((a, b) => center(a) - center(b))
  const mid = faces.length >> 1
  return { box, left: tree(faces.slice(0, mid)), right: tree(faces.slice(mid)) }
}

export function surface(faces: Triangle[]) {
  const root = tree(faces.filter(face => face.getArea() > 1e-10))
  const ray = new Ray(), hit = new Vector3(), bounds = new Box3()
  const directions = [new Vector3(.173, .052, 1), new Vector3(-.312, .187, -1), new Vector3(1, .143, -.129)]

  function crossings(node: Node): number {
    if (!ray.intersectsBox(node.box)) return 0
    if (!('faces' in node)) return crossings(node.left) + crossings(node.right)
    let count = 0
    for (const t of node.faces) if (ray.intersectTriangle(t.a, t.b, t.c, false, hit)) count++
    return count
  }

  // Use a third ray to break ties at shared edges.
  function inside(p: Vector3) {
    ray.origin.copy(p)
    let votes = 0
    for (const direction of directions) {
      ray.direction.copy(direction)
      votes += crossings(root) % 2 === 1 ? 1 : -1
      if (Math.abs(votes) >= 2) break
    }
    return votes > 0
  }

  const check=new Vector3()
  function crosses(a: Vector3, b: Vector3, t: Triangle) {
    ray.origin.copy(a)
    ray.direction.subVectors(b, a)
    if(!ray.intersectTriangle(t.a,t.b,t.c,false,hit)||hit.distanceToSquared(a)>a.distanceToSquared(b))return false
    // Verify the hit on nearly parallel triangles where the ray denominator loses precision.
    return t.closestPointToPoint(hit,check).distanceToSquared(hit)<1e-15
  }

  const edgesCross = (f: Triangle, t: Triangle) =>
    crosses(f.a, f.b, t) || crosses(f.b, f.c, t) || crosses(f.c, f.a, t)

  function intersects(face: Triangle) {
    bounds.makeEmpty().expandByPoint(face.a).expandByPoint(face.b).expandByPoint(face.c)
    function visit(node: Node): boolean {
      if (!node.box.intersectsBox(bounds)) return false
      if (!('faces' in node)) return visit(node.left) || visit(node.right)
      for (const t of node.faces) {
        if (t.a === face.a || t.b === face.a || t.c === face.a ||
            t.a === face.b || t.b === face.b || t.c === face.b ||
            t.a === face.c || t.b === face.c || t.c === face.c) continue
        if (bounds.intersectsTriangle(t) && (edgesCross(face, t) || edgesCross(t, face))) return true
      }
      return false
    }
    return visit(root)
  }
  function nearest(p:Vector3,point:Vector3,normal:Vector3,limit=Infinity) {
    let min=limit
    function visit(node:Node) {
      if(node.box.distanceToPoint(p)>min) return
      if('faces' in node) {
        for(const triangle of node.faces) {
          triangle.closestPointToPoint(p,hit)
          const d=hit.distanceTo(p)
          if(d>=min) continue
          min=d
          point.copy(hit)
          triangle.getNormal(normal)
        }
      } else if(node.left.box.distanceToPoint(p)<=node.right.box.distanceToPoint(p)) {
        visit(node.left)
        visit(node.right)
      } else {
        visit(node.right)
        visit(node.left)
      }
    }
    visit(root)
    return min
  }

  function distance(origin:Vector3,direction:Vector3,limit=Infinity) {
    ray.set(origin,direction)
    let min=limit
    function visit(node:Node) {
      if(!ray.intersectsBox(node.box)||node.box.distanceToPoint(origin)>=min)return
      if('faces' in node) {
        for(const t of node.faces)if(ray.intersectTriangle(t.a,t.b,t.c,false,hit))min=Math.min(min,hit.distanceTo(origin))
      }else{
        visit(node.left)
        visit(node.right)
      }
    }
    visit(root)
    return min
  }

  function junction(face:Triangle,point:Vector3){
    if(!intersects(face))return false
    point.copy(hit)
    return true
  }
  return { faces, intersects, inside, nearest, distance, junction }
}
