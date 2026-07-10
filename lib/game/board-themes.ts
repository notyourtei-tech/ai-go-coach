// Board themes: wood types + famous (non-wood) boards.
// Colors are tuned for canvas rendering and kept legible in both light & dark UI.

export interface BoardTheme {
  id: string
  name: string
  desc: string
  type: 'classic' | 'wood' | 'stone'
  // Canvas board fill (linear gradient stops)
  bgFrom: string
  bgTo: string
  // Wood/stone grain stroke color (rgba); use 'transparent' for none
  grain: string
  // Grid lines
  grid: string
  gridAlpha: number
  // Star points
  star: string
  // Last-move marker ring color (overrides stone-contrast for non-classic)
  marker: string
  // Coordinate label color that reads well on this board
  coord: string
  // Wooden/stone frame color used for the surrounding border (CSS)
  frame: string
  frameBorder: string
}

export const BOARD_THEMES: BoardTheme[] = [
  {
    id: 'classic',
    name: '经典',
    desc: '传统白底黑线',
    type: 'classic',
    bgFrom: '#ffffff',
    bgTo: '#f7f8fa',
    grain: 'transparent',
    grid: '#d1d5db',
    gridAlpha: 1,
    star: '#9ca3af',
    marker: '#111111',
    coord: '#9ca3af',
    frame: '#ffffff',
    frameBorder: '#e5e7eb',
  },
  {
    id: 'kaya',
    name: '本榧木',
    desc: '棋圣御用名木 · 温润蜜金',
    type: 'wood',
    bgFrom: '#e6bd72',
    bgTo: '#d2a04c',
    grain: 'rgba(120, 72, 22, 0.14)',
    grid: '#6b4423',
    gridAlpha: 0.9,
    star: '#4a2f15',
    marker: '#2a1a0a',
    coord: '#4a2f15',
    frame: '#b9823c',
    frameBorder: '#8a5d28',
  },
  {
    id: 'shin-kaya',
    name: '新榧',
    desc: '浅金榧木 · 清澈明亮',
    type: 'wood',
    bgFrom: '#ecd9a3',
    bgTo: '#dcc483',
    grain: 'rgba(150, 110, 40, 0.13)',
    grid: '#7a5a2a',
    gridAlpha: 0.9,
    star: '#5a4018',
    marker: '#3a2a10',
    coord: '#5a4018',
    frame: '#c4a35c',
    frameBorder: '#9a7c3e',
  },
  {
    id: 'rosewood',
    name: '紫檀',
    desc: '名贵红木 · 深沉典雅',
    type: 'wood',
    bgFrom: '#a2603c',
    bgTo: '#85472b',
    grain: 'rgba(60, 20, 10, 0.20)',
    grid: '#3a1d10',
    gridAlpha: 0.85,
    star: '#f2ddc6',
    marker: '#f5e6d3',
    coord: '#f3e2cf',
    frame: '#6f3a22',
    frameBorder: '#4e2815',
  },
  {
    id: 'walnut',
    name: '胡桃木',
    desc: '巧克力深棕 · 稳重质感',
    type: 'wood',
    bgFrom: '#7c5430',
    bgTo: '#5c3b21',
    grain: 'rgba(30, 15, 5, 0.22)',
    grid: '#2e1c0e',
    gridAlpha: 0.85,
    star: '#e6cfac',
    marker: '#f1dcb8',
    coord: '#ecd9b8',
    frame: '#55341e',
    frameBorder: '#3a2510',
  },
  {
    id: 'bamboo',
    name: '竹',
    desc: '竹纹浅黄 · 清新自然',
    type: 'wood',
    bgFrom: '#e9e3b2',
    bgTo: '#d7cf88',
    grain: 'rgba(120, 110, 40, 0.16)',
    grid: '#6b6230',
    gridAlpha: 0.9,
    star: '#4a4318',
    marker: '#2a2608',
    coord: '#4a4318',
    frame: '#c2b86a',
    frameBorder: '#9a8f48',
  },
  {
    id: 'slate',
    name: '砚石',
    desc: '名砚青灰 · 冷峻沉静',
    type: 'stone',
    bgFrom: '#4c5258',
    bgTo: '#2f343a',
    grain: 'rgba(255, 255, 255, 0.05)',
    grid: '#cfd6dc',
    gridAlpha: 0.6,
    star: '#eaf0f4',
    marker: '#f4f8fb',
    coord: '#e6edf2',
    frame: '#3a3f45',
    frameBorder: '#23272c',
  },
  {
    id: 'celadon',
    name: '青花瓷',
    desc: '青花蓝釉 · 雅致名瓷',
    type: 'stone',
    bgFrom: '#2f73b0',
    bgTo: '#1a4a78',
    grain: 'rgba(255, 255, 255, 0.06)',
    grid: '#cfeaff',
    gridAlpha: 0.6,
    star: '#eaf6ff',
    marker: '#ffffff',
    coord: '#e6f3ff',
    frame: '#1c4d7a',
    frameBorder: '#123550',
  },
]

export const DEFAULT_BOARD_THEME = 'kaya'

export function getBoardTheme(id: string): BoardTheme {
  return BOARD_THEMES.find((t) => t.id === id) ?? BOARD_THEMES[1]
}
