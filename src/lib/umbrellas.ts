/**
 * The umbrellas over roadside phone stands. "text" is what reads best on the
 * first colour. The whites are tinted so they still show on a white page.
 */
export const UMBRELLAS = [
  { name: 'Orange and white', colours: ['#f26b1d', '#fde3c8'], text: '#14201a' },
  { name: 'Green and yellow', colours: ['#0c7a43', '#f7d84a'], text: '#ffffff' },
  { name: 'Blue and white', colours: ['#1b59c4', '#d8e4f7'], text: '#ffffff' },
  { name: 'Wine and peach', colours: ['#a3163b', '#f9cda9'], text: '#ffffff' },
  { name: 'Teal and orange', colours: ['#0a6f79', '#ff8a3d'], text: '#ffffff' },
  { name: 'Purple and pink', colours: ['#5b2a86', '#f4b8d4'], text: '#ffffff' },
  { name: 'Red and white', colours: ['#cf1f2e', '#f8d9da'], text: '#ffffff' },
  { name: 'Navy and mint', colours: ['#1f2f4d', '#93dcc4'], text: '#ffffff' },
] as const

export const umbrella = (index: number) => UMBRELLAS[index] ?? UMBRELLAS[0]
