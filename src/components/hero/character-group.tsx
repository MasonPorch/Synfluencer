'use client'
import { useRef, useMemo } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { useTexture, RoundedBox } from '@react-three/drei'
import { useGSAP } from '@gsap/react'
import gsap from 'gsap'
import * as THREE from 'three'

// Character data
const CHARACTERS = [
  { id: 'saigon',  name: 'Saigon',  role: 'Founder',         x: 0,    delay: 0,    color: '#FF3CAC' },
  { id: 'mikey',   name: 'Mikey',   role: 'Co-Founder',      x: 0,    delay: 0.8,  color: '#B721FF' },
  { id: 'mason',   name: 'Mason',   role: 'Director',        x: -2.2, delay: 1.6,  color: '#00F5C4' },
  { id: 'isaiah',  name: 'Isaiah',  role: 'Marketing',       x: -4.4, delay: 2.0,  color: '#FFD700' },
  { id: 'jack',    name: 'Jack',    role: 'Marketing',       x: 2.2,  delay: 1.6,  color: '#00F5C4' },
  { id: 'peter',   name: 'Peter',   role: 'Marketing',       x: 4.4,  delay: 2.0,  color: '#FF3CAC' },
]

interface CharCardProps {
  char: typeof CHARACTERS[0]
  index: number
}

function CharCard({ char, index }: CharCardProps) {
  const groupRef = useRef<THREE.Group>(null)
  const ringRef  = useRef<THREE.Mesh>(null)
  const glowRef  = useRef<THREE.Mesh>(null)

  // Idle breathing animation
  useFrame(({ clock }) => {
    if (!groupRef.current) return
    const t = clock.getElapsedTime()
    groupRef.current.position.y = Math.sin(t * 0.8 + index * 0.9) * 0.06
    groupRef.current.rotation.y = Math.sin(t * 0.3 + index * 0.5) * 0.04

    if (ringRef.current) {
      ringRef.current.rotation.z = t * (index % 2 === 0 ? 0.5 : -0.5)
      const mat = ringRef.current.material as THREE.MeshBasicMaterial
      mat.opacity = 0.3 + Math.sin(t * 2 + index) * 0.15
    }
    if (glowRef.current) {
      const mat = glowRef.current.material as THREE.MeshBasicMaterial
      mat.opacity = 0.08 + Math.sin(t * 1.5 + index * 0.7) * 0.04
    }
  })

  useGSAP(() => {
    if (!groupRef.current) return
    // Enter from below with energy burst
    gsap.fromTo(
      groupRef.current.position,
      { y: -8 },
      { y: 0.5, duration: 1.2, ease: 'back.out(1.4)', delay: char.delay }
    )
    gsap.fromTo(
      groupRef.current,
      { visible: false },
      { visible: true, duration: 0, delay: char.delay }
    )
  }, [])

  const color = new THREE.Color(char.color)

  return (
    <group ref={groupRef} position={[char.x, 0.5, 0]} visible={false}>
      {/* Avatar portrait card */}
      <RoundedBox args={[1.2, 1.6, 0.08]} radius={0.1} smoothness={4}>
        <meshStandardMaterial
          color="#0D0020"
          emissive={char.color}
          emissiveIntensity={0.08}
          metalness={0.8}
          roughness={0.2}
          transparent
          opacity={0.95}
        />
      </RoundedBox>

      {/* Glowing border ring */}
      <mesh ref={ringRef} position={[0, 0, 0.05]}>
        <ringGeometry args={[0.55, 0.65, 64]} />
        <meshBasicMaterial
          color={char.color}
          transparent
          opacity={0.4}
          side={THREE.DoubleSide}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      {/* Avatar circle */}
      <mesh position={[0, 0.2, 0.05]}>
        <circleGeometry args={[0.42, 64]} />
        <meshStandardMaterial
          color={char.color}
          emissive={char.color}
          emissiveIntensity={0.2}
          metalness={0.5}
          roughness={0.4}
        />
      </mesh>

      {/* Initial letter on avatar */}
      {/* Rim glow plane behind card */}
      <mesh ref={glowRef} position={[0, 0, -0.1]}>
        <planeGeometry args={[1.8, 2.2]} />
        <meshBasicMaterial
          color={char.color}
          transparent
          opacity={0.1}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      {/* Bottom info strip */}
      <RoundedBox args={[1.2, 0.35, 0.09]} radius={0.05} smoothness={4} position={[0, -0.63, 0]}>
        <meshStandardMaterial
          color={char.color}
          emissive={char.color}
          emissiveIntensity={0.4}
          metalness={0.9}
          roughness={0.1}
        />
      </RoundedBox>

      {/* Entry burst particle — spawns on appear then fades */}
      <mesh position={[0, 0, -0.2]}>
        <ringGeometry args={[0, 2.5, 32]} />
        <meshBasicMaterial
          color={char.color}
          transparent
          opacity={0}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          ref={(m) => {
            if (!m) return
            gsap.fromTo(
              m,
              { opacity: 0.6 } as any,
              { opacity: 0, duration: 0.8, delay: char.delay + 0.1 }
            )
            gsap.fromTo(
              m.scale,
              { x: 0.1, y: 0.1 },
              { x: 3, y: 3, duration: 0.8, delay: char.delay + 0.1, ease: 'power2.out' }
            )
          }}
        />
      </mesh>
    </group>
  )
}

