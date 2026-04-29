'use client'
import { useRef, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'

interface StarfieldProps {
  count?: number
  mouseRef?: React.MutableRefObject<{ x: number; y: number }>
}

export default function Starfield({ count = 3000, mouseRef }: StarfieldProps) {
  const meshRef  = useRef<THREE.Points>(null)
  const nebulaRef = useRef<THREE.Mesh>(null)

  // Generate random star positions
  const { positions, sizes } = useMemo(() => {
    const positions = new Float32Array(count * 3)
    const sizes     = new Float32Array(count)
    for (let i = 0; i < count; i++) {
      positions[i * 3]     = (Math.random() - 0.5) * 200
      positions[i * 3 + 1] = (Math.random() - 0.5) * 200
      positions[i * 3 + 2] = (Math.random() - 0.5) * 200
      sizes[i] = Math.random() * 2.5 + 0.5
    }
    return { positions, sizes }
  }, [count])

  useFrame(({ clock }) => {
    if (!meshRef.current) return
    const t = clock.getElapsedTime()

    // Slow drift
    meshRef.current.rotation.y = t * 0.01
    meshRef.current.rotation.x = t * 0.005

    // Mouse parallax on starfield
    if (mouseRef?.current) {
      meshRef.current.rotation.y += mouseRef.current.x * 0.003
      meshRef.current.rotation.x += mouseRef.current.y * 0.003
    }

    // Nebula pulsing
    if (nebulaRef.current) {
      const mat = nebulaRef.current.material as THREE.MeshBasicMaterial
      mat.opacity = 0.04 + Math.sin(t * 0.3) * 0.02
    }
  })

  return (
    <group>
      {/* Stars */}
      <points ref={meshRef}>
        <bufferGeometry>
          <bufferAttribute
            attach="attributes-position"
            count={count}
            array={positions}
            itemSize={3}
          />
          <bufferAttribute
            attach="attributes-size"
            count={count}
            array={sizes}
            itemSize={1}
          />
        </bufferGeometry>
        <pointsMaterial
          color="#ffffff"
          size={0.15}
          sizeAttenuation
          transparent
          opacity={0.8}
          vertexColors={false}
        />
      </points>

      {/* Nebula plane 1 — pink */}
      <mesh ref={nebulaRef} position={[0, 0, -60]} rotation={[0, 0, 0.3]}>
        <planeGeometry args={[120, 80]} />
        <meshBasicMaterial
          color="#FF3CAC"
          transparent
          opacity={0.05}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      {/* Nebula plane 2 — purple */}
      <mesh position={[20, -10, -80]} rotation={[0.2, 0.1, -0.2]}>
        <planeGeometry args={[100, 70]} />
        <meshBasicMaterial
          color="#B721FF"
          transparent
          opacity={0.04}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      {/* Nebula plane 3 — cyan accent */}
      <mesh position={[-30, 15, -70]} rotation={[-0.1, 0.3, 0.1]}>
        <planeGeometry args={[80, 60]} />
        <meshBasicMaterial
          color="#00F5C4"
          transparent
          opacity={0.025}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
    </group>
  )
}
