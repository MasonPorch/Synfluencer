'use client'
import { useEffect, useRef } from 'react'
import { lerp } from '@/lib/utils'

export function useMouseParallax() {
  const mouse   = useRef({ x: 0, y: 0 })
  const smooth  = useRef({ x: 0, y: 0 })
  const raf     = useRef<number>(0)

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      mouse.current.x = (e.clientX / window.innerWidth)  * 2 - 1
      mouse.current.y = (e.clientY / window.innerHeight) * 2 - 1
    }
    window.addEventListener('mousemove', onMove)

    const tick = () => {
      smooth.current.x = lerp(smooth.current.x, mouse.current.x, 0.05)
      smooth.current.y = lerp(smooth.current.y, mouse.current.y, 0.05)
      raf.current = requestAnimationFrame(tick)
    }
    raf.current = requestAnimationFrame(tick)

    return () => {
      window.removeEventListener('mousemove', onMove)
      cancelAnimationFrame(raf.current)
    }
  }, [])

  return smooth
}
