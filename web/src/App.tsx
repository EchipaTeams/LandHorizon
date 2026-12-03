import { Nav } from './components/Nav'
import { ScrollRail } from './components/ScrollRail'
import { Hero } from './components/Hero'
import { Sources } from './components/Sources'
import { BlindSpots } from './components/BlindSpots'
import { Checks } from './components/Checks'
import { HowItWorks } from './components/HowItWorks'
import { Audiences } from './components/Audiences'
import { DataSection } from './components/DataSection'
import { Faq } from './components/Faq'
import { CtaBand, Footer } from './components/Closing'
import { useEffect } from 'react'
import { startSmoothScroll } from './lib/lenis'

export default function App() {
  useEffect(() => startSmoothScroll(), [])

  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-full focus:bg-lime focus:px-4 focus:py-2 focus:text-forest-deep"
      >
        Skip to content
      </a>
      <Nav />
      <ScrollRail />
      <main id="main">
        <Hero />
        <Sources />
        <BlindSpots />
        <Checks />
        <HowItWorks />
        <Audiences />
        <DataSection />
        <Faq />
        <CtaBand />
      </main>
      <Footer />
    </>
  )
}
