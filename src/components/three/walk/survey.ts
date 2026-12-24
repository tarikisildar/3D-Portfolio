import * as THREE from 'three'
import type { FloorPlan } from '@/data/chapters'
import { Ground, type Spot } from './ground'

/** Not in anybody's way, whatever their height. */
const NOT_IN_THE_WAY = new Set(['ceiling', 'cut_cap', 'private', 'outside'])

/**
 * Measure a room for walking: everything the model puts between knee and head
 * is an obstacle, so the furniture can be moved in Blender and nothing has to
 * be drawn a second time. The floor plan adds what the model leaves open,
 * the rooms that are only hatched.
 */
export function survey(
  meshes: { mesh: THREE.Mesh; name: string }[],
  toRoom: THREE.Matrix4,
  plan: FloorPlan,
  starts: Spot[]
) {
  const ground = new Ground(plan.extent)
  const matrix = new THREE.Matrix4()
  const v = new THREE.Vector3()
  const corners = new Float32Array(9)
  for (const { mesh, name } of meshes) {
    if (NOT_IN_THE_WAY.has(name)) continue
    const { position } = mesh.geometry.attributes
    const { index } = mesh.geometry
    matrix.multiplyMatrices(toRoom, mesh.matrixWorld)
    const points = new Float32Array(position.count * 3)
    for (let i = 0; i < position.count; i++) v.fromBufferAttribute(position, i).applyMatrix4(matrix).toArray(points, i * 3)
    const count = index ? index.count : position.count
    for (let i = 0; i < count; i += 3) {
      for (let k = 0; k < 3; k++) {
        const at = (index ? index.getX(i + k) : i + k) * 3
        corners[k * 3] = points[at]
        corners[k * 3 + 1] = points[at + 1]
        corners[k * 3 + 2] = points[at + 2]
      }
      ground.triangle(corners)
    }
  }
  plan.walls.forEach((wall) => ground.wall(wall))
  plan.closed.forEach((room) => ground.wall(room))
  return ground.finish(starts)
}
