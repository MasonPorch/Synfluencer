'use client'
import { motion } from 'framer-motion'
import Link from 'next/link'

const NAV_LINKS = [
  { label: 'Features',  href: '#features'  },
  { label: 'Syndicate', href: '#syndicate' },
  { label: 'Tiers',     href: '#tiers'     },
  { label: 'Dashboard', href: '/portal'    },
]

export default function Nav() {
  return (
    <motion.nav
      initial={{ opacity: 0, y: -20 }}
      animate={{ opacity: 1, y:   0 }}
      transition={{ duration: 0.8, delay: 0.3 }}
      className="fixed top-0 left-0 right-0 z-40 flex items-center justify-between
        px-6 sm:px-10 h-16
        bg-black/20 backdrop-blur-md border-b border-white/5"
    >
      {/* Logo */}
      <Link href="/" className="flex items-center gap-2 group">
        <div className="w-7 h-7 rounded-full bg-gradient-to-br from-hot to-lav
          shadow-[0_0_16px_rgba(255,60,172,0.5)] group-hover:shadow-[0_0_24px_rgba(255,60,172,0.8)]
          transition-all duration-300" />
        <span className="font-bold text-lg tracking-tight text-white">
          syn<span className="text-hot">fluencer</span>
        </span>
      </Link>

      {/* Links */}
      <div className="hidden md:flex items-center gap-8">
        {NAV_LINKS.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            className="text-sm font-medium text-white/60 hover:text-white
              transition-colors duration-200 tracking-wide"
          >
            {link.label}
          </Link>
        ))}
      </div>

      {/* CTA */}
      <div className="flex items-center gap-3">
        <button className="hidden sm:block text-sm font-medium text-white/60
          hover:text-white transition-colors duration-200">
          Sign in
        </button>
        <button className="px-5 py-2 rounded-lg text-sm font-semibold text-white
          bg-gradient-to-r from-hot to-lav
          shadow-[0_0_20px_rgba(255,60,172,0.35)]
          hover:shadow-[0_0_32px_rgba(255,60,172,0.6)]
          hover:scale-105 active:scale-95
          transition-all duration-200">
          Join Portal
        </button>
      </div>
    </motion.nav>
  )
}
