'use client'
import { useRef, useMemo, Suspense } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { EffectComposer, Bloom } from '@react-three/postprocessing'
import { AdaptiveDpr } from '@react-three/drei'
import * as THREE from 'three'
import { useScrollProgress } from '@/hooks/use-scroll-progress'

// ── Phoenix / Nephilim 3D shape ──────────────────────────────────────────
function PhoenixWings() {
  const groupRef = useRef<THREE.Group>(null)
  const leftRef  = useRef<THREE.Mesh>(null)
  const rightRef = useRef<THREE.Mesh>(null)

  // Wing shape from custom vertices
  const wingShape = useMemo(() => {
    const shape = new THREE.Shape()
    shape.moveTo(0, 0)
    shape.bezierCurveTo(0.5, 0.8, 1.5, 1.8, 3.0, 2.5)
    shape.bezierCurveTo(3.8, 2.8, 4.5, 2.4, 5.0, 1.8)
    shape.bezierCurveTo(4.2, 2.2, 3.2, 1.8, 2.5, 0.8)
    shape.bezierCurveTo(3.0, 1.2, 4.0, 0.8, 4.5, 0)
    shape.bezierCurveTo(3.5, 0.4, 2.5, 0.2, 1.8, -0.5)
    shape.bezierCurveTo(2.5, -0.2, 3.2, -0.8, 3.0, -1.5)
    shape.bezierCurveTo(2.0, -0.8, 1.0, -0.4, 0, 0)

    const extrudeSettings = {
      steps: 1,
      depth: 0.12,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.04,
      bevelSegments: 4,
    }
    return new THREE.ExtrudeGeometry(shape, extrudeSettings)
  }, [])

  useFrame(({ clock }) => {
    if (!groupRef.current) return
    const t = clock.getElapsedTime()

    // Gentle float
    groupRef.current.position.y = Math.sin(t * 0.6) * 0.18
    groupRef.current.rotation.y = Math.sin(t * 0.2) * 0.08

    // Wing flap
    if (leftRef.current)  leftRef.current.rotation.z  = Math.sin(t * 1.2) * 0.06 - 0.05
    if (rightRef.current) rightRef.current.rotation.z = -Math.sin(t * 1.2) * 0.06 + 0.05

    // Emissive pulse on wings
    if (leftRef.current) {
      const mat = leftRef.current.material as THREE.MeshStandardMaterial
      mat.emissiveIntensity = 1.2 + Math.sin(t * 2) * 0.5
    }
    if (rightRef.current) {
      const mat = rightRef.current.material as THREE.MeshStandardMaterial
      mat.emissiveIntensity = 1.2 + Math.sin(t * 2 + 0.5) * 0.5
    }
  })

  const wingMat = {
    color: '#CC0060',
    emissive: '#FF3CAC',
    emissiveIntensity: 1.5,
    metalness: 0.7,
    roughness: 0.2,
  }

  return (
    <group ref={groupRef}>
      {/* Left wing */}
      <mesh ref={leftRef} geometry={wingShape} rotation={[0, 0, 0.1]}>
        <meshStandardMaterial {...wingMat} />
      </mesh>

      {/* Right wing (mirrored) */}
      <mesh ref={rightRef} geometry={wingShape} scale={[-1, 1, 1]} rotation={[0, 0, -0.1]}>
        <meshStandardMaterial {...wingMat} />
      </mesh>

      {/* Core body glow */}
      <mesh position={[0, 0, 0.05]}>
        <sphereGeometry args={[0.4, 32, 32]} />
        <meshStandardMaterial
          color="#FF3CAC"
          emissive="#FF3CAC"
          emissiveIntensity={3}
          metalness={0.3}
          roughness={0.1}
          transparent
          opacity={0.9}
        />
      </mesh>

      {/* Outer glow halo */}
      <mesh position={[0, 0, 0]}>
        <sphereGeometry args={[0.9, 32, 32]} />
        <meshBasicMaterial
          color="#FF3CAC"
          transparent
          opacity={0.06}
          side={THREE.BackSide}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      {/* Eye */}
      <mesh position={[0, 0.1, 0.25]}>
        <sphereGeometry args={[0.12, 16, 16]} />
        <meshStandardMaterial
          color="#FFD700"
          emissive="#FFD700"
          emissiveIntensity={4}
        />
      </mesh>
    </group>
  )
}

