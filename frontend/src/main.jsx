import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import './index.css'
import App from './App.jsx'
import { initAnalytics } from './lib/analytics.js'
import { Analytics } from '@vercel/analytics/react'

// First-party visitor tracking, for the admin pages. Never blocks the page.
try { initAnalytics() } catch { /* ignore */ }

const queryClient = new QueryClient({
  defaultOptions: { queries: { refetchOnWindowFocus: false, retry: 1, staleTime: 5 * 60_000 } },
})

class ErrorBoundary extends React.Component {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(error, info) { console.error('App crashed:', error, info) }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main role="alert" style={{ minHeight: '100dvh', display: 'grid', placeContent: 'center', justifyItems: 'center', gap: 14, padding: 24, textAlign: 'center' }}>
        <h1 style={{ fontSize: 24, fontWeight: 800 }}>This page stopped working</h1>
        <p style={{ fontSize: 15, color: 'var(--text-secondary)', maxWidth: 380, lineHeight: 1.55 }}>The problem is on our side. Reloading usually fixes it.</p>
        <button type="button" className="btn" onClick={() => window.location.reload()}>Reload the page</button>
        <a href="/?tab=home" className="link-btn">Go to the home page</a>
      </main>
    )
  }
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <ErrorBoundary>
    <BrowserRouter>
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>
    </BrowserRouter>
    {/* Not the admin: its addresses can hold a visitor's id, and Vercel's numbers can't be deleted one by one. */}
    <Analytics beforeSend={(event) => (new URL(event.url).pathname.startsWith('/admin') ? null : event)} />
  </ErrorBoundary>
)
