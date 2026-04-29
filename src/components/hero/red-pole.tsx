'use client'
import { useRef, useEffect, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGSAP } from '@gsap/react'
import gsap from 'gsap'
import * as THREE from 'three'

interface RedPoleProps {
  onComplete?: () => void
  mouseRef?: React.MutableRefObject<{ x: number; y: number }>
}

// Spark particle system
function Sparks({ active }: { active: boolean }) {
  const ref = useRef<THREE.Points>(null)
  const count = 80

  const { positions, velocities } = (() => {
    const pos = new Float32Array(count * 3)
    const vel = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      pos[i * 3]     = (Math.random() - 0.5) * 0.5
      pos[i * 3 + 1] = Math.random() * 6 - 3
      pos[i * 3 + 2] = (Math.random() - 0.5) * 0.5
      vel[i * 3]     = (Math.random() - 0.5) * 0.04
      vel[i * 3 + 1] = Math.random() * 0.06 + 0.02
      vel[i * 3 + 2] = (Math.random() - 0.5) * 0.04
    }
    return { positions: pos, velocities: vel }
  })()

  useFrame(() => {
    if (!ref.current || !active) return
    const pos = ref.current.geometry.attributes.position.array as Float32Array
    for (let i = 0; i < count; i++) {
      pos[i * 3]     += velocities[i * 3]
      pos[i * 3 + 1] += velocities[i * 3 + 1]
      pos[i * 3 + 2] += velocities[i * 3 + 2]
      // Reset particles that drift too far
      if (pos[i * 3 + 1] > 5) {
        pos[i * 3]     = (Math.random() - 0.5) * 0.5
        pos[i * 3 + 1] = -3
        pos[i * 3 + 2] = (Math.random() - 0.5) * 0.5
      }
    }
    ref.current.geometry.attributes.position.needsUpdate = true
  })

  if (!active) return null

  return (
    <points ref={ref}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" count={count} array={positions} itemSize={3} />
      </bufferGeometry>
      <pointsMaterial
        color="#FF6B00"
        size={0.08}
        sizeAttenuation
        transparent
        opacity={0.9}
        blending={THREE.AdditiveBlending}
        depthWrite={false}
      />
    </points>
  )
}

export default function RedPole({ onComplete, mouseRef }: RedPoleProps) {
  const groupRef   = useRef<THREE.Group>(null)
  const poleRef    = useRef<THREE.Mesh>(null)
  const glowRef    = useRef<THREE.Mesh>(null)
  const scanRef    = useRef<THREE.Mesh>(null)
  const [sparksActive, setSparksActive] = useState(false)

  // Scan line animation
  useFrame(({ clock }) => {
    if (!groupRef.current) return
    const t = clock.getElapsedTime()

    // Circuit pulse on pole emissive
    if (poleRef.current) {
      const mat = poleRef.current.material as THREE.MeshStandardMaterial
      mat.emissiveIntensity = 0.4 + Math.sin(t * 8) * 0.3
    }

    // Glow pulse
    if (glowRef.current) {
      const mat = glowRef.current.material as THREE.MeshBasicMaterial
      mat.opacity = 0.08 + Math.sin(t * 3) * 0.04
    }

    // Mouse parallax
    if (mouseRef?.current) {
      groupRef.current.rotation.y = mouseRef.current.x * 0.08
      groupRef.current.position.x = mouseRef.current.x * 0.3
    }
  })

  useGSAP(() => {
    if (!groupRef.current || !poleRef.current) return

    setSparksActive(true)

    const tl = gsap.timeline({ onComplete })

    // Phase 1: Pole rises from below (0-2.5s)
    tl.fromTo(
      groupRef.current.position,
      { y: -12 },
      { y: 0, duration: 2.0, ease: 'power3.out' }
    )
    // Scale up with snap
    .fromTo(
      groupRef.current.scale,
      { y: 0 },
      { y: 1, duration: 2.0, ease: 'elastic.out(1, 0.5)' },
      '<'
    )
    // Scan line sweeps up the pole
    .fromTo(
      scanRef.current!.position,
      { y: -5 },
      { y: 5, duration: 1.5, ease: 'power2.inOut' },
      0.3
    )
    .to(scanRef.current!, { opacity: 0, duration: 0.3 }, 1.8)

  }, [])

  return (
    <group ref={groupRef} position={[0, 0, 0]}>
      {/* Main pole body */}
      <mesh ref={poleRef} position={[0, 0, 0]}>
        <cylinderGeometry args={[0.08, 0.12, 10, 16]} />
        <meshStandardMaterial
          color="#CC0000"
          emissive="#FF2200"
          emissiveIntensity={0.5}
          metalness={0.9}
          roughness={0.15}
          envMapIntensity={1.5}
        />
      </mesh>

      {/* Pole glow halo */}
      <mesh ref={glowRef} position={[0, 0, 0]}>
        <cylinderGeometry args={[0.3, 0.4, 10.2, 16]} />
        <meshBasicMaterial
          color="#FF2200"
          transparent
          opacity={0.08}
          side={THREE.BackSide}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      {/* Segment rings — decorative construction details */}
      {[-3, -1, 0, 1, 3].map((y, i) => (
        <mesh key={i} position={[0, y, 0]}>
          <torusGeometry args={[0.14, 0.025, 8, 24]} />
          <meshStandardMaterial
            color="#FF4400"
            emissive="#FF6600"
            emissiveIntensity={1.2}
            metalness={1}
            roughness={0.1}
          />
        </mesh>
      ))}

      {/* Scan line beam */}
      <mesh ref={scanRef} position={[0, -5, 0]}>
        <ringGeometry args={[0, 0.5, 32]} />
        <meshBasicMaterial
          color="#FF8800"
          transparent
          opacity={0.8}
          side={THREE.DoubleSide}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      {/* Base energy disk */}
      <mesh position={[0, -5, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.1, 1.5, 64]} />
        <meshBasicMaterial
          color="#FF2200"
          transparent
          opacity={0.25}
          side={THREE.DoubleSide}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      {/* Sparks */}
      <Sparks active={sparksActive} />
    </group>
  )
}
