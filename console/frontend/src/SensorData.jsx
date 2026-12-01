import React, { useState, useEffect, useRef } from 'react'
import { useCheckedWidth } from './hooks'
import logger from './logger'
import PropTypes from 'prop-types'
import MQTT from 'mqtt'
import UPlot from 'uplot'
import 'uplot/dist/uPlot.min.css'

SensorData.propTypes = {
  name: PropTypes.string.isRequired,
  address: PropTypes.string.isRequired
}

const GRAPH_AREA_PX = 125
const RING_SIZE = 300
const WINDOW_MS = 5000
const CHANNEL_COLORS = [
  'rgba(255, 0, 0, 0.75)',
  'rgba(187, 255, 187, 0.75)',
  'rgba(0, 187, 255, 0.75)',
  'rgba(187, 187, 187, 0.75)'
]
const AXIS_COLOR = '#bbbbbb'
const GRID_COLOR = 'rgba(255, 255, 255, 0.1)'

// center y axis on the average of every channel
function yRange (u) {
  const [times, ...channels] = u.data
  let average = 1
  if (times.length >= 2) {
    let sum = 0
    let count = 0
    for (const channel of channels) {
      for (const value of channel) {
        if (Number.isFinite(value)) {
          sum += value
          count++
        }
      }
    }
    if (count > 0) average = sum / count
  }
  return [average - GRAPH_AREA_PX, average + GRAPH_AREA_PX]
}

// sliding window so the trace scrolls every frame, including between readings
function xRange () {
  const now = Date.now()
  return [now - WINDOW_MS, now]
}

// gridline each whole second
function secondSplits (u, axisIdx, min, max) {
  const splits = []
  for (let t = Math.ceil(min / 1000) * 1000; t <= max; t += 1000) splits.push(t)
  return splits
}

function chartOptions (width) {
  const grid = { stroke: GRID_COLOR }
  const xAxis = {
    splits: secondSplits,
    values: (u, splits) => splits.map(() => ''),
    grid,
    ticks: { show: false },
    size: 0
  }
  const yAxis = { stroke: AXIS_COLOR, grid, ticks: { stroke: GRID_COLOR }, size: 40 }
  return {
    width,
    height: width / 3,
    ms: 1, // timestamps are epoch millis
    pxAlign: false, // otherwise lines snap to whole pixels and shimmer as they scroll
    legend: { show: false },
    cursor: { show: false },
    scales: {
      x: { time: true, range: xRange },
      y: { range: yRange }
    },
    axes: [xAxis, yAxis],
    series: [
      {},
      ...CHANNEL_COLORS.map((stroke, i) => ({
        label: `s${i + 1}`,
        stroke,
        width: 1,
        points: { show: false }
      }))
    ]
  }
}

function SensorData (props) {
  const address = props.address
  const name = props.name

  const [ref, checkedWidth] = useCheckedWidth()
  const [position, setPosition] = useState('')
  const chartElRef = useRef(null)
  const plotRef = useRef(null)
  // read when the chart is created; later changes go through setSize
  const checkedWidthRef = useRef(checkedWidth)
  checkedWidthRef.current = checkedWidth
  // readings that have arrived over mqtt but are not yet drawn
  const pendingRef = useRef([])

  // effectively an initializer because address and name do not change. message handler
  // pushes all of the state updates onto the pendingRef buffer
  useEffect(() => {
    const mqtt = MQTT.connect(address)
    mqtt.subscribeAsync('asOne/sensor/reading')
      .then(() => logger.log('subscribed sensor monitor'))
      .catch(e => {
        logger.error('error connecting to mqtt')
        logger.error(e)
      })

    mqtt.on('message', (_, message) => {
      if (message == null) return
      // name,s1,s2,s3,s4,epochMillis,position
      const reading = message.toString().split(',')
      if (reading[0] !== name) return
      pendingRef.current.push([
        parseInt(reading[5]),
        parseInt(reading[1]),
        parseInt(reading[2]),
        parseInt(reading[3]),
        parseInt(reading[4])
      ])
      setPosition(reading[6])
    })

    return () => mqtt.end(true)
  }, [address, name])

  // the initializer which owns the chart. add readings to ring and redraw once per
  // frame, per the call to window.requestAnimationFrame. does not use react rendering
  useEffect(() => {
    // columnar, the shape uPlot draws from: [times, s1, s2, s3, s4]
    const columns = [[], [], [], [], []]
    let lastTime = -Infinity

    const plot = new UPlot(chartOptions(checkedWidthRef.current), columns, chartElRef.current)
    plotRef.current = plot

    function drainPending () {
      const pending = pendingRef.current.splice(0)
      for (const point of pending) {
        if (!Number.isFinite(point[0])) continue // malformed timestamp
        if (point[0] < lastTime) {
          // timestamps out of order, a rare thing sent by the server from time to time
          logger.log(`sensor ${name}: non-chronological reading (${point[0]} < ${lastTime}), skipping`)
          continue
        }
        point.forEach((value, i) => columns[i].push(value))
        lastTime = point[0]
      }
      const excess = columns[0].length - RING_SIZE
      if (excess > 0) {
        for (const column of columns) column.splice(0, excess)
      }
    }

    let frameId
    function draw () {
      drainPending()
      plot.setData(columns) // also rescales, picking up the new x window
      frameId = window.requestAnimationFrame(draw)
    }
    frameId = window.requestAnimationFrame(draw)

    return () => {
      window.cancelAnimationFrame(frameId)
      plot.destroy()
      plotRef.current = null
    }
  }, [name])

  useEffect(() => {
    if (plotRef.current) {
      plotRef.current.setSize({ width: checkedWidth, height: checkedWidth / 3 })
    }
  }, [checkedWidth])

  return (
    <div ref={ref}>
      <div className='text-center'>{position + ': ' + name}</div>
      <div ref={chartElRef} />
    </div>
  )
}

export { SensorData }
