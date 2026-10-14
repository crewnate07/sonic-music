import type { Version } from '../types'
// Data fiktif untuk pengembangan UI. Bukan hasil API nyata.
export const MOCK: { id: string; title: string; artist: string; duration: number; hue: number; version: Version; tone: number }[] = [
  { id: '1', title: 'Neon Tides', artist: 'Aurora Vale', duration: 24, hue: 265, version: 'original', tone: 220 },
  { id: '2', title: 'Neon Tides (Sped Up)', artist: 'Aurora Vale', duration: 24, hue: 285, version: 'sped-up', tone: 277 },
  { id: '3', title: 'Glass Horizon', artist: 'Kilo Mirage', duration: 24, hue: 190, version: 'original', tone: 196 },
  { id: '4', title: 'Glass Horizon (Slowed)', artist: 'Kilo Mirage', duration: 24, hue: 200, version: 'slowed', tone: 165 },
  { id: '5', title: 'Midnight Static (Remix)', artist: 'Juno Ray', duration: 24, hue: 320, version: 'remix', tone: 247 },
  { id: '6', title: 'Paper Satellites (Live)', artist: 'The Lowlights', duration: 24, hue: 25, version: 'live', tone: 233 },
  { id: '7', title: 'Paper Satellites (Instrumental)', artist: 'The Lowlights', duration: 24, hue: 45, version: 'instrumental', tone: 262 },
  { id: '8', title: 'Afterglow Drive', artist: 'Aurora Vale', duration: 24, hue: 150, version: 'original', tone: 208 },
]
