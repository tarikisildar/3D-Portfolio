'use client'

import { useEffect, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import type { Chapter } from '@/data/chapters'
import type { ApartmentView } from '../apartment/apartmentView'
import type { LightRig } from '../apartment/lightRig'
import type { Lightmaps } from '../apartment/lightmaps'
import { reducedMotion } from '../motion'
import { rigState } from '../rigState'
import { Look } from './look'
import { session } from './session'
import { Table } from './table'

/**
 * Where on the worktop it is played, in metres of the room: the free stretch at
 * the other end from where the coffee things really stand, so that nothing is
 * in the picture twice. See coffee_corner() in models-src/apartment/kitchen.py.
 */
const PLACE = new THREE.Vector3(1.17, 0.905, -1.42)

type Props = { view: ApartmentView; rig: LightRig; maps: Lightmaps; room: THREE.Object3D; chapter: Chapter }

/** The things on the worktop, stepped while there is something to see. */
export function Scene({ view, rig, maps, room, chapter }: Props) {
  const holder = useRef<THREE.Group>(null)
  const invalidate = useThree((s) => s.invalidate)
  const get = useThree((s) => s.get)
  const [table, setTable] = useState<Table | null>(null)

  useEffect(() => {
    const group = holder.current
    if (!group) return
    group.updateWorldMatrix(true, true)
    room.updateWorldMatrix(true, false)
    const look = new Look(view.uniforms, maps, room, PLACE)
    const made = new Table(look)
    group.add(made.root)
    let over = false
    const { gl, scene, camera } = get()
    // Compiled before anything moves, so the first beans fall without a hitch.
    const compiled = gl.compileAsync(made.root, camera, scene).catch(() => {})
    void compiled.then(() => {
      if (over) return
      setTable(made)
      session.attach(made, get().camera, invalidate)
    })
    return () => {
      over = true
      setTable(null)
      session.detach()
      group.remove(made.root)
      // three keeps asking after programs it is still compiling.
      void compiled.then(() => {
        made.dispose()
        look.dispose(gl)
      })
      invalidate()
    }
  }, [view, maps, room, get, invalidate])

  useFrame((state, delta) => {
    if (!table) return
    const { width, height } = state.size
    if (session.size.width !== width || session.size.height !== height) session.size = { width, height }
    // Read on, and it waits: nothing is drawn under a page.
    if (window.scrollY > rigState.stage) return
    const eye = table.root.worldToLocal(_eye.setFromMatrixPosition(state.camera.matrixWorld))
    if (session.step(delta, eye, 1 - rig.night, reducedMotion())) invalidate()
  })

  const { position, scale, rotation } = chapter.transform
  return (
    <group position={position} scale={scale} rotation={rotation}>
      <group ref={holder} position={PLACE} rotation-y={Math.PI} visible={table !== null} />
    </group>
  )
}

const _eye = new THREE.Vector3()
