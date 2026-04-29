import { useMemo } from 'react'
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'

function StatCard({ label, value, sub, cls='val-white' }) {
  return (
    <div className="stat-card">
      <div className="stat-label">{label}</div>
      <div className={`stat-value ${cls}`}>{value}</div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  )
}

const CustomTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null
  return (
    <div style={{ background:'var(--bg3)', border:'1px solid var(--border)', padding:'8px 12px', fontSize:'0.7rem' }}>
      <div style={{ color:'var(--muted)', marginBottom:4 }}>{label}</div>
      <div style={{ color: payload[0].value >= 0 ? 'var(--accent)' : 'var(--red)' }}>
        {payload[0].value >= 0 ? '+' : ''}{payload[0].value?.toFixed(2)} USDC
      </div>
    </div>
  )
}

export default function Dashboard({ state, events, trades }) {
  const { stats, cash } = state

  // Build cumulative PnL chart data from closed trades
  const chartData = useMemo(() => {
    let cum = 0
    const closed = [...trades].reverse().filter(t => t.action === 'CLOSED' || t.action?.startsWith('CLOSED'))
    const pts = closed.map((t, i) => {
      cum += t.pnl || 0
      return { i: i+1, pnl: Math.round(cum * 1000) / 1000 }
    })
    if (!pts.length) return [{ i:0, pnl:0 }]
    return [{ i:0, pnl:0 }, ...pts]
  }, [trades])

  const totalPnl   = stats.daily_pnl ?? 0
  const winRate    = stats.win_rate_pct ?? 0
  const totalTrades= stats.total_trades ?? 0
  const bankroll   = 9.41
  const currentBal = bankroll + totalPnl

  // Recent events feed
  const recentEvents = events.slice(0, 25)

  return (
    <div>
      <div style={{ marginBottom:20, display:'flex', alignItems:'baseline', gap:8 }}>
        <h1 style={{ fontFamily:'var(--sans)', fontSize:'1.3rem', fontWeight:800, color:'#fff' }}>Dashboard</h1>
        <span style={{ color:'var(--muted)', fontSize:'0.7rem' }}>/ copy-trade overview</span>
      </div>

      {/* Stat row */}
      <div className="stat-grid">
        <StatCard
          label="Balance"
          value={`$${currentBal.toFixed(2)}`}
          sub={`started at $${bankroll}`}
          cls={currentBal >= bankroll ? 'val-green' : 'val-red'}
        />
        <StatCard
          label="Daily PnL"
          value={`${totalPnl >= 0 ? '+' : ''}$${totalPnl.toFixed(2)}`}
          sub={`${((totalPnl / bankroll)*100).toFixed(1)}% of bankroll`}
          cls={totalPnl >= 0 ? 'val-green' : 'val-red'}
        />
        <StatCard
          label="Win Rate"
          value={`${winRate.toFixed(1)}%`}
          sub={`${stats.winning_trades ?? 0}/${totalTrades} trades`}
          cls={winRate >= 55 ? 'val-green' : winRate >= 45 ? 'val-yellow' : 'val-red'}
        />
        <StatCard
          label="Total Trades"
          value={totalTrades}
          sub="since session start"
          cls="val-blue"
        />
        <StatCard
          label="Cash Available"
          value={`$${(cash ?? 0).toFixed(2)}`}
          sub="ready to deploy"
          cls="val-white"
        />
        <StatCard
          label="Open Positions"
          value={state.open_positions?.length ?? 0}
          sub="active markets"
          cls="val-yellow"
        />
      </div>

      {/* Chart + Feed */}
      <div className="grid-2 mb-20">
        {/* PnL chart */}
        <div className="card">
          <div className="card-header">
            Cumulative PnL
            <span style={{ fontSize:'0.65rem', color: totalPnl >= 0 ? 'var(--accent)' : 'var(--red)' }}>
              {totalPnl >= 0 ? '▲' : '▼'} {Math.abs(totalPnl).toFixed(2)} USDC
            </span>
          </div>
          <div className="chart-wrap">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top:4, right:4, bottom:0, left:-20 }}>
                <defs>
                  <linearGradient id="pnlGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={totalPnl >= 0 ? '#00e5a0' : '#ff4455'} stopOpacity={0.25}/>
                    <stop offset="100%" stopColor={totalPnl >= 0 ? '#00e5a0' : '#ff4455'} stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <XAxis dataKey="i" tick={false} axisLine={false} tickLine={false}/>
                <YAxis tick={{fontSize:9, fill:'#4a6070'}} axisLine={false} tickLine={false}/>
                <Tooltip content={<CustomTooltip/>}/>
                <Area
                  type="monotone" dataKey="pnl" stroke={totalPnl >= 0 ? '#00e5a0' : '#ff4455'}
                  fill="url(#pnlGrad)" strokeWidth={1.5} dot={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Live event feed */}
        <div className="card">
          <div className="card-header">
            Live Feed
            {state.running && <span className="live-dot"/>}
          </div>
          <div className="feed">
            {recentEvents.length === 0 && (
              <div style={{ color:'var(--muted)', fontSize:'0.72rem', padding:'8px 0' }}>
                Waiting for signals<span className="cursor"/>
              </div>
            )}
            {recentEvents.map(ev => (
              <div key={ev.id} className="feed-item">
                <div className={`feed-dot dot-${ev.dot}`}/>
                <span className="feed-time">{ev.ts}</span>
                <span className="feed-text">{ev.text}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Recent trades table */}
      <div className="card">
        <div className="card-header">Recent Trades</div>
        <div className="table-wrap">
          {trades.length === 0
            ? <div className="empty"><div className="empty-icon">📋</div>No trades yet</div>
            : <table>
                <thead>
                  <tr>
                    <th>Time</th><th>Action</th><th>Market</th>
                    <th>Side</th><th>Size</th><th>Price</th>
                    <th>PnL</th><th>Source</th><th>Latency</th>
                  </tr>
                </thead>
                <tbody>
                  {trades.slice(0, 15).map((t, i) => {
                    const time = new Date(t.ts * 1000).toLocaleTimeString()
                    const pnl  = t.pnl ?? 0
                    const isClosed = t.action?.startsWith('CLOSED')
                    return (
                      <tr key={i}>
                        <td style={{ color:'var(--muted)', fontSize:'0.68rem' }}>{time}</td>
                        <td>
                          <span className={`tag ${isClosed ? 'tag-closed' : t.action==='OPENED'?'tag-open':'tag-api'}`}>
                            {t.action?.replace('CLOSED:','')?.slice(0,12)}
                          </span>
                        </td>
                        <td style={{ fontFamily:'var(--mono)', fontSize:'0.68rem' }}>{t.market_id?.slice(0,12)}…</td>
                        <td><span className={`tag tag-${(t.side||'').toLowerCase()}`}>{t.side}</span></td>
                        <td style={{ color:'var(--text)' }}>${(t.size_usdc||0).toFixed(2)}</td>
                        <td style={{ color:'var(--muted)' }}>{(t.price||0).toFixed(4)}</td>
                        <td style={{ color: pnl > 0 ? 'var(--accent)' : pnl < 0 ? 'var(--red)' : 'var(--muted)' }}>
                          {isClosed ? `${pnl >= 0?'+':''}${pnl.toFixed(2)}` : '—'}
                        </td>
                        <td>
                          {t.source && (
                            <span className={`tag ${t.source==='mempool'?'tag-mempool':'tag-api'}`}>{t.source}</span>
                          )}
                        </td>
                        <td style={{ color:'var(--muted)' }}>
                          {t.latency_ms ? `${t.latency_ms}ms` : '—'}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
          }
        </div>
      </div>
    </div>
  )
}
