'use client'
import { EffectComposer, Bloom, ChromaticAberration, Noise, Vignette } from '@react-three/postprocessing'
import { BlendFunction } from 'postprocessing'
import { Vector2 } from 'three'

export default function PostFX() {
  return (
    <EffectComposer multisampling={4}>
      {/* Bloom — core cinematic glow */}
      <Bloom
        luminanceThreshold={0.15}
        luminanceSmoothing={0.9}
        intensity={2.8}
        mipmapBlur
        radius={0.85}
      />

      {/* Chromatic aberration — subtle sci-fi lens distortion */}
      <ChromaticAberration
        blendFunction={BlendFunction.NORMAL}
        offset={new Vector2(0.0006, 0.0006)}
        radialModulation={false}
        modulationOffset={0}
      />

      {/* Film grain — cinematic texture */}
      <Noise
        blendFunction={BlendFunction.ADD}
        opacity={0.025}
      />

      {/* Vignette — focus the eye inward */}
      <Vignette
        blendFunction={BlendFunction.NORMAL}
        eskil={false}
        offset={0.15}
        darkness={0.7}
      />
    </EffectComposer>
  )
}
