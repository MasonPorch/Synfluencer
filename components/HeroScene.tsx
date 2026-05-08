'use client';

import { Canvas } from '@react-three/fiber';
import { OrbitControls, Environment, Stars } from '@react-three/drei';
import { EffectComposer, Bloom, ChromaticAberration, Noise, Vignette } from '@react-three/postprocessing';
import { BlendFunction } from 'postprocessing';
import { NephilimBird } from './NephilimBird';
import { OrbitalInfluencers } from './OrbitalInfluencers';
import { NeuralConnections } from './NeuralConnections';
import { useEffect, useRef } from 'react';
import gsap from 'gsap';

export default function HeroScene() {
  const cameraRef = useRef<any>(null);

  // Scroll-driven camera movement (dramatic reveal)
  useEffect(() => {
    const handleScroll = () => {
      const scrollY = window.scrollY;
      if (cameraRef.current) {
        gsap.to(cameraRef.current.position, {
          z: 12 - scrollY * 0.008,
          y: 2 + scrollY * 0.003,
          duration: 1.2,
          ease: "power2.out"
        });
      }
    };
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  return (
    <div className="absolute inset-0 z-0">
      <Canvas
        camera={{ position: [0, 3, 12], fov: 50 }}
        gl={{ 
          antialias: true, 
          alpha: true,
          preserveDrawingBuffer: true 
        }}
        style={{ background: 'transparent' }}
      >
        <color attach="background" args={['#00000a']} />
        
        {/* Ambient + directional lighting with neon feel */}
        <ambientLight intensity={0.2} color="#C8B4FF" />
        <directionalLight position={[10, 10, 5]} intensity={1.2} color="#FF3CAC" />
        <pointLight position={[-10, -10, -10]} intensity={0.6} color="#00F5C4" />

        {/* Central Nephilim (glowing pink bird/phoenix) */}
        <NephilimBird position={[0, 0, 0]} />

        {/* 8 Orbiting Influencer Profiles with your real photos */}
        <OrbitalInfluencers />

        {/* Pulsing neural/sacred geometry lines connecting everything */}
        <NeuralConnections />

        {/* Background elements */}
        <Stars radius={300} depth={60} count={800} factor={4} saturation={0} fade speed={1} />
        <Environment preset="night" />

        {/* Post-processing — this is where the "expensive glowing" magic happens */}
        <EffectComposer>
          <Bloom 
            luminanceThreshold={0.6}
            luminanceSmoothing={0.9}
            intensity={2.8}           // Strong cinematic glow
            radius={1.2}
            mipmapBlur
          />
          <ChromaticAberration 
            offset={[0.0008, 0.0008]} 
            blendFunction={BlendFunction.NORMAL}
          />
          <Noise opacity={0.025} />
          <Vignette 
            offset={0.1} 
            darkness={0.7} 
            blendFunction={BlendFunction.NORMAL}
          />
        </EffectComposer>

        {/* Optional subtle mouse controls (can disable for performance) */}
        {/* <OrbitControls enablePan={false} enableZoom={false} enableRotate={true} autoRotate autoRotateSpeed={0.2} /> */}
      </Canvas>
    </div>
  );
}