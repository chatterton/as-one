/* eslint-env mocha */
import React from 'react'
import ReactDOM from 'react-dom'
import { vi, afterAll } from 'vitest'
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
  ReactDOM.render(<App />, div)
  ReactDOM.unmountComponentAtNode(div)
})
