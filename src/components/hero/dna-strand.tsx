'use client'
import { useRef, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGSAP } from '@gsap/react'
import gsap from 'gsap'
import * as THREE from 'three'

interface DNAStrandProps {
  onComplete?: () => void
  mouseRef?: React.MutableRefObject<{ x: number; y: number }>
}

// Single helix strand as a tube along a helical path
function HelixStrand({ offset, color }: { offset: number; color: string }) {
  const meshRef = useRef<THREE.Mesh>(null)
  const turns  = 4
  const points = 200

  const curve = useMemo(() => {
    const pts: THREE.Vector3[] = []
    for (let i = 0; i < points; i++) {
      const t     = (i / points) * turns * Math.PI * 2
      const y     = (i / points) * 10 - 5
      const x     = Math.cos(t + offset) * 0.35
      const z     = Math.sin(t + offset) * 0.35
      pts.push(new THREE.Vector3(x, y, z))
    }
    return new THREE.CatmullRomCurve3(pts)
  }, [offset])

  return (
    <mesh ref={meshRef}>
      <tubeGeometry args={[curve, points, 0.04, 8, false]} />
      <meshStandardMaterial
        color={color}
        emissive={color}
        emissiveIntensity={1.5}
        metalness={0.3}
        roughness={0.2}
        transparent
        opacity={0.9}
      />
    </mesh>
  )
}

// Nucleotide pairs (rungs of the ladder)
function Nucleotides() {
  const meshRef = useRef<THREE.InstancedMesh>(null)
  const count   = 20

  const matrix  = useMemo(() => {
    const m = new THREE.Matrix4()
    const turns = 4
    return Array.from({ length: count }, (_, i) => {
      const t = (i / count) * turns * Math.PI * 2
      const y = (i / count) * 10 - 5
      const x1 = Math.cos(t) * 0.35
      const z1 = Math.sin(t) * 0.35
      const x2 = Math.cos(t + Math.PI) * 0.35
      const z2 = Math.sin(t + Math.PI) * 0.35
      // midpoint + direction
      const mid = new THREE.Vector3((x1 + x2) / 2, y, (z1 + z2) / 2)
      const dir = new THREE.Vector3(x2 - x1, 0, z2 - z1).normalize()
      m.identity()
      const q = new THREE.Quaternion()
      q.setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir)
      m.makeRotationFromQuaternion(q)
      m.setPosition(mid)
      return m.clone()
    })
  }, [count])

  const colors = useMemo(() => {
    const palette = ['#00F5C4', '#FF3CAC', '#B721FF', '#FFD700']
    return Array.from({ length: count }, (_, i) => new THREE.Color(palette[i % palette.length]))
  }, [count])

  return (
    <>
      {matrix.map((m, i) => (
        <mesh key={i} matrix={m} matrixAutoUpdate={false}>
          <capsuleGeometry args={[0.025, 0.6, 4, 8]} />
          <meshStandardMaterial
            color={colors[i]}
            emissive={colors[i]}
            emissiveIntensity={2}
            metalness={0.2}
            roughness={0.3}
            transparent
            opacity={0.95}
          />
        </mesh>
      ))}
    </>
  )
}

export default function DNAStrand({ onComplete, mouseRef }: DNAStrandProps) {
  const groupRef   = useRef<THREE.Group>(null)
  const wrapperRef = useRef<THREE.Group>(null)

  useFrame(({ clock }) => {
    if (!wrapperRef.current) return
    const t = clock.getElapsedTime()

    // Gentle rotation
    wrapperRef.current.rotation.y = t * 0.4

    // Mouse parallax
    if (mouseRef?.current && groupRef.current) {
      groupRef.current.rotation.y = mouseRef.current.x * 0.06
      groupRef.current.position.x = mouseRef.current.x * 0.2
    }
  })

  useGSAP(() => {
    if (!groupRef.current) return

    // Start hidden, rise and fade in
    gsap.fromTo(
      groupRef.current.position,
      { y: -8 },
      { y: 0, duration: 2.5, ease: 'power3.out', delay: 0.2, onComplete }
    )
    gsap.fromTo(
      groupRef.current,
      { visible: false },
      { visible: true, duration: 0 }
    )
  }, [])

  return (
    <group ref={groupRef} visible={false}>
      <group ref={wrapperRef}>
        {/* Strand 1 — cyan */}
        <HelixStrand offset={0}       color="#00F5C4" />
        {/* Strand 2 — pink */}
        <HelixStrand offset={Math.PI} color="#FF3CAC" />
        {/* Nucleotide rungs */}
        <Nucleotides />

        {/* Core glow */}
        <mesh>
          <cylinderGeometry args={[0.06, 0.06, 10, 8]} />
          <meshBasicMaterial
            color="#B721FF"
            transparent
            opacity={0.3}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      </group>
    </group>
  )
}
