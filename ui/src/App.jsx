import { useState, useEffect, useCallback, useRef } from 'react'
import Dashboard from './components/Dashboard.jsx'
import Settings  from './components/Settings.jsx'
import TradeLog  from './components/TradeLog.jsx'
import Positions from './components/Positions.jsx'
import {
  LayoutDashboard, Settings2, List, Layers,
  Activity, Radio
} from 'lucide-react'

const INITIAL_STATE = {
  running: false, paused: false, started_at: null, cash: 9.41,
  open_positions: [],
  stats: { total_trades:0, winning_trades:0, daily_pnl:0, weekly_pnl:0, win_rate_pct:0, open_pnl:0 },
}

export default function App() {
  const [view,    setView]    = useState('dashboard')
  const [state,   setState]   = useState(INITIAL_STATE)
  const [events,  setEvents]  = useState([])
  const [trades,  setTrades]  = useState([])
  const [config,  setConfig]  = useState(null)
  const [wsOk,    setWsOk]    = useState(false)
  const wsRef = useRef(null)

  // ── WebSocket ─────────────────────────────────────────────────────────────
  useEffect(() => {
    const connect = () => {
      const proto = location.protocol === 'https:' ? 'wss' : 'ws'
      const ws    = new WebSocket(`${proto}://${location.host}/ws`)
      wsRef.current = ws
      ws.onopen    = () => setWsOk(true)
      ws.onclose   = () => { setWsOk(false); setTimeout(connect, 2000) }
      ws.onerror   = () => ws.close()
      ws.onmessage = (e) => {
        const ev = JSON.parse(e.data)
        handleEvent(ev)
      }
    }
    connect()
    return () => wsRef.current?.close()
  }, [])

  const handleEvent = useCallback((ev) => {
    const ts = new Date(ev.ts * 1000).toLocaleTimeString()

    if (ev.type === 'init') {
      setState(ev.state)
      return
    }
    if (ev.stats) setState(s => ({ ...s, stats: ev.stats }))

    let dot = 'blue', text = ''
    if (ev.type === 'trade_detected') {
      dot  = 'yellow'
      text = `Detected ${ev.side} on ${ev.market_id?.slice(0,10)}… | price=${ev.price} | via ${ev.source}`
      setTrades(t => [{
        ts: ev.ts, action: 'DETECTED', market_id: ev.market_id,
        side: ev.side, size_usdc: ev.size_usdc, price: ev.price,
        pnl: 0, latency_ms: 0, source: ev.source,
      }, ...t].slice(0,200))
    } else if (ev.type === 'trade_executed') {
      dot  = 'green'
      text = `Copied ${ev.side} on ${ev.market_id?.slice(0,10)}… | $${ev.size_usdc} @ ${ev.fill_price} | ${ev.latency_ms}ms`
      setTrades(t => [{
        ts: ev.ts, action: 'OPENED', market_id: ev.market_id,
        side: ev.side, size_usdc: ev.size_usdc, price: ev.fill_price,
        pnl: 0, latency_ms: ev.latency_ms, source: 'executed',
      }, ...t].slice(0,200))
    } else if (ev.type === 'position_closed') {
      dot  = ev.pnl >= 0 ? 'green' : 'red'
      text = `Closed ${ev.market_id?.slice(0,10)}… | PnL ${ev.pnl >= 0 ? '+' : ''}${ev.pnl?.toFixed(2)} USDC | ${ev.reason}`
      setTrades(t => [{
        ts: ev.ts, action: `CLOSED`, market_id: ev.market_id,
        side: '-', size_usdc: 0, price: 0, pnl: ev.pnl,
        latency_ms: 0, source: ev.reason,
      }, ...t].slice(0,200))
    } else if (ev.type === 'bot_started') {
      dot = 'green'; text = 'Bot started — tracking wallet'
      setState(s => ({ ...s, running:true, paused:false }))
    } else if (ev.type === 'bot_stopped') {
      dot = 'red'; text = 'Bot stopped'
      setState(s => ({ ...s, running:false }))
    } else if (ev.type === 'bot_paused') {
      dot = 'yellow'; text = ev.paused ? 'Bot paused' : 'Bot resumed'
      setState(s => ({ ...s, paused: ev.paused }))
    } else if (ev.type === 'config_updated') {
      dot = 'blue'; text = 'Configuration updated'
    }

    if (text) {
      setEvents(prev => [{ ts, dot, text, id: Date.now() + Math.random() }, ...prev].slice(0, 80))
    }
  }, [])

  // ── REST ──────────────────────────────────────────────────────────────────
  useEffect(() => {
    fetch('/api/config').then(r => r.json()).then(setConfig).catch(() => {})
    fetch('/api/trades').then(r => r.json()).then(t => setTrades([...t].reverse())).catch(() => {})
    fetch('/api/status').then(r => r.json()).then(setState).catch(() => {})
  }, [])

  const sendControl = async (action) => {
    await fetch('/api/control', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({action}) })
  }
  const saveConfig = async (cfg) => {
    await fetch('/api/config', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(cfg) })
    setConfig(cfg)
  }

  // ── Status pill ────────────────────────────────────────────────────────────
  const statusPill = state.running
    ? (state.paused ? { cls:'pill-paused', label:'PAUSED' } : { cls:'pill-live', label:'LIVE' })
    : { cls:'pill-stopped', label:'STOPPED' }

  const nav = [
    { id:'dashboard', icon:<LayoutDashboard size={13}/>, label:'Dashboard' },
    { id:'positions', icon:<Layers size={13}/>,          label:'Positions' },
    { id:'trades',    icon:<List size={13}/>,             label:'Trade Log' },
    { id:'settings',  icon:<Settings2 size={13}/>,        label:'Settings' },
  ]

  const TARGET = '0xe1d6b5…1bd907'

  return (
    <div className="app">
      {/* Header */}
      <header className="header">
        <span className="header-logo">POLY<span>BOT</span></span>
        <span className={`header-pill ${statusPill.cls}`}>
          {state.running && !state.paused && <span className="live-dot" style={{marginRight:5}}/>}
          {statusPill.label}
        </span>
        <span className={`header-pill ${wsOk ? 'pill-live' : 'pill-stopped'}`} style={{fontSize:'0.6rem'}}>
          <Radio size={9} style={{marginRight:4}}/>WS {wsOk ? 'OK' : 'OFF'}
        </span>
        <div className="header-spacer"/>
        <span className="header-wallet">TARGET <span>{TARGET}</span></span>
        <div className="flex gap-12">
          {!state.running
            ? <button className="btn btn-green" onClick={() => sendControl('start')}><Activity size={11}/>Start</button>
            : <>
                <button className="btn btn-yellow" onClick={() => sendControl('pause')}>
                  {state.paused ? '▶ Resume' : '⏸ Pause'}
                </button>
                <button className="btn btn-red" onClick={() => sendControl('stop')}>■ Stop</button>
              </>
          }
        </div>
      </header>

      {/* Sidebar */}
      <nav className="nav">
        <div className="nav-section">Navigation</div>
        {nav.map(n => (
          <div key={n.id} className={`nav-item ${view===n.id?'active':''}`} onClick={() => setView(n.id)}>
            {n.icon}{n.label}
          </div>
        ))}
        <div className="nav-section" style={{marginTop:12}}>Signal Feed</div>
        <div style={{padding:'0 12px'}}>
          <div className="feed" style={{maxHeight:200}}>
            {events.length === 0 && <div style={{padding:'8px 0',color:'var(--muted)',fontSize:'0.65rem'}}>Waiting…<span className="cursor"/></div>}
            {events.slice(0,15).map(ev => (
              <div key={ev.id} className="feed-item" style={{padding:'6px 8px'}}>
                <div className={`feed-dot dot-${ev.dot}`}/>
                <span style={{fontSize:'0.6rem',color:'var(--muted)',minWidth:50}}>{ev.ts}</span>
              </div>
            ))}
          </div>
        </div>
      </nav>

      {/* Main */}
      <main className="main">
        {view === 'dashboard' && <Dashboard state={state} events={events} trades={trades}/>}
        {view === 'positions' && <Positions positions={state.open_positions} />}
        {view === 'trades'    && <TradeLog  trades={trades}/>}
        {view === 'settings'  && config && <Settings config={config} onSave={saveConfig}/>}
        {view === 'settings'  && !config && <div className="empty"><div className="empty-icon">⚙</div>Loading config…</div>}
      </main>
    </div>
  )
}
