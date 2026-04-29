'use client'
import { useState, useEffect, Suspense } from 'react'
import dynamic from 'next/dynamic'
import { motion } from 'framer-motion'
import { useHeroStore } from '@/lib/hero-store'
import Nav from './nav'
import Footer from './footer'
import LoadingScreen from './loading-screen'
import HeroText from '../hero/hero-text'

// Dynamic imports — R3F cannot be server-rendered
const HeroScene     = dynamic(() => import('../hero/hero-scene'),       { ssr: false })
const SyndicateScene = dynamic(() => import('../syndicate/syndicate-scene'), { ssr: false })

// Stats bar data
const STATS = [
  { value: '2,400+', label: 'Active Models',         sub: 'On platform'                    },
  { value: '4.9/5',  label: 'Rating',                sub: 'From 800+ reviews'              },
  { value: '$1.2M+', label: 'Facilitated',           sub: 'In brand deals'                 },
  { value: '12',     label: 'Cities',                sub: 'And growing fast'               },
]

// Features section data
const FEATURES = [
  { icon: '⚡', title: 'Event Access',       desc: 'Exclusive galas, yacht days, brand activations across 12 cities worldwide.'        },
  { icon: '💎', title: 'Brand Deals',        desc: 'Direct connections to 180+ luxury brands. Average deal value $4.2K.'               },
  { icon: '📊', title: 'Influence Score',    desc: 'Your proprietary score unlocks higher tiers, better deals, and elite status.'      },
  { icon: '🎯', title: 'Management',         desc: 'Full management contract pathway — from first event to full-time representation.'  },
  { icon: '🌐', title: 'AI Narrative Studio', desc: 'AI-powered content strategy and narrative building for your brand identity.'       },
  { icon: '🏆', title: 'The Syndicate',      desc: 'The inner circle. Invitation-only tier for top performers on the platform.'        },
]

