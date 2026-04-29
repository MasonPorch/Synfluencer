'use client'
import { useRef, useState, Suspense } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { AdaptiveDpr, AdaptiveEvents, Preload } from '@react-three/drei'
import { useMouseParallax } from '@/hooks/use-mouse-parallax'
import { useHeroStore } from '@/lib/hero-store'
import Starfield from './starfield'
import RedPole from './red-pole'
import DNAStrand from './dna-strand'
import CharacterGroup from './character-group'
import PostFX from './post-fx'

// Camera that reacts to mouse
function ReactiveCamera() {
  const { camera } = useThree()
  const mouseRef = useMouseParallax()

  useFrame(() => {
    camera.position.x += (mouseRef.current.x * 0.5 - camera.position.x) * 0.04
    camera.position.y += (-mouseRef.current.y * 0.3 - camera.position.y) * 0.04
    camera.lookAt(0, 0, 0)
  })

  return null
}

// Inner scene that sequences through phases
function HeroSceneInner() {
  const phase    = useHeroStore(s => s.phase)
  const setPhase = useHeroStore(s => s.setPhase)
  const mouseRef = useMouseParallax()

  return (
    <>
      <ReactiveCamera />
      <ambientLight intensity={0.1} />
      <pointLight color="#FF3CAC" intensity={3} position={[0, 5, 3]} />
      <pointLight color="#B721FF" intensity={2} position={[-4, -2, 2]} />

      {/* Always-on starfield */}
      <Starfield count={3000} mouseRef={mouseRef} />

      {/* Phase: pole */}
      {(phase === 'pole' || phase === 'dna' || phase === 'characters' || phase === 'text' || phase === 'idle') && (
        <RedPole
          mouseRef={mouseRef}
          onComplete={() => setPhase('dna')}
        />
      )}

      {/* Phase: DNA */}
      {(phase === 'dna' || phase === 'characters' || phase === 'text' || phase === 'idle') && (
        <DNAStrand
          mouseRef={mouseRef}
          onComplete={() => setPhase('characters')}
        />
      )}

      {/* Phase: characters */}
      {(phase === 'characters' || phase === 'text' || phase === 'idle') && (
        <CharacterGroup
          mouseRef={mouseRef}
          onComplete={() => setPhase('text')}
        />
      )}

      <PostFX />
      <AdaptiveDpr pixelated />
      <AdaptiveEvents />
      <Preload all />
    </>
  )
}

export default function HeroScene() {
  const setPhase = useHeroStore(s => s.setPhase)

  return (
    <div className="absolute inset-0 w-full h-full">
      <Canvas
        camera={{ position: [0, 0, 8], fov: 60, near: 0.1, far: 1000 }}
        gl={{
          antialias: true,
          toneMapping: 4, // ACESFilmicToneMapping
          toneMappingExposure: 1.2,
          powerPreference: 'high-performance',
        }}
        dpr={[1, 2]}
        onCreated={() => {
          // Start animation sequence after canvas ready
          setTimeout(() => setPhase('pole'), 400)
        }}
      >
        <Suspense fallback={null}>
          <HeroSceneInner />
        </Suspense>
      </Canvas>
    </div>
  )
}
