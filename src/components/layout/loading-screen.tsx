'use client'
import { motion } from 'framer-motion'

export default function LoadingScreen({ progress }: { progress: number }) {
  return (
    <motion.div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-bg"
      initial={{ opacity: 1 }}
      animate={{ opacity: progress >= 100 ? 0 : 1 }}
      transition={{ duration: 0.8, delay: 0.2 }}
      style={{ pointerEvents: progress >= 100 ? 'none' : 'all' }}
    >
      {/* Logo */}
      <svg
        className="loader-icon w-16 h-16 mb-8"
        viewBox="0 0 100 100"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          d="M50 10 C30 10, 10 30, 10 50 C10 70, 30 90, 50 90 C70 90, 90 70, 90 50 C90 30, 70 10, 50 10Z"
          stroke="url(#loaderGrad)"
          strokeWidth="3"
          fill="none"
        />
        <path
          d="M35 45 L50 30 L65 45 L55 45 L55 70 L45 70 L45 45 Z"
          fill="url(#loaderGrad)"
        />
        <defs>
          <linearGradient id="loaderGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FF3CAC" />
            <stop offset="100%" stopColor="#B721FF" />
          </linearGradient>
        </defs>
      </svg>

      <p className="text-white/40 text-sm tracking-[0.3em] uppercase font-medium mb-6">
        Synfluencer
      </p>

      {/* Progress bar */}
      <div className="w-48 h-px bg-white/10 rounded-full overflow-hidden">
        <motion.div
          className="h-full bg-gradient-to-r from-hot to-lav rounded-full"
          style={{ width: `${progress}%` }}
          transition={{ duration: 0.1 }}
        />
      </div>

      <p className="text-white/20 text-xs mt-3 tracking-widest">
        {Math.round(progress)}%
      </p>
    </motion.div>
  )
}