export default function LandingPage() {
  const phase      = useHeroStore(s => s.phase)
  const [progress, setProgress] = useState(0)
  const [loaded,   setLoaded]   = useState(false)

  // Simulate loading progress
  useEffect(() => {
    const interval = setInterval(() => {
      setProgress(p => {
        if (p >= 100) {
          clearInterval(interval)
          setTimeout(() => setLoaded(true), 800)
          return 100
        }
        return p + Math.random() * 12 + 3
      })
    }, 80)
    return () => clearInterval(interval)
  }, [])

  const showHeroText = phase === 'text' || phase === 'idle'

  return (
    <main className="relative bg-bg text-white overflow-x-hidden">
      {/* Loading screen */}
      {!loaded && <LoadingScreen progress={Math.min(progress, 100)} />}

      {/* Navigation */}
      <Nav />

      {/* ── HERO SECTION ──────────────────────────────────── */}
      <section className="relative w-full h-screen overflow-hidden" id="hero">
        {loaded && <HeroScene />}

        {/* Hero text overlay */}
        <HeroText visible={showHeroText} />
      </section>

      {/* ── STATS BAR ──────────────────────────────────────── */}
      <section className="relative z-10 border-y border-white/5 bg-black/50 backdrop-blur-md py-6" id="stats">
        <div className="max-w-5xl mx-auto px-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
            {STATS.map((stat, i) => (
              <motion.div
                key={stat.label}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.1, duration: 0.6 }}
                className="flex items-center gap-3"
              >
                <div className="w-8 h-8 rounded-full bg-gradient-to-br from-hot/20 to-lav/20
                  border border-hot/20 flex items-center justify-center flex-shrink-0">
                  <div className="w-2 h-2 rounded-full bg-hot" />
                </div>
                <div>
                  <div className="font-bold text-lg text-white leading-none">{stat.value}</div>
                  <div className="text-xs text-white/40 mt-0.5">{stat.sub}</div>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ── SYNDICATE SECTION ──────────────────────────────── */}
      <section className="relative z-10 w-full" id="syndicate" style={{ height: '90vh', minHeight: 600 }}>
        {/* Background continues */}
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-bg/30 to-bg/60 pointer-events-none z-0" />

        {/* Badge */}
        <div className="absolute top-10 left-1/2 -translate-x-1/2 z-10">
          <motion.span
            initial={{ opacity: 0, scale: 0.9 }}
            whileInView={{ opacity: 1, scale: 1 }}
            viewport={{ once: true }}
            className="inline-block px-4 py-1.5 rounded-full text-xs font-semibold tracking-widest uppercase
              border border-hot/30 bg-hot/10 text-hot backdrop-blur-sm"
          >
            The Syndicate
          </motion.span>
        </div>

        {loaded && <SyndicateScene />}
      </section>

      {/* ── FEATURES SECTION ────────────────────────────────── */}
      <section className="relative z-10 py-24 px-6" id="features">
        <div className="max-w-6xl mx-auto">
          {/* Header */}
          <div className="text-center mb-16">
            <motion.span
              initial={{ opacity: 0 }}
              whileInView={{ opacity: 1 }}
              viewport={{ once: true }}
              className="inline-block px-4 py-1.5 rounded-full text-xs font-semibold tracking-widest uppercase
                border border-lav/30 bg-lav/10 text-lav mb-4"
            >
              Why Synfluencer
            </motion.span>
            <motion.h2
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: 0.1 }}
              className="text-4xl sm:text-5xl font-bold leading-tight"
            >
              One platform.{' '}
              <span style={{
                background: 'linear-gradient(135deg, #FF3CAC, #B721FF)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                backgroundClip: 'text',
              }}>
                Every opportunity.
              </span>
            </motion.h2>
            <motion.p
              initial={{ opacity: 0 }}
              whileInView={{ opacity: 1 }}
              viewport={{ once: true }}
              transition={{ delay: 0.2 }}
              className="text-white/50 mt-4 max-w-xl mx-auto text-base sm:text-lg"
            >
              We built the infrastructure that turns a model's presence into a business.
            </motion.p>
          </div>

          {/* Feature grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {FEATURES.map((f, i) => (
              <motion.div
                key={f.title}
                initial={{ opacity: 0, y: 30 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.08, duration: 0.6 }}
                className="group relative p-6 rounded-xl
                  border border-white/5 bg-white/3 backdrop-blur-sm
                  hover:border-hot/20 hover:bg-white/6
                  transition-all duration-300"
              >
                <div className="text-2xl mb-4">{f.icon}</div>
                <h3 className="font-semibold text-white text-base mb-2">{f.title}</h3>
                <p className="text-white/40 text-sm leading-relaxed">{f.desc}</p>
                {/* Hover glow */}
                <div className="absolute inset-0 rounded-xl opacity-0 group-hover:opacity-100
                  bg-gradient-to-br from-hot/5 to-lav/5 pointer-events-none transition-opacity duration-300" />
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ── CTA SECTION ─────────────────────────────────────── */}
      <section className="relative z-10 py-24 px-6 text-center">
        <div className="max-w-2xl mx-auto">
          <motion.h2
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="text-4xl sm:text-5xl font-bold mb-6 leading-tight"
          >
            Ready to join{' '}
            <span style={{
              background: 'linear-gradient(135deg, #FF3CAC, #B721FF, #00F5C4)',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              backgroundClip: 'text',
            }}>
              the portal?
            </span>
          </motion.h2>
          <motion.p
            initial={{ opacity: 0 }}
            whileInView={{ opacity: 1 }}
            viewport={{ once: true }}
            transition={{ delay: 0.15 }}
            className="text-white/50 text-base sm:text-lg mb-10"
          >
            Join 2,400+ models already building their empires.
          </motion.p>
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: 0.25 }}
            className="flex flex-col sm:flex-row gap-4 justify-center"
          >
            <button className="px-10 py-4 rounded-xl font-semibold text-white text-base
              bg-gradient-to-r from-hot to-lav
              shadow-[0_0_40px_rgba(255,60,172,0.4)]
              hover:shadow-[0_0_60px_rgba(255,60,172,0.7)]
              hover:scale-105 active:scale-95
              transition-all duration-300">
              Join The Portal →
            </button>
            <button className="px-10 py-4 rounded-xl font-semibold text-white/60 text-base
              border border-white/10 bg-white/5 backdrop-blur-sm
              hover:border-white/20 hover:text-white
              transition-all duration-300">
              Sign in
            </button>
          </motion.div>
        </div>
      </section>

      <Footer />
    </main>
  )
}
