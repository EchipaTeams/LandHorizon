import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import { SpeedInsights } from '@vercel/speed-insights/react'
import { PrivacyPage } from './PrivacyPage'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PrivacyPage />
    <SpeedInsights />
  </StrictMode>,
)