// ── Single orbiting profile circle ──────────────────────────────────────
function OrbitalProfile({
  radius,
  speed,
  offset,
  color,
  name,
  photoIndex,
}: {
  radius: number
  speed: number
  offset: number
  color: string
  name: string
  photoIndex: number
}) {
  const groupRef  = useRef<THREE.Group>(null)
  const ringRef   = useRef<THREE.Mesh>(null)
  const orbitRing = useRef<THREE.Mesh>(null)
  const lineRef   = useRef<THREE.Line>(null)

  const lineGeom = useMemo(() => {
    const points = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, 0)]
    return new THREE.BufferGeometry().setFromPoints(points)
  }, [])

  useFrame(({ clock }) => {
    if (!groupRef.current) return
    const t   = clock.getElapsedTime()
    const ang = t * speed + offset
    const x   = Math.cos(ang) * radius
    const y   = Math.sin(ang) * radius * 0.3 // slight ellipse for depth
    const z   = Math.sin(ang) * radius * 0.5

    groupRef.current.position.set(x, y, z)
    // Always face camera
    groupRef.current.rotation.y = -ang

    // Neural line pulse
    if (lineRef.current) {
      const positions = lineRef.current.geometry.attributes.position.array as Float32Array
      positions[3] = -x; positions[4] = -y; positions[5] = -z
      lineRef.current.geometry.attributes.position.needsUpdate = true
      const mat = lineRef.current.material as THREE.LineBasicMaterial
      mat.opacity = 0.15 + Math.sin(t * 3 + offset) * 0.12
    }

    // Ring glow pulse
    if (ringRef.current) {
      const mat = ringRef.current.material as THREE.MeshBasicMaterial
      mat.opacity = 0.35 + Math.sin(t * 2 + offset) * 0.2
    }
  })

  return (
    <group>
      <group ref={groupRef}>
        {/* Photo circle */}
        <mesh>
          <circleGeometry args={[0.38, 64]} />
          <meshStandardMaterial
            color={color}
            emissive={color}
            emissiveIntensity={0.3}
            metalness={0.5}
            roughness={0.4}
          />
        </mesh>

        {/* Glowing border ring */}
        <mesh ref={ringRef}>
          <ringGeometry args={[0.38, 0.46, 64]} />
          <meshBasicMaterial
            color={color}
            transparent
            opacity={0.5}
            side={THREE.DoubleSide}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>

        {/* Glow halo */}
        <mesh>
          <circleGeometry args={[0.6, 32]} />
          <meshBasicMaterial
            color={color}
            transparent
            opacity={0.05}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      </group>

      {/* Neural connection line to center */}
      <line ref={lineRef as any} geometry={lineGeom}>
        <lineBasicMaterial
          color={color}
          transparent
          opacity={0.2}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </line>
    </group>
  )
}

// ── Social media icons orbiting each profile ────────────────────────────
const SOCIAL_COLORS: Record<string, string> = {
  ig: '#ee2a7b', tt: '#000000', yt: '#ff0000',
  x: '#14171a',  sc: '#fffc00', tw: '#9147ff',
  li: '#0077b5',  pi: '#e60023',
}

