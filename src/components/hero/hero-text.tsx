'use client'
import { useEffect, useRef } from 'react'
import { motion } from 'framer-motion'

const TITLE   = 'THE PORTAL FOR INFLUENCERS'
const SUBTITLE = 'Where influence meets opportunity. Join the syndicate.'

export default function HeroText({ visible }: { visible: boolean }) {
  if (!visible) return null

  return (
    <div className="absolute inset-0 flex flex-col items-center justify-end pb-24 pointer-events-none z-10">
      <motion.div
        initial={{ opacity: 0, y: 40 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 1.2, ease: [0.16, 1, 0.3, 1] }}
        className="text-center px-6"
      >
        {/* Letter-by-letter title */}
        <h1 className="hero-title text-4xl sm:text-5xl md:text-6xl lg:text-7xl font-bold tracking-tight leading-none mb-6">
          {TITLE.split('').map((char, i) => (
            <motion.span
              key={i}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: 0.4,
                delay: i * 0.03,
                ease: 'easeOut',
              }}
              className={`inline-block ${char === ' ' ? 'w-4 sm:w-6' : ''}`}
              style={{
                background: 'linear-gradient(135deg, #FF3CAC, #B721FF, #00F5C4)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                backgroundClip: 'text',
              }}
            >
              {char === ' ' ? '\u00A0' : char}
            </motion.span>
          ))}
        </h1>

        {/* Subtitle */}
        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: TITLE.length * 0.03 + 0.5, duration: 1 }}
          className="text-white/60 text-base sm:text-lg md:text-xl font-medium tracking-widest uppercase"
        >
          {SUBTITLE}
        </motion.p>

        {/* CTA buttons */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: TITLE.length * 0.03 + 1.2, duration: 0.8 }}
          className="flex flex-col sm:flex-row gap-4 justify-center mt-10 pointer-events-auto"
        >
          <button className="px-8 py-3 rounded-lg font-semibold text-white text-sm sm:text-base
            bg-gradient-to-r from-hot to-lav
            shadow-[0_0_30px_rgba(255,60,172,0.4)]
            hover:shadow-[0_0_50px_rgba(255,60,172,0.7)]
            transition-all duration-300 hover:scale-105 active:scale-95">
            Join The Portal
          </button>
          <button className="px-8 py-3 rounded-lg font-semibold text-white text-sm sm:text-base
            border border-white/20 bg-white/5 backdrop-blur-sm
            hover:border-hot/60 hover:bg-white/10
            transition-all duration-300">
            Learn More
          </button>
        </motion.div>
      </motion.div>

      {/* Scroll indicator */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 2, duration: 1 }}
        className="absolute bottom-6 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 pointer-events-auto"
      >
        <span className="text-white/40 text-xs tracking-widest uppercase">Scroll</span>
        <motion.div
          animate={{ y: [0, 8, 0] }}
          transition={{ duration: 1.5, repeat: Infinity, ease: 'easeInOut' }}
          className="w-px h-8 bg-gradient-to-b from-hot/60 to-transparent"
        />
      </motion.div>
    </div>
  )
}
