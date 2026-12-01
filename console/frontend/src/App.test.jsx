import { createRoot } from 'react-dom/client'
import { vi, afterAll } from 'vitest'
import { act } from 'react'
import App from './App'

// uPlot (imported via SensorData) looks up the device pixel ratio through
// matchMedia as soon as it loads, and jsdom has no matchMedia. vi.hoisted
// runs before the imports above, so the stub is in place in time.
vi.hoisted(() => {
  vi.stubGlobal('matchMedia', query => ({
    matches: false,
    media: query,
    addEventListener () {},
    removeEventListener () {}
  }))
})

afterAll(() => vi.unstubAllGlobals())

it('renders without crashing', () => {
  const div = document.createElement('div')
  const root = createRoot(div)
  act(() => {
    root.render(<App />)
  })
  act(() => {
    root.unmount()
  })
})
