import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { vi, beforeEach, afterEach, describe, it, expect } from 'vitest'
import axios from 'axios'
import { SensorMonitor, POLL_MS, POLL_WHEN_DOWN_MS } from './SensorMonitor'
import logger from './logger'

vi.mock('axios', () => ({ default: { get: vi.fn() } }))

// each sensor's live graph is sensordata's business
// here we only care which sensors get one
vi.mock('./SensorData', () => ({
  SensorData: ({ name }) => <div data-sensor={name} />
}))

function failNextPoll () {
  axios.get.mockRejectedValueOnce(new Error('Network Error'))
}

function succeedNextPoll (sensors = { s1: {} }) {
  axios.get.mockResolvedValueOnce({ data: sensors })
}

// advance the clock and let any requests it kicks off settle
async function advance (ms) {
  await act(() => vi.advanceTimersByTimeAsync(ms))
}

describe('SensorMonitor', () => {
  let container
  let root
  let logError

  beforeEach(() => {
    vi.useFakeTimers()
    logError = vi.spyOn(logger, 'error').mockImplementation(() => {})
    container = document.createElement('div')
    root = createRoot(container)
    act(() => {
      root.render(
        <React.StrictMode>
          <SensorMonitor address='ws://test' />
        </React.StrictMode>
      )
    })
  })

  afterEach(() => {
    act(() => { root.unmount() })
    vi.useRealTimers()
    vi.restoreAllMocks()
    axios.get.mockReset()
  })

  it('renders a graph for each sensor the server lists', async () => {
    succeedNextPoll({ s1: {}, s2: {} })
    await advance(POLL_MS)

    const names = [...container.querySelectorAll('[data-sensor]')]
      .map(el => el.dataset.sensor)
    expect(names).toEqual(['s1', 's2'])
  })

  it('polls less often while the server is down, and recovers', async () => {
    failNextPoll()
    succeedNextPoll()
    await advance(POLL_MS)
    expect(axios.get).toHaveBeenCalledTimes(1)

    await advance(POLL_WHEN_DOWN_MS - 1)
    expect(axios.get).toHaveBeenCalledTimes(1)
    await advance(1)
    expect(axios.get).toHaveBeenCalledTimes(2)

    // back up, so back to the normal rate
    await advance(POLL_MS)
    expect(axios.get).toHaveBeenCalledTimes(3)
  })

  it('logs only the first of a run of failed polls', async () => {
    failNextPoll()
    failNextPoll()
    failNextPoll()
    await advance(POLL_MS)
    await advance(POLL_WHEN_DOWN_MS)
    await advance(POLL_WHEN_DOWN_MS)

    expect(axios.get).toHaveBeenCalledTimes(3)
    expect(logError).toHaveBeenCalledTimes(1)
  })

  it('logs again if the server fails after recovering', async () => {
    failNextPoll()
    failNextPoll()
    succeedNextPoll()
    failNextPoll()
    failNextPoll()
    await advance(POLL_MS)
    await advance(POLL_WHEN_DOWN_MS)
    await advance(POLL_WHEN_DOWN_MS) // succeeds
    await advance(POLL_MS)
    await advance(POLL_WHEN_DOWN_MS)

    expect(axios.get).toHaveBeenCalledTimes(5)
    expect(logError).toHaveBeenCalledTimes(2)
  })
})
