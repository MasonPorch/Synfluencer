'use client'
import { useState } from 'react'
import { motion } from 'framer-motion'
import Link from 'next/link'

const SOCIALS = [
  { key: 'twitter',   label: 'X / Twitter', url: 'https://twitter.com/intent/tweet?text=Check+out+Synfluencer+%E2%80%94+The+Portal+for+Influencers&url=https://synfluencer.com', color: '#14171a' },
  { key: 'instagram', label: 'Instagram',   url: 'https://instagram.com/synfluencer',                                                                                              color: '#ee2a7b' },
  { key: 'tiktok',    label: 'TikTok',      url: 'https://tiktok.com/@synfluencer',                                                                                                color: '#000000' },
]

export default function Footer() {
  const [copied, setCopied] = useState(false)

  const copyLink = async () => {
    await navigator.clipboard.writeText('https://synfluencer.com')
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <footer className="relative z-10 border-t border-white/5 bg-black/40 backdrop-blur-md">
      <div className="max-w-6xl mx-auto px-6 py-12">
        <div className="flex flex-col md:flex-row items-center justify-between gap-8">
          {/* Brand */}
          <div className="flex flex-col items-center md:items-start gap-2">
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 rounded-full bg-gradient-to-br from-hot to-lav
                shadow-[0_0_12px_rgba(255,60,172,0.4)]" />
              <span className="font-bold text-base text-white">
                syn<span className="text-hot">fluencer</span>
              </span>
            </div>
            <p className="text-white/30 text-xs text-center md:text-left">
              © {new Date().getFullYear()} Synfluencer. All rights reserved.
            </p>
          </div>

          {/* Share */}
          <div className="flex flex-col items-center gap-3">
            <p className="text-white/40 text-xs tracking-widest uppercase">Share</p>
            <div className="flex items-center gap-3">
              {SOCIALS.map((s) => (
                <a
                  key={s.key}
                  href={s.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-9 h-9 rounded-full flex items-center justify-center
                    border border-white/10 bg-white/5
                    hover:border-hot/50 hover:bg-white/10
                    transition-all duration-200 hover:scale-110"
                  aria-label={`Share on ${s.label}`}
                >
                  <span className="text-xs text-white/60">{s.key[0].toUpperCase()}</span>
                </a>
              ))}

              {/* Copy link */}
              <button
                onClick={copyLink}
                className="px-4 py-1.5 rounded-lg text-xs font-medium
                  border border-white/10 bg-white/5 text-white/60
                  hover:border-hot/50 hover:text-white
                  transition-all duration-200"
              >
                {copied ? '✓ Copied' : 'Copy link'}
              </button>
            </div>
          </div>

          {/* Links */}
          <div className="flex items-center gap-6 text-xs text-white/30">
            <Link href="#" className="hover:text-white/60 transition-colors">Privacy</Link>
            <Link href="#" className="hover:text-white/60 transition-colors">Terms</Link>
            <Link href="#" className="hover:text-white/60 transition-colors">Contact</Link>
          </div>
        </div>
      </div>
    </footer>
  )
}
