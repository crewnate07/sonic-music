import { useEffect, useState } from 'react'
import { cn } from '../../lib/utils'

interface TextMorphProps {
  children: string[]
  className?: string
  as?: keyof JSX.IntrinsicElements
  interval?: number
}

export function TextMorph({
  children,
  className,
  as: Component = 'span',
  interval = 3000,
}: TextMorphProps) {
  const [index, setIndex] = useState(0)
  const [displayText, setDisplayText] = useState(children[0] || '')

  useEffect(() => {
    if (children.length <= 1) return

    const timer = setInterval(() => {
      setIndex((prev) => (prev + 1) % children.length)
    }, interval)

    return () => clearInterval(timer)
  }, [children.length, interval])

  useEffect(() => {
    const target = children[index]
    if (!target) return

    let frame = 0
    const frames = 20
    const speed = 40

    const animate = () => {
      if (frame < frames) {
        const progress = frame / frames
        const morphed = morphText(displayText, target, progress)
        setDisplayText(morphed)
        frame++
        setTimeout(animate, speed)
      } else {
        setDisplayText(target)
      }
    }

    animate()
  }, [index, children])

  return (
    <Component className={cn('inline-block', className)}>
      {displayText}
    </Component>
  )
}

function morphText(from: string, to: string, progress: number): string {
  const maxLen = Math.max(from.length, to.length)
  let result = ''

  for (let i = 0; i < maxLen; i++) {
    const fromChar = from[i] || ''
    const toChar = to[i] || ''

    if (progress < 0.5) {
      // First half: scramble
      if (Math.random() > progress * 2) {
        result += fromChar || getRandomChar()
      } else {
        result += getRandomChar()
      }
    } else {
      // Second half: settle to target
      const settleProgress = (progress - 0.5) * 2
      if (Math.random() < settleProgress) {
        result += toChar
      } else {
        result += getRandomChar()
      }
    }
  }

  return result
}

function getRandomChar(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*'
  return chars[Math.floor(Math.random() * chars.length)]
}
