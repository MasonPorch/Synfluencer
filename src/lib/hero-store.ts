'use client'
import { create } from 'zustand'

interface HeroStore {
  phase: 'loading' | 'pole' | 'dna' | 'characters' | 'text' | 'idle'
  setPhase: (p: HeroStore['phase']) => void
  loaded: boolean
  setLoaded: (v: boolean) => void
}

export const useHeroStore = create<HeroStore>((set) => ({
  phase:     'loading',
  setPhase:  (phase) => set({ phase }),
  loaded:    false,
  setLoaded: (loaded) => set({ loaded }),
}))
