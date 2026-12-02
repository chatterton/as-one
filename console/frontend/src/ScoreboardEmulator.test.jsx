import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { vi, beforeEach, afterEach, describe, it, expect } from 'vitest'
import { ScoreboardEmulator, GREYISH_BLACK } from './ScoreboardEmulator'
import scoreboardAddressTable from './scoreboard-lookup.json'
import logger from './logger'

const LED_COUNT = scoreboardAddressTable.length

const shared = vi.hoisted(() => ({
  messageHandler: null,
  connection: null,
  width: 310 // what useCheckedWidth reports as the rendered width
}))

vi.mock('mqtt', () => ({
  default: {
    connect: (address) => {
      shared.connection = {
        address,
        subscribeAsync: vi.fn(() => Promise.resolve()),
        on: (event, handler) => {
          if (event === 'message') shared.messageHandler = handler
        },
        end: vi.fn()
      }
      return shared.connection
    }
  }
}))

vi.mock('./hooks', () => ({
  useCheckedWidth: () => [() => {}, shared.width]
}))

vi.mock('react-konva', () => ({
  Stage: ({ children }) => <div>{children}</div>,
  Layer: ({ children }) => <>{children}</>,
  Rect: ({ x, y, width, height, fill }) => (
    <i data-x={x} data-y={y} data-width={width} data-height={height} data-fill={fill} />
  )
}))

// every rect on the board, keyed by its grid location ("x,y"). this
// is from the konva mock
function readBoard (container) {
  const board = new Map()
  for (const el of container.querySelectorAll('i')) {
    const size = Number(el.dataset.width)
    const key = Math.round(el.dataset.x / size) + ',' + Math.round(el.dataset.y / size)
    board.set(key, el.dataset)
  }
  return board
}

function fillAt (container, { x, y }) {
  return readBoard(container).get(x + ',' + y).fill
}

// a frame of rgb triplets, all off except the given { ledIndex: [r, g, b] }
function frameWith (lit = {}) {
  const frame = new Uint8Array(LED_COUNT * 3)
  for (const [index, rgb] of Object.entries(lit)) {
    frame.set(rgb, index * 3)
  }
  return frame
}

function receive (frame) {
  act(() => shared.messageHandler('asOne/score/all/direct', frame))
}

describe('ScoreboardEmulator', () => {
  let container
  let root

  function mount () {
    container = document.createElement('div')
    root = createRoot(container)
    act(() => {
      root.render(<ScoreboardEmulator address='ws://test' />)
    })
  }

  beforeEach(() => {
    vi.spyOn(logger, 'log').mockImplementation(() => {})
    shared.width = 310
  })

  afterEach(() => {
    act(() => { root.unmount() })
    vi.restoreAllMocks()
  })

  it('subscribes to the scoreboard feed at the given address', () => {
    mount()
    expect(shared.connection.address).toBe('ws://test')
    expect(shared.connection.subscribeAsync).toHaveBeenCalledWith('asOne/score/all/direct')
  })

  it('draws a fully dark 31x10 board before any data arrives', () => {
    mount()
    const board = readBoard(container)
    expect(board.size).toBe(31 * 10)
    for (const pixel of board.values()) {
      expect(pixel.fill).toBe(GREYISH_BLACK)
    }
  })

  it('lights the pixel the lookup table maps each LED to', () => {
    mount()
    receive(frameWith({ 0: [255, 0, 0], 70: [0, 128, 255] }))

    expect(fillAt(container, scoreboardAddressTable[0])).toBe('#ff0000')
    expect(fillAt(container, scoreboardAddressTable[70])).toBe('#0080ff')
    // and nothing else
    const lit = [...readBoard(container).values()].filter(p => p.fill !== GREYISH_BLACK)
    expect(lit).toHaveLength(2)
  })

  it('shows LEDs at or below 10% brightness as dark', () => {
    mount()
    // brightness is the channel sum over 255 * 3, so 10% is 25.5 per channel
    receive(frameWith({ 0: [25, 25, 25], 1: [26, 26, 26] }))

    expect(fillAt(container, scoreboardAddressTable[0])).toBe(GREYISH_BLACK)
    expect(fillAt(container, scoreboardAddressTable[1])).toBe('#1a1a1a')
  })

  it('replaces the previous frame entirely with each new one', () => {
    mount()
    receive(frameWith({ 5: [255, 255, 255] }))
    expect(fillAt(container, scoreboardAddressTable[5])).toBe('#ffffff')
    expect(fillAt(container, scoreboardAddressTable[6])).toBe(GREYISH_BLACK)

    receive(frameWith({ 6: [255, 255, 255] }))
    expect(fillAt(container, scoreboardAddressTable[5])).toBe(GREYISH_BLACK)
    expect(fillAt(container, scoreboardAddressTable[6])).toBe('#ffffff')
  })

  it('closes the mqtt connection when unmounted', () => {
    mount()
    const connection = shared.connection
    act(() => { root.unmount() })
    expect(connection.end).toHaveBeenCalledWith(true)
    // afterEach unmounts again; give it a fresh root so that is harmless
    root = createRoot(document.createElement('div'))
  })
})
