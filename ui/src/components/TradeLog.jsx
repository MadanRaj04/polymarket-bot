export default function TradeLog({ trades = [] }) {
  const total  = trades.length
  const closed = trades.filter(t => t.action?.startsWith('CLOSED'))
  const wins   = closed.filter(t => (t.pnl||0) > 0)
  const totalPnl = closed.reduce((s,t) => s + (t.pnl||0), 0)

  return (
    <div>
      <div style={{ marginBottom:20, display:'flex', alignItems:'baseline', gap:8 }}>
        <h1 style={{ fontFamily:'var(--sans)', fontSize:'1.3rem', fontWeight:800, color:'#fff' }}>Trade Log</h1>
        <span style={{ color:'var(--muted)', fontSize:'0.7rem' }}>/ {total} entries</span>
      </div>

      <div className="stat-grid" style={{ marginBottom:16 }}>
        <div className="stat-card">
          <div className="stat-label">Total PnL</div>
          <div className={`stat-value ${totalPnl>=0?'val-green':'val-red'}`}>
            {totalPnl>=0?'+':''}{totalPnl.toFixed(2)}
          </div>
          <div className="stat-sub">USDC realised</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Closed</div>
          <div className="stat-value val-white">{closed.length}</div>
          <div className="stat-sub">positions</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Win Rate</div>
          <div className={`stat-value ${wins.length/Math.max(1,closed.length)>=0.55?'val-green':'val-yellow'}`}>
            {closed.length ? (wins.length/closed.length*100).toFixed(1) : '0.0'}%
          </div>
          <div className="stat-sub">{wins.length} wins / {closed.length-wins.length} losses</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Best Trade</div>
          <div className="stat-value val-green">
            +{Math.max(0,...closed.map(t=>t.pnl||0)).toFixed(2)}
          </div>
          <div className="stat-sub">USDC profit</div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">All Trades</div>
        <div className="table-wrap">
          {trades.length === 0
            ? <div className="empty"><div className="empty-icon">📋</div>No trades recorded yet</div>
            : <table>
                <thead>
                  <tr>
                    <th>Time</th><th>Action</th><th>Market</th>
                    <th>Side</th><th>Size (USDC)</th><th>Price</th>
                    <th>PnL</th><th>Latency</th><th>Source</th>
                  </tr>
                </thead>
                <tbody>
                  {[...trades].map((t, i) => {
                    const time = new Date(t.ts * 1000).toLocaleTimeString()
                    const pnl  = t.pnl ?? 0
                    const isClosed = t.action?.startsWith('CLOSED')
                    return (
                      <tr key={i}>
                        <td style={{ color:'var(--muted)', fontSize:'0.68rem', whiteSpace:'nowrap' }}>{time}</td>
                        <td>
                          <span className={`tag ${isClosed ? (pnl>=0?'tag-open':'tag-no') : t.action==='OPENED'?'tag-open':'tag-api'}`}>
                            {isClosed ? 'CLOSED' : t.action}
                          </span>
                        </td>
                        <td style={{ fontFamily:'var(--mono)', fontSize:'0.65rem' }}>{t.market_id?.slice(0,14)}…</td>
                        <td><span className={`tag tag-${(t.side||'').toLowerCase()}`}>{t.side}</span></td>
                        <td>${(t.size_usdc||0).toFixed(2)}</td>
                        <td style={{ color:'var(--muted)' }}>{(t.price||0).toFixed(4)}</td>
                        <td style={{ color: pnl>0?'var(--accent)':pnl<0?'var(--red)':'var(--muted)', fontWeight: isClosed?700:400 }}>
                          {isClosed ? `${pnl>=0?'+':''}${pnl.toFixed(3)}` : '—'}
                        </td>
                        <td style={{ color:'var(--muted)' }}>{t.latency_ms ? `${t.latency_ms}ms` : '—'}</td>
                        <td>
                          {t.source && <span className={`tag ${t.source==='mempool'?'tag-mempool':'tag-api'}`}>{t.source}</span>}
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
