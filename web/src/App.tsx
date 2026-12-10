import { useEffect, useState } from 'react'
import './App.css'

const apiUrl = import.meta.env.VITE_API_URL ?? 'http://localhost:4000'

function App() {
  const [apiStatus, setApiStatus] = useState<'checking' | 'online' | 'offline'>('checking')

  useEffect(() => {
    const controller = new AbortController()
    fetch(`${apiUrl}/healthz`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error('API health check failed')
        setApiStatus('online')
      })
      .catch(() => {
        if (!controller.signal.aborted) setApiStatus('offline')
      })

    return () => {
      controller.abort()
    }
  }, [])

  return (
    <main className="shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="StockRoom home">
          <span className="brand-mark">S</span>
          <span>StockRoom</span>
        </a>
        <span className={`service-status status-${apiStatus}`}>
          <span className="status-dot" />
          API {apiStatus}
        </span>
      </header>

      <section className="welcome">
        <p className="eyebrow">ZENMARK DIGITAL / INVENTORY CORE</p>
        <h1>Know every unit.<br />Move with confidence.</h1>
        <p className="intro">
          A clear view of stock across your locations, from receiving to service
          and back.
        </p>
        <div className="feature-list" aria-label="Inventory principles">
          <article>
            <span className="feature-index">01</span>
            <div>
              <h2>One unit, one place</h2>
              <p>Every device is individually identified and has one current location.</p>
            </div>
          </article>
          <article>
            <span className="feature-index">02</span>
            <div>
              <h2>A traceable lifecycle</h2>
              <p>Follow stock through in-store, demo, faulty and service states.</p>
            </div>
          </article>
          <article>
            <span className="feature-index">03</span>
            <div>
              <h2>Your organization only</h2>
              <p>Inventory and service records are isolated by tenant.</p>
            </div>
          </article>
        </div>
        <footer className="welcome-footer">
          <span>PHASE 01</span>
          <span>Inventory foundation</span>
        </footer>
      </section>
    </main>
  )
}

export default App
