"""
server.py — FastAPI bridge between the Polymarket bot and the React UI.

Runs alongside polymarket_bot.py and exposes:
  GET  /api/status       — bot status + live stats
  GET  /api/config       — current config
  POST /api/config       — update config (hot-reload)
  POST /api/control      — start / stop / pause bot
  GET  /api/trades       — trade journal
  GET  /api/positions    — open positions
  WS   /ws               — real-time event stream

Run:
    pip install fastapi uvicorn
    python server.py
"""

import asyncio
import json
import os
import time
from pathlib import Path
from typing import List, Set

from fastapi import FastAPI, WebSocket, WebSocketDisconnect, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
import uvicorn

app = FastAPI(title="Polymarket Bot API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Shared state (in a real setup, import from polymarket_bot module) ─────────
CONFIG_PATH = Path("config.json")
TRADES_PATH = Path("logs/trades.jsonl")

bot_state = {
    "running":     False,
    "paused":      False,
    "started_at":  None,
    "cash":        9.41,
    "open_positions": [],
    "stats": {
        "total_trades":   0,
        "winning_trades": 0,
        "daily_pnl":      0.0,
        "weekly_pnl":     0.0,
        "win_rate_pct":   0.0,
        "open_pnl":       0.0,
    },
    "last_detected": None,
}

# WebSocket broadcast
connected_clients: Set[WebSocket] = set()

async def broadcast(event: dict):
    dead = set()
    for ws in connected_clients:
        try:
            await ws.send_json(event)
        except Exception:
            dead.add(ws)
    connected_clients.difference_update(dead)


# ── REST endpoints ─────────────────────────────────────────────────────────────

@app.get("/api/status")
async def get_status():
    return bot_state

@app.get("/api/config")
async def get_config():
    if not CONFIG_PATH.exists():
        raise HTTPException(404, "config.json not found")
    return json.loads(CONFIG_PATH.read_text())

@app.post("/api/config")
async def update_config(new_config: dict):
    CONFIG_PATH.write_text(json.dumps(new_config, indent=2))
    await broadcast({"type": "config_updated", "ts": time.time()})
    return {"ok": True}

@app.post("/api/control")
async def control(action: dict):
    cmd = action.get("action")
    if cmd == "start":
        bot_state["running"] = True
        bot_state["paused"]  = False
        bot_state["started_at"] = time.time()
        await broadcast({"type": "bot_started", "ts": time.time()})
    elif cmd == "stop":
        bot_state["running"] = False
        bot_state["paused"]  = False
        await broadcast({"type": "bot_stopped", "ts": time.time()})
    elif cmd == "pause":
        bot_state["paused"] = not bot_state["paused"]
        await broadcast({"type": "bot_paused", "paused": bot_state["paused"], "ts": time.time()})
    return {"ok": True, "state": bot_state}

@app.get("/api/trades")
async def get_trades(limit: int = 100):
    if not TRADES_PATH.exists():
        return []
    trades = []
    with open(TRADES_PATH) as f:
        for line in f:
            try:
                trades.append(json.loads(line))
            except Exception:
                pass
    return trades[-limit:]

@app.get("/api/positions")
async def get_positions():
    return bot_state["open_positions"]


# ── WebSocket ─────────────────────────────────────────────────────────────────

@app.websocket("/ws")
async def ws_endpoint(ws: WebSocket):
    await ws.accept()
    connected_clients.add(ws)
    # Send initial state
    await ws.send_json({"type": "init", "state": bot_state})
    try:
        while True:
            await ws.receive_text()   # keep-alive / client pings
    except WebSocketDisconnect:
        connected_clients.discard(ws)


# ── Serve built React UI ──────────────────────────────────────────────────────
UI_DIST = Path("ui/dist")
if UI_DIST.exists():
    app.mount("/assets", StaticFiles(directory=str(UI_DIST / "assets")), name="assets")

    @app.get("/{full_path:path}")
    async def serve_spa(full_path: str):
        index = UI_DIST / "index.html"
        if index.exists():
            return FileResponse(str(index))
        raise HTTPException(404)


# ── Push mock data for development ────────────────────────────────────────────
async def _mock_stream():
    """Sends fake events so the UI looks alive during dev."""
    import random
    sides   = ["YES", "NO"]
    markets = ["0xabc123", "0xdef456", "0x789xyz", "0xpoly99"]
    await asyncio.sleep(3)
    while True:
        await asyncio.sleep(random.uniform(2, 6))
        if not connected_clients:
            continue
        event_type = random.choice(["trade_detected", "trade_executed", "position_closed"])
        if event_type == "trade_detected":
            ev = {
                "type": "trade_detected",
                "ts": time.time(),
                "market_id": random.choice(markets),
                "side": random.choice(sides),
                "price": round(random.uniform(0.1, 0.9), 4),
                "size_usdc": round(random.uniform(200, 2000), 2),
                "source": random.choice(["api", "mempool"]),
            }
        elif event_type == "trade_executed":
            bot_state["stats"]["total_trades"] += 1
            pnl_this = round(random.uniform(-1, 1.5), 2)
            if pnl_this > 0:
                bot_state["stats"]["winning_trades"] += 1
            bot_state["stats"]["daily_pnl"] = round(bot_state["stats"]["daily_pnl"] + pnl_this, 2)
            wt = bot_state["stats"]["winning_trades"]
            tt = bot_state["stats"]["total_trades"]
            bot_state["stats"]["win_rate_pct"] = round(wt / tt * 100, 1) if tt else 0
            ev = {
                "type": "trade_executed",
                "ts": time.time(),
                "market_id": random.choice(markets),
                "side": random.choice(sides),
                "size_usdc": round(random.uniform(0.5, 1.0), 2),
                "fill_price": round(random.uniform(0.1, 0.9), 4),
                "latency_ms": random.randint(80, 600),
                "stats": bot_state["stats"],
            }
        else:
            pnl = round(random.uniform(-0.8, 1.2), 2)
            bot_state["stats"]["daily_pnl"] = round(bot_state["stats"]["daily_pnl"] + pnl, 2)
            ev = {
                "type": "position_closed",
                "ts": time.time(),
                "market_id": random.choice(markets),
                "pnl": pnl,
                "reason": random.choice(["Trailing stop", "Take profit", "Stop loss"]),
                "stats": bot_state["stats"],
            }
        await broadcast(ev)

@app.on_event("startup")
async def startup():
    Path("logs").mkdir(exist_ok=True)
    #asyncio.create_task(_mock_stream())


if __name__ == "__main__":
    uvicorn.run("server:app", host="0.0.0.0", port=8000, reload=True)