function SocialOrbit({ parentPos, iconKey, angle, radius }: {
  parentPos: THREE.Vector3
  iconKey: string
  angle: number
  radius: number
}) {
  const ref = useRef<THREE.Mesh>(null)

  useFrame(({ clock }) => {
    if (!ref.current) return
    const t   = clock.getElapsedTime()
    const ang = t * 1.5 + angle
    ref.current.position.x = parentPos.x + Math.cos(ang) * radius
    ref.current.position.y = parentPos.y + Math.sin(ang) * radius * 0.5
    ref.current.position.z = parentPos.z
    ref.current.rotation.z = t * -1.5
  })

  const color = SOCIAL_COLORS[iconKey] || '#ffffff'

  return (
    <mesh ref={ref}>
      <circleGeometry args={[0.1, 16]} />
      <meshStandardMaterial
        color={color}
        emissive={color}
        emissiveIntensity={1.5}
        metalness={0.5}
        roughness={0.2}
      />
    </mesh>
  )
}

// ── Full orbital system ──────────────────────────────────────────────────
const PROFILES = [
  { name: 'Aubrey',    color: '#FF3CAC', radius: 3.2, speed: 0.42, offset: 0 },
  { name: 'Adam',      color: '#00F5C4', radius: 3.2, speed: 0.42, offset: Math.PI * 0.25 },
  { name: 'Zay',       color: '#B721FF', radius: 3.2, speed: 0.42, offset: Math.PI * 0.5 },
  { name: 'Elly',      color: '#FF3CAC', radius: 3.2, speed: 0.42, offset: Math.PI * 0.75 },
  { name: 'Zim',       color: '#FFD700', radius: 3.2, speed: 0.42, offset: Math.PI },
  { name: 'Leonardo',  color: '#00F5C4', radius: 3.2, speed: 0.42, offset: Math.PI * 1.25 },
  { name: 'Jefe',      color: '#B721FF', radius: 3.2, speed: 0.42, offset: Math.PI * 1.5 },
  { name: 'Yae',       color: '#FF3CAC', radius: 3.2, speed: 0.42, offset: Math.PI * 1.75 },
]

// Starfield for syndicate section
function SyndicateStars() {
  const ref   = useRef<THREE.Points>(null)
  const count = 1500
  const positions = useMemo(() => {
    const p = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      p[i*3]   = (Math.random()-0.5)*80
      p[i*3+1] = (Math.random()-0.5)*60
      p[i*3+2] = (Math.random()-0.5)*60
    }
    return p
  }, [])

  useFrame(({ clock }) => {
    if (!ref.current) return
    ref.current.rotation.y = clock.getElapsedTime() * 0.005
  })

  return (
    <points ref={ref}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" count={count} array={positions} itemSize={3} />
      </bufferGeometry>
      <pointsMaterial color="#ffffff" size={0.12} sizeAttenuation transparent opacity={0.6} />
    </points>
  )
}

function SyndicateSceneInner() {
  return (
    <>
      <ambientLight intensity={0.05} />
      <pointLight color="#FF3CAC" intensity={4} distance={10} position={[0, 0, 3]} />
      <pointLight color="#B721FF" intensity={2} distance={15} position={[-5, 3, 1]} />
      <pointLight color="#00F5C4" intensity={1.5} distance={12} position={[5, -3, 1]} />

      <SyndicateStars />
      <PhoenixWings />

      {PROFILES.map((p, i) => (
        <OrbitalProfile
          key={p.name}
          radius={p.radius}
          speed={p.speed}
          offset={p.offset}
          color={p.color}
          name={p.name}
          photoIndex={i}
        />
      ))}

      <EffectComposer multisampling={4}>
        <Bloom
          luminanceThreshold={0.1}
          luminanceSmoothing={0.9}
          intensity={3.5}
          mipmapBlur
          radius={0.9}
        />
      </EffectComposer>

      <AdaptiveDpr pixelated />
    </>
  )
}

export default function SyndicateScene() {
  return (
    <div className="w-full h-full">
      <Canvas
        camera={{ position: [0, 0, 7], fov: 55, near: 0.1, far: 500 }}
        gl={{
          antialias: true,
          toneMapping: 4,
          toneMappingExposure: 1.1,
          powerPreference: 'high-performance',
        }}
        dpr={[1, 2]}
      >
        <Suspense fallback={null}>
          <SyndicateSceneInner />
        </Suspense>
      </Canvas>
    </div>
  )
}
