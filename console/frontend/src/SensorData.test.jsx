/* eslint-env mocha */
import React from 'react'
import ReactDOM from 'react-dom'
import { act } from 'react-dom/test-utils'
import { vi, beforeEach, afterEach, describe, it, expect } from 'vitest'
import { SensorData } from './SensorData'
import logger from './logger'

// vi.mock calls are hoisted above the imports, so the component under test
// sees these instead of the real modules
const shared = vi.hoisted(() => ({
  messageHandler: null, // the component's mqtt 'message' callback
  plot: null, // the most recently created fake uPlot
  frames: new Map() // pending requestAnimationFrame callbacks by id
}))

vi.mock('mqtt', () => ({
  default: {
    connect: () => ({
      subscribeAsync: () => Promise.resolve(),
      on: (event, handler) => {
        if (event === 'message') shared.messageHandler = handler
      },
      end: () => {}
    })
  }
}))

// Stub the chart: we only care about the data the component hands it, not
// canvas drawing (which jsdom cannot do anyway)
vi.mock('uplot', () => ({
  default: class FakePlot {
    constructor (opts, data) {
      this.opts = opts
      this.data = data
      this.destroyed = false
      shared.plot = this
    }

    setData (data) { this.data = data }
    setSize () {}
    destroy () { this.destroyed = true }
  }
}))

// Build a message in the backend's CSV format:
// name,s1,s2,s3,s4,epochMillis,position
function reading (name, time, values = [500, 500, 500, 500], position = 'LEFT') {
  return [name, ...values, time, position].join(',')
}

function send (message) {
  act(() => { shared.messageHandler('asOne/sensor/reading', message) })
}

// run one animation frame
function tick () {
  const callbacks = [...shared.frames.values()]
  shared.frames.clear()
  act(() => { callbacks.forEach(cb => cb(window.performance.now())) })
}

function seriesTimes () {
  return [...shared.plot.data[0]]
}

describe('SensorData', () => {
  let container

  beforeEach(() => {
    // jsdom has no ResizeObserver; useCheckedWidth only needs a no-op one
    vi.stubGlobal('ResizeObserver', class {
      observe () {}
      disconnect () {}
    })
    let nextFrameId = 1
    vi.stubGlobal('requestAnimationFrame', cb => {
      const id = nextFrameId++
      shared.frames.set(id, cb)
      return id
    })
    vi.stubGlobal('cancelAnimationFrame', id => { shared.frames.delete(id) })
    shared.messageHandler = null
    shared.plot = null
    shared.frames.clear()
    container = document.createElement('div')
    // StrictMode makes React call render-phase code (including setState
    // updater functions) more than once under test, flushing out any
    // side effects in render/updaters
    act(() => {
      ReactDOM.render(
        <React.StrictMode>
          <SensorData name='s1' address='ws://test' />
        </React.StrictMode>,
        container
      )
    })
  })

  afterEach(() => {
    act(() => { ReactDOM.unmountComponentAtNode(container) })
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  // Baseline regression test: interleave messages and ticks and check
  // nothing is lost, duplicated or reordered between the mqtt buffer and
  // the graph.
  it('graphs every reading exactly once, in order, across many ticks', () => {
    let t = 1000
    const expected = []
    for (let batch = 0; batch < 20; batch++) {
      for (let i = 0; i < 3; i++) {
        send(reading('s1', t))
        expected.push(t)
        t += 10
      }
      tick()
    }

    expect(seriesTimes()).toEqual(expected)
  })

  it('drops a reading whose timestamp goes backwards instead of crashing', () => {
    const log = vi.spyOn(logger, 'log').mockImplementation(() => {})

    send(reading('s1', 1000))
    send(reading('s1', 2000))
    tick()
    send(reading('s1', 1500)) // clock stepped back
    send(reading('s1', 2500))
    tick()

    expect(seriesTimes()).toEqual([1000, 2000, 2500])
    expect(log).toHaveBeenCalledWith(expect.stringContaining('non-chronological'))
  })

  it('ignores readings from other sensors, including ones sharing a name prefix', () => {
    send(reading('s1', 1000))
    send(reading('s10', 1005)) // would match a startsWith('s1') check
    send(reading('s2', 1010))
    send(reading('s1', 1020))
    tick()

    expect(seriesTimes()).toEqual([1000, 1020])
  })

  it('skips readings with a malformed timestamp', () => {
    send(reading('s1', 1000))
    send(reading('s1', 'garbage'))
    send(reading('s1', 1020))
    tick()

    expect(seriesTimes()).toEqual([1000, 1020])
  })

  it('centers the y axis on the average of all channels', () => {
    send(reading('s1', 1000, [100, 200, 300, 400]))
    send(reading('s1', 1010, [100, 200, 300, 400]))
    tick()

    const range = shared.plot.opts.scales.y.range(shared.plot)
    expect(range).toEqual([250 - 125, 250 + 125])
  })

  it('puts an unlabeled x gridline on every whole second', () => {
    const xAxis = shared.plot.opts.axes[0]
    const splits = xAxis.splits(shared.plot, 0, 10250, 15250)

    expect(splits).toEqual([11000, 12000, 13000, 14000, 15000])
    expect(xAxis.values(shared.plot, splits)).toEqual(['', '', '', '', ''])
  })

  it('stops drawing and tears down the chart on unmount', () => {
    const plot = shared.plot
    act(() => { ReactDOM.unmountComponentAtNode(container) })

    expect(plot.destroyed).toBe(true)
    expect(shared.frames.size).toBe(0)
  })
})
