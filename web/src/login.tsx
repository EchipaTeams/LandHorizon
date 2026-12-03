import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import { SpeedInsights } from '@vercel/speed-insights/react'
import { LoginPage } from './LoginPage'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LoginPage />
    <SpeedInsights />
  </StrictMode>,
)
