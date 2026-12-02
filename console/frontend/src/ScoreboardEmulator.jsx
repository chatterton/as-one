import { useEffect, useMemo, useState } from 'react'
import logger from './logger'
import { Layer, Rect, Stage } from 'react-konva'
import { useCheckedWidth } from './hooks'
import scoreboardAddressTable from './scoreboard-lookup.json'
import MQTT from 'mqtt'

const SCOREBOARD_WIDTH = 31
const SCOREBOARD_HEIGHT = 10
const GREYISH_BLACK = '#222222'

function ScoreboardEmulator (props) {
  const address = props.address

  const [leds, setLeds] = useState([])
  const [ref, checkedWidth] = useCheckedWidth()

  function _rgbToHex (r, g, b) {
    return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)
  }

  function _locationToKey (x, y) {
    return 'key_' + x + '_' + y
  }

  function _pixelSize (divWidth) {
    return divWidth / SCOREBOARD_WIDTH
  }

  // should run only at mount time to set up mqtt listener
  useEffect(() => {
    const mqtt = MQTT.connect(address)
    mqtt.subscribeAsync('asOne/score/all/direct')
      .then(() => logger.log('subscribed scoreboardemulator'))
      .catch(err => {
        logger.error('error connecting to mqtt')
        logger.error(err)
      })

    mqtt.on('message', function (_, message) {
      setLeds(message)
    })

    // gets fired when this is unmounted, closing the mqtt connection
    return () => mqtt.end(true)
  }, [address])

  // Watches the latest raw values and the render width. Computing
  // during render (i.e. memoized) limits it to one render per mqtt message
  const board = useMemo(() => {
    // Start from an all-dark screen
    const fills = []
    for (let i = 0; i < SCOREBOARD_WIDTH; i++) {
      fills.push(new Array(SCOREBOARD_HEIGHT).fill(GREYISH_BLACK))
    }

    // Process the incoming rgb triplets into hex colors at their screen location
    for (let i = 0; i < leds.length; i += 3) {
      const { x, y } = scoreboardAddressTable[i / 3]
      const brightnessPercentage = (leds[i] + leds[i + 1] + leds[i + 2]) / (255 * 3)
      // Magic number threshold below which the pixel will be shown as dim grey
      if (brightnessPercentage > 0.1) {
        fills[x][y] = _rgbToHex(leds[i], leds[i + 1], leds[i + 2])
      }
    }

    const pixelSize = _pixelSize(checkedWidth)
    return fills.flatMap((column, x) => column.map((fill, y) => (
      <Rect
        x={pixelSize * x} y={pixelSize * y} width={pixelSize} height={pixelSize}
        fill={fill} key={_locationToKey(x, y)}
      />
    )))
  }, [leds, checkedWidth])

  return (
    <div ref={ref}>
      <Stage width={checkedWidth} height={checkedWidth / 3}>
        <Layer>
          {board}
        </Layer>
      </Stage>
    </div>
  )
}

export { ScoreboardEmulator, GREYISH_BLACK }
