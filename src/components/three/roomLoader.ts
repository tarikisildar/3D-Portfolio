import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import type { Chapter } from '@/data/chapters'
import { packedFile, roomFile } from '@/data/chapters/files'
import { downloads, unpack } from './arrival/downloads'
import { Lightmaps } from './apartment/lightmaps'
import { LightRig } from './apartment/lightRig'
import { lightStore } from './apartment/lightStore'
import { openLinkedView } from './apartment/viewLink'

/**
 * Everything about loading a room that needs three.js. Kept out of
 * ModelContext, which every page has in its first bundle.
 */
export type LoadedRoom = {
  /** The chapter's `model` this was loaded from. */
  model: string
  scene: THREE.Group
  /** The baked light, for rooms that have it; decides how the room is drawn. */
  maps: Lightmaps | null
}

/** Release every GPU resource a room holds. */
export function disposeRoom({ scene, maps }: LoadedRoom) {
  const textures = new Set<THREE.Texture>()

  scene.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return

    child.geometry?.dispose()

    const materials: THREE.Material[] = Array.isArray(child.material)
      ? child.material
      : child.material
        ? [child.material]
        : []

    for (const material of materials) {
      // Collect every texture slot, not just `map` — the palette pipeline also
      // produces emissive and metallic-roughness maps, and leaking those would
      // defeat the point of unloading a chapter before loading the next.
      for (const value of Object.values(material)) {
        if (value instanceof THREE.Texture) textures.add(value)
      }
      material.dispose()
    }
  })

  for (const texture of textures) texture.dispose()
  maps?.dispose()
}

/** Runtime prep. All the heavy lifting already happened at build time. */
function prepareScene(scene: THREE.Group) {
  scene.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.frustumCulled = true
      // Opting in is required: the Canvas enables the shadow map and the key
      // light casts, but three ignores both unless the meshes say so.
      child.castShadow = true
      child.receiveShadow = true
      // The room never moves, so per-frame matrix recomputation is wasted work.
      child.matrixAutoUpdate = false
      child.updateMatrix()
    }
  })
  scene.updateMatrixWorld(true)
}

async function loadScene(path: string): Promise<THREE.Group> {
  const loader = new GLTFLoader()
  // Geometry is meshopt-compressed by the asset pipeline. This is a REQUIRED
  // glTF extension, so without the decoder the load hard-fails.
  loader.setMeshoptDecoder(MeshoptDecoder)

  const whole = roomFile(path)
  const packed = typeof DecompressionStream === 'undefined' ? null : packedFile(path)
  const file = packed ?? whole
  const data = await downloads()
    .get(file.url, file.size, true)
    .then(unpack)
    // Whatever went wrong with the small copy, the original is still there.
    .catch((error) => {
      if (!packed) throw error
      return downloads().get(whole.url, whole.size, true).then((blob) => blob.arrayBuffer())
    })
  downloads().drop(file.url)
  const gltf = await loader.parseAsync(data, '')
  return gltf.scene
}

/**
 * Open a room's baked light and start on what it takes to show the room at this
 * time of day, alongside the model rather than after it.
 */
async function loadLight(baked: NonNullable<Chapter['baked']>): Promise<Lightmaps> {
  const maps = await Lightmaps.open(baked.light)
  const known = Object.keys(baked.lamps)
  const place = (id: string) => (known.includes(id) ? known.indexOf(id) : known.length)
  lightStore.setLamps(
    [...maps.groups.values()]
      .filter((g) => g.kind === 'lamp')
      .sort((a, b) => place(a.id) - place(b.id))
      .map(({ id }) => ({
        id,
        label: baked.lamps[id]?.label ?? id[0].toUpperCase() + id.slice(1),
        evening: baked.lamps[id]?.evening ?? false,
      }))
  )
  openLinkedView()
  // A head start only: ApartmentRoom decides how long to wait for them, and a
  // map that does not come must not keep the room away.
  void maps.fetch(LightRig.first(maps, lightStore.get()), true).catch(() => {})
  return maps
}

export async function loadRoom(model: string, baked: Chapter['baked']): Promise<LoadedRoom> {
  const [scene, maps] = await Promise.all([loadScene(model), baked ? loadLight(baked) : null])
  prepareScene(scene)
  return { model, scene, maps }
}
