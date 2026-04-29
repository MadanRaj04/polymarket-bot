"""
Polymarket Bot — Live Dashboard
Run alongside the bot to view real-time stats:
    python dashboard.py
"""

import json
import time
from pathlib import Path
from datetime import datetime

try:
    from rich.console import Console
    from rich.table import Table
    from rich.panel import Panel
    from rich.layout import Layout
    from rich.live import Live
    from rich.text import Text
    HAS_RICH = True
except ImportError:
    HAS_RICH = False
    print("Install rich for dashboard: pip install rich")
    exit(1)

console = Console()

def load_trades():
    path = Path("logs/trades.jsonl")
    if not path.exists():
        return []
    trades = []
    with open(path) as f:
        for line in f:
            try:
                trades.append(json.loads(line))
            except Exception:
                pass
    return trades

def build_summary(trades):
    closed = [t for t in trades if t["action"].startswith("CLOSED")]
    wins   = [t for t in closed if t.get("pnl", 0) > 0]
    losses = [t for t in closed if t.get("pnl", 0) <= 0]
    total_pnl = sum(t.get("pnl", 0) for t in closed)
    win_rate  = len(wins) / len(closed) * 100 if closed else 0
    avg_lat   = (sum(t.get("latency_ms", 0) for t in trades) / len(trades)) if trades else 0

    t = Table(title="📊 Session Summary", show_header=True, header_style="bold cyan")
    t.add_column("Metric", style="bold")
    t.add_column("Value", justify="right")
    t.add_row("Total Trades",     str(len(trades)))
    t.add_row("Closed Positions", str(len(closed)))
    t.add_row("Wins",             f"[green]{len(wins)}[/green]")
    t.add_row("Losses",           f"[red]{len(losses)}[/red]")
    t.add_row("Win Rate",         f"{win_rate:.1f}%")
    t.add_row("Total PnL",        f"[{'green' if total_pnl >= 0 else 'red'}]{total_pnl:+.2f} USDC[/]")
    t.add_row("Avg Latency",      f"{avg_lat:.0f}ms")
    return t

def build_trade_table(trades):
    recent = sorted(trades, key=lambda x: x["ts"], reverse=True)[:20]
    t = Table(title="📋 Recent Trades", show_header=True, header_style="bold magenta")
    t.add_column("Time",    width=9)
    t.add_column("Action",  width=12)
    t.add_column("Market",  width=14)
    t.add_column("Side",    width=5)
    t.add_column("Size",    justify="right", width=8)
    t.add_column("Price",   justify="right", width=7)
    t.add_column("PnL",     justify="right", width=10)
    t.add_column("Lat(ms)", justify="right", width=8)

    for tr in recent:
        ts_str = tr["ts"][11:19]
        pnl    = tr.get("pnl", 0)
        pnl_s  = f"[green]{pnl:+.2f}[/green]" if pnl > 0 else (f"[red]{pnl:+.2f}[/red]" if pnl < 0 else "-")
        side_s = f"[cyan]{tr['side']}[/cyan]"
        action = tr["action"]
        if action == "OPENED":
            action_s = "[yellow]OPENED[/yellow]"
        elif "stop" in action.lower() or "loss" in action.lower():
            action_s = "[red]SL CLOSE[/red]"
        else:
            action_s = "[green]TP CLOSE[/green]"

        t.add_row(
            ts_str, action_s, tr["market_id"][:14], side_s,
            f"{tr['size_usdc']:.2f}", f"{tr['price']:.4f}",
            pnl_s, f"{tr.get('latency_ms', 0):.0f}"
        )
    return t

def run_dashboard():
    with Live(console=console, refresh_per_second=1, screen=True) as live:
        while True:
            trades = load_trades()
            layout = Layout()
            layout.split_column(
                Layout(Panel(
                    Text("Polymarket Copy-Trade Bot — Live Dashboard", justify="center", style="bold cyan"),
                    border_style="cyan"
                ), size=3),
                Layout(name="main"),
            )
            layout["main"].split_row(
                Layout(build_summary(trades), name="summary"),
                Layout(build_trade_table(trades), name="trades"),
            )
            live.update(layout)
            time.sleep(1)

if __name__ == "__main__":
    run_dashboard()
