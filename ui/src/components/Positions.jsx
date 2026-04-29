export default function Positions({ positions = [] }) {
  return (
    <div>
      <div style={{ marginBottom:20, display:'flex', alignItems:'baseline', gap:8 }}>
        <h1 style={{ fontFamily:'var(--sans)', fontSize:'1.3rem', fontWeight:800, color:'#fff' }}>Positions</h1>
        <span style={{ color:'var(--muted)', fontSize:'0.7rem' }}>/ {positions.length} open</span>
      </div>

      <div className="card">
        {positions.length === 0
          ? <div className="empty"><div className="empty-icon">📊</div>No open positions</div>
          : <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Market</th><th>Side</th><th>Size</th>
                    <th>Entry</th><th>Current</th><th>PnL</th>
                    <th>Stop Loss</th><th>Trailing</th><th>Opened</th>
                  </tr>
                </thead>
                <tbody>
                  {positions.map((p, i) => {
                    const pnlPct = p.entry_price > 0
                      ? ((p.current_price - p.entry_price) / p.entry_price * 100)
                      : 0
                    const pnlUsd = p.size_usdc * pnlPct / 100
                    const time   = new Date(p.opened_at * 1000).toLocaleTimeString()
                    return (
                      <tr key={i}>
                        <td style={{ fontFamily:'var(--mono)', fontSize:'0.68rem' }}>{p.market_id?.slice(0,14)}…</td>
                        <td><span className={`tag tag-${(p.side||'').toLowerCase()}`}>{p.side}</span></td>
                        <td>${(p.size_usdc||0).toFixed(2)}</td>
                        <td style={{ color:'var(--muted)' }}>{(p.entry_price||0).toFixed(4)}</td>
                        <td style={{ color:'var(--text)' }}>{(p.current_price||0).toFixed(4)}</td>
                        <td style={{ color: pnlUsd>=0 ? 'var(--accent)' : 'var(--red)', fontWeight:700 }}>
                          {pnlUsd>=0?'+':''}{pnlUsd.toFixed(3)} ({pnlPct.toFixed(1)}%)
                        </td>
                        <td style={{ color:'var(--red)', fontSize:'0.68rem' }}>{(p.stop_loss||0).toFixed(4)}</td>
                        <td style={{ color:'var(--yellow)', fontSize:'0.68rem' }}>{(p.trailing_stop||0).toFixed(4)}</td>
                        <td style={{ color:'var(--muted)', fontSize:'0.68rem' }}>{time}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
        }
      </div>
    </div>
  )
}
