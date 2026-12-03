import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import { SpeedInsights } from '@vercel/speed-insights/react'
import App from './App'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <SpeedInsights />
  </StrictMode>,
)
