import { useState } from 'react'
import { useInterval } from './hooks'
import axios from 'axios'
import logger from './logger'
import { SensorData } from './SensorData'
import Row from 'react-bootstrap/Row'
import Col from 'react-bootstrap/Col'

const SENSOR_LIST_URL = '/sensors'
const POLL_MS = 1000
const POLL_WHEN_DOWN_MS = 7500

function SensorMonitor (props) {
  const address = props.address

  const [sensorList, setSensorList] = useState([])

  // poll less often while the server is down, and only log the first
  // failure of each outage rather than one per poll
  const [serverDown, setServerDown] = useState(false)

  async function pollServerAndUpdate () {
    try {
      const response = await axios.get(SENSOR_LIST_URL)
      setSensorList(response.data)
      setServerDown(false)
    } catch (error) {
      if (!serverDown) logger.error(error)
      setServerDown(true)
    }
  }

  useInterval(pollServerAndUpdate, serverDown ? POLL_WHEN_DOWN_MS : POLL_MS)

  return (
    <Row>
      {Object.keys(sensorList).map(sensorName =>
        <Col lg={6} md key={sensorName}>
          <SensorData name={sensorName} address={address} />
        </Col>
      )}
    </Row>
  )
}

export { SensorMonitor, POLL_MS, POLL_WHEN_DOWN_MS }
