import { Box3, Plane, Ray, Triangle, Vector3, type Mesh } from 'three'
import { positions } from './source.ts'

type Node = { box: Box3, faces: Triangle[] } | { box: Box3, left: Node, right: Node }

function index(faces: Triangle[]): Node {
  const box = new Box3()
  for (const f of faces) box.expandByPoint(f.a).expandByPoint(f.b).expandByPoint(f.c)
  if (faces.length < 10) return { box, faces }
  const { x, y, z } = box.getSize(new Vector3())
  const axis = x > y && x > z ? 'x' : y > z ? 'y' : 'z'
  const sum = (t: Triangle) => t.a[axis] + t.b[axis] + t.c[axis]
  faces.sort((a,b) => sum(a) - sum(b))
  const mid = faces.length >> 1
  return { box, left: index(faces.slice(0,mid)), right: index(faces.slice(mid)) }
}

export function wall(mesh: Mesh) {
  const ix = mesh.geometry.index!.array
  const v = positions(mesh)
  const faces: Triangle[] = []
  for (let i = 0; i < ix.length; i+=3) faces.push(new Triangle(v[ix[i]],v[ix[i+1]],v[ix[i+2]]))
  const ids = new Map(faces.map((t, i) => [t, i]))
  const root = index(faces)
  const ray = new Ray(), hit = new Vector3(), temp = new Vector3()
  const plane = new Plane()
  function sections(point: Vector3, normal: Vector3, reach: number) {
    plane.setFromNormalAndCoplanarPoint(normal, point)
    const groups = new Map<string, Vector3[]>()
    const coord = (v: Vector3) => v.toArray().map(n => Math.round(n * 100)).join(',')
    function visit(node: Node) {
      if (!node.box.intersectsPlane(plane) || node.box.distanceToPoint(point) > reach) return
      if (!('faces' in node)) { visit(node.left); visit(node.right); return }
      for (const t of node.faces) {
        const a = plane.distanceToPoint(t.a), b = plane.distanceToPoint(t.b), c = plane.distanceToPoint(t.c)
        if ((a > 0) === (b > 0) && (a > 0) === (c > 0)) continue
        const ends: Vector3[] = []
        function cut(p: Vector3, q: Vector3, d: number, e: number) {
          if ((d > 0) !== (e > 0)) ends.push(new Vector3().lerpVectors(p, q, d/(d-e)))
        }
        cut(t.a, t.b, a, b); cut(t.b, t.c, b, c); cut(t.c, t.a, c, a)
        const [x, y] = ends
        if (x.distanceTo(point) > reach && y.distanceTo(point) > reach) continue
        const ax = coord(x), by = coord(y)
        const first = groups.get(ax), second = groups.get(by)
        const ring = first ?? second ?? []
        if (first && second && first !== second) {
          first.push(...second)
          for (const p of second) groups.set(coord(p), first)
        }
        if (!first) ring.push(x)
        if (!second) ring.push(y)
        groups.set(ax, ring)
        groups.set(by, ring)
      }
    }
    visit(root)
    const sections = []
    for (const ring of new Set(groups.values())) {
      if (ring.length < 4) continue
      const center = new Box3().setFromPoints(ring).getCenter(new Vector3())
      plane.projectPoint(center, center)
      const radii = ring.map(p => p.distanceTo(center))
      const outer = Math.max(...radii), r = Math.min(...radii)
      if (r < .25 || outer > 19 || outer > r * 3 || center.distanceTo(point) > reach) continue
      sections.push({ center, r, roundness: r/outer })
    }
    return sections
  }

  function depth(p: Vector3) {
    let nearest = Infinity
    function visit(node: Node) {
      if (node.box.distanceToPoint(p) >= nearest) return
      if ('faces' in node) {
        for (const f of node.faces) nearest = Math.min(nearest, f.closestPointToPoint(p, temp).distanceTo(p))
      } else if (node.left.box.distanceToPoint(p) < node.right.box.distanceToPoint(p)) {
        visit(node.left); visit(node.right)
      } else {
        visit(node.right); visit(node.left)
      }
    }
    visit(root)
    return nearest
  }

  function cast(origin: Vector3, dir: Vector3, limit: number) {
    ray.origin.copy(origin)
    ray.direction.copy(dir)
    let distance = limit, triangle: Triangle | undefined
    function visit(node: Node) {
      if (node.box.distanceToPoint(origin) > distance || !ray.intersectsBox(node.box)) return
      if (!('faces' in node)) { visit(node.left); visit(node.right); return }
      for (const f of node.faces) {
        if (!ray.intersectTriangle(f.a, f.b, f.c, false, hit)) continue
        const d = hit.distanceTo(origin)
        if (d < distance) { distance = d; triangle = f }
      }
    }
    visit(root)
    if (!triangle) return
    const weights = triangle.getBarycoord(ray.at(distance, temp), new Vector3())
    if (weights) return { distance, facet: ids.get(triangle)!, u: weights.x, v: weights.y }
  }
  const directions=[new Vector3(.173,.052,1),new Vector3(-.312,.187,-1),new Vector3(1,.143,-.129)]
  function contains(p:Vector3) {
    ray.origin.copy(p)
    let votes=0
    for(const dir of directions){
      ray.direction.copy(dir)
      let winding=0
      function visit(node:Node) {
        if(!ray.intersectsBox(node.box))return
        if(!('faces' in node)){visit(node.left);visit(node.right);return}
        for(const t of node.faces)if(ray.intersectTriangle(t.a,t.b,t.c,false,hit))winding+=Math.sign(t.getNormal(temp).dot(dir))
      }
      visit(root)
      votes+=winding?1:-1
      if(Math.abs(votes)>1)break
    }
    return votes>0
  }
  return { sections, depth, cast, contains, box: root.box }
}
export type Wall = ReturnType<typeof wall>
