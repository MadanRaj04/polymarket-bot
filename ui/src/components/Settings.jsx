import { useState } from 'react'
import { Save, RotateCcw } from 'lucide-react'

function Toggle({ value, onChange }) {
  return (
    <div className={`toggle ${value ? 'on' : ''}`} onClick={() => onChange(!value)}/>
  )
}

function Field({ label, children }) {
  return (
    <div className="field">
      <label>{label}</label>
      {children}
    </div>
  )
}

function RangeField({ label, value, min, max, step=0.1, suffix='%', onChange }) {
  return (
    <div className="field">
      <label>{label}</label>
      <div className="range-row">
        <input type="range" min={min} max={max} step={step} value={value}
          onChange={e => onChange(parseFloat(e.target.value))} style={{ flex:1 }}/>
        <span className="range-val">{value}{suffix}</span>
      </div>
    </div>
  )
}

export default function Settings({ config, onSave }) {
  const [cfg, setCfg] = useState(JSON.parse(JSON.stringify(config)))
  const [saved, setSaved] = useState(false)

  const set = (path, value) => {
    const keys = path.split('.')
    setCfg(prev => {
      const next = JSON.parse(JSON.stringify(prev))
      let obj = next
      for (let i = 0; i < keys.length - 1; i++) obj = obj[keys[i]]
      obj[keys[keys.length-1]] = value
      return next
    })
  }

  const handleSave = async () => {
    await onSave(cfg)
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  const handleReset = () => setCfg(JSON.parse(JSON.stringify(config)))

  return (
    <div>
      <div style={{ marginBottom:20, display:'flex', alignItems:'center', justifyContent:'space-between' }}>
        <div style={{ display:'flex', alignItems:'baseline', gap:8 }}>
          <h1 style={{ fontFamily:'var(--sans)', fontSize:'1.3rem', fontWeight:800, color:'#fff' }}>Settings</h1>
          <span style={{ color:'var(--muted)', fontSize:'0.7rem' }}>/ hot-reload supported</span>
        </div>
        <div className="flex gap-12">
          <button className="btn btn-ghost" onClick={handleReset}><RotateCcw size={11}/>Reset</button>
          <button className="btn btn-green" onClick={handleSave}>
            <Save size={11}/>{saved ? '✓ Saved!' : 'Save Config'}
          </button>
        </div>
      </div>

      <div className="settings-grid">
        {/* Capital */}
        <div className="card">
          <div className="settings-section">
            <h3>Capital</h3>
            <Field label="Total Bankroll (USDC)">
              <input type="number" step="0.01" min="1" value={cfg.capital.total_bankroll_usdc}
                onChange={e => set('capital.total_bankroll_usdc', parseFloat(e.target.value))}/>
            </Field>
            <RangeField label="Max Risk Per Trade"
              value={cfg.capital.max_risk_per_trade_pct} min={1} max={25} step={0.5}
              onChange={v => set('capital.max_risk_per_trade_pct', v)}/>
            <Field label="Max Open Positions">
              <input type="number" min="1" max="20" value={cfg.capital.max_open_positions}
                onChange={e => set('capital.max_open_positions', parseInt(e.target.value))}/>
            </Field>
            <RangeField label="Cash Reserve"
              value={cfg.capital.reserve_pct} min={0} max={30} step={1}
              onChange={v => set('capital.reserve_pct', v)}/>
          </div>
        </div>

        {/* Copy Trade */}
        <div className="card">
          <div className="settings-section">
            <h3>Copy Trade</h3>
            <Field label="Copy Ratio (target size multiplier)">
              <input type="number" step="0.001" min="0.001" max="1" value={cfg.copy_trade.copy_ratio}
                onChange={e => set('copy_trade.copy_ratio', parseFloat(e.target.value))}/>
            </Field>
            <Field label="Min Trade Size (USDC)">
              <input type="number" step="0.1" min="0.1" value={cfg.copy_trade.min_trade_size_usdc}
                onChange={e => set('copy_trade.min_trade_size_usdc', parseFloat(e.target.value))}/>
            </Field>
            <Field label="Max Trade Size (USDC)">
              <input type="number" step="0.1" min="0.5" value={cfg.copy_trade.max_trade_size_usdc}
                onChange={e => set('copy_trade.max_trade_size_usdc', parseFloat(e.target.value))}/>
            </Field>
            <RangeField label="Skip if Odds Moved >"
              value={cfg.copy_trade.skip_if_odds_moved_pct} min={0.5} max={10} step={0.5}
              onChange={v => set('copy_trade.skip_if_odds_moved_pct', v)}/>
            <RangeField label="Slippage Tolerance"
              value={cfg.copy_trade.slippage_tolerance_pct} min={0.5} max={5} step={0.25}
              onChange={v => set('copy_trade.slippage_tolerance_pct', v)}/>
          </div>
        </div>

        {/* Stop Loss */}
        <div className="card">
          <div className="settings-section">
            <h3>Stop Loss</h3>
            <div className="toggle-row">
              <span className="toggle-label">Enable Stop Loss</span>
              <Toggle value={cfg.stop_loss.enabled} onChange={v => set('stop_loss.enabled', v)}/>
            </div>
            <div style={{ opacity: cfg.stop_loss.enabled ? 1 : 0.4, pointerEvents: cfg.stop_loss.enabled ? 'auto':'none', marginTop:8 }}>
              <RangeField label="Per-Position Stop Loss"
                value={cfg.stop_loss.per_position_stop_loss_pct} min={5} max={90} step={1}
                onChange={v => set('stop_loss.per_position_stop_loss_pct', v)}/>
              <div className="toggle-row">
                <span className="toggle-label">Trailing Stop</span>
                <Toggle value={cfg.stop_loss.trailing_stop_enabled}
                  onChange={v => set('stop_loss.trailing_stop_enabled', v)}/>
              </div>
              {cfg.stop_loss.trailing_stop_enabled && (
                <RangeField label="Trailing Stop Distance"
                  value={cfg.stop_loss.trailing_stop_pct} min={5} max={50} step={1}
                  onChange={v => set('stop_loss.trailing_stop_pct', v)}/>
              )}
              <RangeField label="Daily Loss Limit"
                value={cfg.stop_loss.daily_loss_limit_pct} min={5} max={80} step={1}
                onChange={v => set('stop_loss.daily_loss_limit_pct', v)}/>
              <RangeField label="Weekly Loss Limit"
                value={cfg.stop_loss.weekly_loss_limit_pct} min={10} max={100} step={5}
                onChange={v => set('stop_loss.weekly_loss_limit_pct', v)}/>
            </div>
          </div>
        </div>

        {/* Take Profit */}
        <div className="card">
          <div className="settings-section">
            <h3>Take Profit</h3>
            <div className="toggle-row">
              <span className="toggle-label">Enable Take Profit</span>
              <Toggle value={cfg.take_profit.enabled} onChange={v => set('take_profit.enabled', v)}/>
            </div>
            {cfg.take_profit.enabled && (
              <div style={{ marginTop:8 }}>
                <RangeField label="Per-Position Take Profit"
                  value={cfg.take_profit.per_position_take_profit_pct} min={10} max={200} step={5}
                  onChange={v => set('take_profit.per_position_take_profit_pct', v)}/>
              </div>
            )}
          </div>

          <div className="settings-section" style={{ marginTop:16 }}>
            <h3>Filters</h3>
            <Field label="Min Market Volume (USDC)">
              <input type="number" step="1000" min="0" value={cfg.filters.min_market_volume_usdc}
                onChange={e => set('filters.min_market_volume_usdc', parseFloat(e.target.value))}/>
            </Field>
            <Field label="Skip Markets Closing Within (min)">
              <input type="number" step="1" min="1" value={cfg.filters.skip_if_market_closes_in_minutes}
                onChange={e => set('filters.skip_if_market_closes_in_minutes', parseInt(e.target.value))}/>
            </Field>
            <RangeField label="Max Spread"
              value={cfg.filters.max_spread_pct} min={0.5} max={10} step={0.5}
              onChange={v => set('filters.max_spread_pct', v)}/>
          </div>
        </div>

        {/* Tracking */}
        <div className="card">
          <div className="settings-section">
            <h3>Tracking</h3>
            <Field label="Target Wallet">
              <input type="text" value={cfg.tracking.target_wallet}
                onChange={e => set('tracking.target_wallet', e.target.value)}/>
            </Field>
            <RangeField label="Poll Interval" suffix="ms"
              value={cfg.tracking.poll_interval_ms} min={200} max={2000} step={100}
              onChange={v => set('tracking.poll_interval_ms', v)}/>
            <div className="toggle-row">
              <span className="toggle-label">WebSocket Tracking</span>
              <Toggle value={cfg.tracking.use_websocket} onChange={v => set('tracking.use_websocket', v)}/>
            </div>
            <div className="toggle-row">
              <span className="toggle-label">Mempool (fastest)</span>
              <Toggle value={cfg.tracking.use_blockchain_mempool}
                onChange={v => set('tracking.use_blockchain_mempool', v)}/>
            </div>
          </div>
        </div>

        {/* Alerts */}
        <div className="card">
          <div className="settings-section">
            <h3>Alerts</h3>
            <div className="toggle-row">
              <span className="toggle-label">Telegram Alerts</span>
              <Toggle value={cfg.alerts.telegram_enabled} onChange={v => set('alerts.telegram_enabled', v)}/>
            </div>
            {cfg.alerts.telegram_enabled && (
              <div style={{ marginTop:8, fontSize:'0.7rem', color:'var(--muted)', padding:'8px', background:'var(--bg3)', borderRadius:3 }}>
                Set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in your .env file
              </div>
            )}
            <div className="toggle-row">
              <span className="toggle-label">Alert on Trade</span>
              <Toggle value={cfg.alerts.alert_on_trade} onChange={v => set('alerts.alert_on_trade', v)}/>
            </div>
            <div className="toggle-row">
              <span className="toggle-label">Alert on Stop Loss</span>
              <Toggle value={cfg.alerts.alert_on_stop_loss} onChange={v => set('alerts.alert_on_stop_loss', v)}/>
            </div>
          </div>

          <div className="settings-section" style={{ marginTop:16 }}>
            <h3>Odds Filter</h3>
            <RangeField label="Min Odds Threshold"
              value={cfg.copy_trade.min_odds_threshold} min={0.01} max={0.3} step={0.01} suffix=""
              onChange={v => set('copy_trade.min_odds_threshold', v)}/>
            <RangeField label="Max Odds Threshold"
              value={cfg.copy_trade.max_odds_threshold} min={0.7} max={0.99} step={0.01} suffix=""
              onChange={v => set('copy_trade.max_odds_threshold', v)}/>
            <RangeField label="Max Delay to Execute" suffix="ms"
              value={cfg.copy_trade.max_delay_ms} min={500} max={5000} step={100}
              onChange={v => set('copy_trade.max_delay_ms', v)}/>
          </div>
        </div>
      </div>

      {/* Raw JSON preview */}
      <div className="card" style={{ marginTop:16 }}>
        <div className="card-header">Config Preview (JSON)</div>
        <pre style={{
          fontSize:'0.65rem', color:'var(--muted)', overflow:'auto',
          maxHeight:200, lineHeight:1.5, fontFamily:'var(--mono)'
        }}>
          {JSON.stringify(cfg, null, 2)}
        </pre>
      </div>
    </div>
  )
}
