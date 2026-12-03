import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import { SpeedInsights } from '@vercel/speed-insights/react'
import { ReportPage } from './report/ReportPage'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ReportPage />
    <SpeedInsights />
  </StrictMode>,
)
