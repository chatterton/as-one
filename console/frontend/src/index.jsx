import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'

// Switch out default bootstrap for the Solar theme -- https://bootswatch.com/solar/
// import 'bootstrap/dist/css/bootstrap.css'
import './bootstrap-solar.css'

const root = createRoot(document.getElementById('root'))
root.render(<App />)