// Surfboard morph for Mikey
function SurfboardMikey() {
  const boardRef = useRef<THREE.Mesh>(null)
  const trailRef = useRef<THREE.Points>(null)

  const trailPositions = useMemo(() => {
    const pos = new Float32Array(50 * 3)
    for (let i = 0; i < 50; i++) {
      pos[i * 3]     = (Math.random() - 0.5) * 0.4
      pos[i * 3 + 1] = -(i / 50) * 2
      pos[i * 3 + 2] = (Math.random() - 0.5) * 0.2
    }
    return pos
  }, [])

  useGSAP(() => {
    if (!boardRef.current) return

    const tl = gsap.timeline({ delay: CHARACTERS[1].delay })

    // Board enters from right
    tl.fromTo(
      boardRef.current.position,
      { x: 8, y: -1 },
      { x: 0, y: 0.5, duration: 1.0, ease: 'power3.out' }
    )
    // Board splits / morphs — scale Y to 0 then legs appear
    .to(boardRef.current.scale, {
      x: 0, y: 0, z: 0,
      duration: 0.4,
      ease: 'power4.in',
      delay: 0.4,
    })
  }, [])

  useFrame(({ clock }) => {
    if (!boardRef.current) return
    const t = clock.getElapsedTime()
    boardRef.current.rotation.z = Math.sin(t * 2) * 0.05
  })

  return (
    <group>
      {/* Surfboard */}
      <mesh ref={boardRef} position={[8, -1, 0.1]}>
        <capsuleGeometry args={[0.15, 1.2, 4, 16]} />
        <meshStandardMaterial
          color="#00F5C4"
          emissive="#00F5C4"
          emissiveIntensity={1.5}
          metalness={0.6}
          roughness={0.1}
          transparent
          opacity={0.9}
        />
      </mesh>
      {/* Particle trail */}
      <points ref={trailRef} position={[8, -1, 0.1]}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" count={50} array={trailPositions} itemSize={3} />
        </bufferGeometry>
        <pointsMaterial
          color="#00F5C4"
          size={0.06}
          transparent
          opacity={0.7}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </points>
    </group>
  )
}

interface CharacterGroupProps {
  onComplete?: () => void
  mouseRef?: React.MutableRefObject<{ x: number; y: number }>
}

export default function CharacterGroup({ onComplete, mouseRef }: CharacterGroupProps) {
  const groupRef = useRef<THREE.Group>(null)

  useFrame(() => {
    if (!groupRef.current || !mouseRef?.current) return
    groupRef.current.rotation.y = mouseRef.current.x * 0.05
    groupRef.current.rotation.x = -mouseRef.current.y * 0.03
  })

  // Notify parent after last character appears
  useGSAP(() => {
    const lastDelay = Math.max(...CHARACTERS.map(c => c.delay)) + 1.5
    gsap.delayedCall(lastDelay, () => onComplete?.())
  }, [])

  return (
    <group ref={groupRef} position={[0, -0.5, 0]}>
      {/* Cinematic rim light */}
      <pointLight color="#FF3CAC" intensity={2} distance={8} position={[-3, 2, 2]} />
      <pointLight color="#B721FF" intensity={2} distance={8} position={[3, 2, 2]} />
      <pointLight color="#00F5C4" intensity={1} distance={6} position={[0, 3, -2]} />

      <SurfboardMikey />

      {CHARACTERS.map((char, i) => (
        <CharCard key={char.id} char={char} index={i} />
      ))}
    </group>
  )
}
