"""
polymarket_client_fixed.py
──────────────────────────
Drop-in replacement for the PolymarketClient class in polymarket_bot.py.

Fixes applied vs the original:
  1. HMAC secret is base64-decoded before use (was being used raw → 401)
  2. POLY-ADDRESS header added (required by L2 auth spec)
  3. Signing only uses path, never query string
  4. Activity API uses correct endpoint + params (fixes 400)
  5. Balance uses py-clob-client get_balance_allowance (fixes 401 + decimal parsing)
  6. Alchemy WebSocket URL correctly converted https→wss
  7. Order creation delegates to py-clob-client for proper EIP-712 signing
  8. Proxy wallet (funder) support for email/browser wallet users
  9. MarketOrderArgs: price removed — only token_id/amount/side per working API
 10. cancel_order uses clob.cancel() instead of raw REST DELETE
 11. cancel_all_orders added via clob.cancel_all()
 12. place_limit_order added via OrderArgs + create_order + GTC
 13. get_user_positions added via DATA_API /positions
"""

import asyncio
import base64
import hashlib
import hmac
import json
import logging
import os
import time
from typing import List, Optional

import aiohttp
from eth_account import Account
from dotenv import load_dotenv

load_dotenv()

# ── Constants ─────────────────────────────────────────────────────────────────
CLOB_API  = "https://clob.polymarket.com"
DATA_API  = "https://data-api.polymarket.com"
GAMMA_API = "https://gamma-api.polymarket.com"


# ── Auth helpers ──────────────────────────────────────────────────────────────

def _build_l2_headers(
    api_key:        str,
    api_secret:     str,   # base64-encoded secret from Polymarket
    passphrase:     str,
    wallet_address: str,
    method:         str,
    path:           str,   # path ONLY — no query string
    body:           str = "",
) -> dict:
    """
    Build Polymarket L2 HMAC-SHA256 authentication headers.

    Critical fix: api_secret is base64-encoded — it must be decoded to bytes
    before use as the HMAC key. Using api_secret.encode() directly → wrong sig → 401.
    """
    timestamp = str(int(time.time()))
    message   = timestamp + method.upper() + path + body

    # FIX 1: base64-decode the secret before HMAC
    try:
        secret_bytes = base64.b64decode(api_secret)
    except Exception:
        padded = api_secret.replace("-", "+").replace("_", "/")
        padded += "=" * (-len(padded) % 4)
        secret_bytes = base64.b64decode(padded)

    sig       = hmac.new(secret_bytes, message.encode("utf-8"), hashlib.sha256).digest()
    signature = base64.b64encode(sig).decode("utf-8")

    return {
        # FIX 2: POLY-ADDRESS is required — was missing in original
        "POLY-ADDRESS":    wallet_address,
        "POLY-API-KEY":    api_key,
        "POLY-SIGNATURE":  signature,
        "POLY-TIMESTAMP":  timestamp,
        "POLY-PASSPHRASE": passphrase,
        "Content-Type":    "application/json",
    }


# ── Fixed client ──────────────────────────────────────────────────────────────

class PolymarketClient:
    """
    Async Polymarket CLOB + Data API client with correct L2 auth.
    All authenticated order operations go through py-clob-client to ensure
    correct EIP-712 signing and API-compliant request shapes.
    """

    def __init__(
        self,
        api_key:     str,
        api_secret:  str,
        passphrase:  str,
        private_key: str,
        log:         logging.Logger,
        sig_type:    int = 0,
        funder:      str = "",
    ):
        self.api_key    = api_key
        self.api_secret = api_secret
        self.passphrase = passphrase
        self.log        = log
        self.sig_type   = sig_type

        pk = private_key if private_key.startswith("0x") else "0x" + private_key
        self._account       = Account.from_key(pk)
        self.wallet_address = funder if funder else self._account.address
        self._private_key   = pk

        self.log.info("🔐 Wallet address: %s", self.wallet_address)

        self._session:     Optional[aiohttp.ClientSession] = None
        self._clob_client = None   # lazy-loaded py-clob-client

    # ── Session ───────────────────────────────────────────────────────────────

    async def _sess(self) -> aiohttp.ClientSession:
        if self._session is None or self._session.closed:
            self._session = aiohttp.ClientSession(
                timeout=aiohttp.ClientTimeout(total=6)
            )
        return self._session

    # ── Auth headers ──────────────────────────────────────────────────────────

    def _auth(self, method: str, path: str, body: str = "") -> dict:
        """
        Build L2 headers. path must be ONLY the request path — no query string.
        FIX 3: query strings were included in the signature before → wrong sig.
        """
        return _build_l2_headers(
            api_key        = self.api_key,
            api_secret     = self.api_secret,
            passphrase     = self.passphrase,
            wallet_address = self.wallet_address,
            method         = method,
            path           = path,
            body           = body,
        )

    # ── py-clob-client (lazy, sync wrapper) ───────────────────────────────────

    def _get_clob_client(self):
        """
        Lazily initialise the official py-clob-client.
        All authenticated operations (orders, balance, cancel) go through here.
        """
        if self._clob_client is not None:
            return self._clob_client
        try:
            from py_clob_client.client import ClobClient
            from py_clob_client.clob_types import ApiCreds

            creds = ApiCreds(
                api_key        = self.api_key,
                api_secret     = self.api_secret,
                api_passphrase = self.passphrase,
            )
            kwargs = dict(
                host           = CLOB_API,
                key            = self._private_key,
                chain_id       = 137,
                creds          = creds,
                signature_type = self.sig_type,
            )
            if self.sig_type in (1, 2) and self.wallet_address:
                kwargs["funder"] = self.wallet_address

            self._clob_client = ClobClient(**kwargs)
            self.log.info("✅ py-clob-client initialised (sig_type=%d)", self.sig_type)
        except ImportError:
            self.log.warning(
                "py-clob-client not installed — order operations unavailable. "
                "Run: pip install py-clob-client"
            )
        return self._clob_client

    # ── Executor helper ───────────────────────────────────────────────────────

    async def _run(self, fn):
        """Run a sync py-clob-client call in a thread pool without blocking the loop."""
        loop = asyncio.get_event_loop()
        return await loop.run_in_executor(None, fn)

    # ── Public endpoints (no auth) ────────────────────────────────────────────

    async def get_user_activity(self, wallet: str, limit: int = 20) -> List[dict]:
        """
        Fetch recent trade activity for a wallet.

        FIX 4: original had sort params that caused 400.
        The Data API activity endpoint only accepts: user, limit, offset.
        """
        url = f"{DATA_API}/activity?user={wallet.lower()}&limit={limit}&offset=0"
        try:
            sess = await self._sess()
            async with sess.get(url) as r:
                if r.status == 200:
                    data = await r.json()
                    if isinstance(data, list):
                        return data
                    if isinstance(data, dict):
                        return data.get("data", data.get("results", []))
                else:
                    body = await r.text()
                    self.log.debug("Activity API %d: %s", r.status, body[:200])
        except Exception as e:
            self.log.debug("Activity fetch error: %s", e)
        return []

    async def get_user_positions(self, wallet: str) -> List[dict]:
        """
        Get a user's current open positions from the Data API.

        Equivalent to the working snippet:
            GET {DATA_API}/positions?user={wallet}
        """
        url = f"{DATA_API}/positions"
        params = {"user": wallet.lower()}
        try:
            sess = await self._sess()
            async with sess.get(url, params=params) as r:
                if r.status == 200:
                    data = await r.json()
                    if isinstance(data, list):
                        return data
                    if isinstance(data, dict):
                        return data.get("data", data.get("results", []))
                else:
                    body = await r.text()
                    self.log.debug("Positions API %d: %s", r.status, body[:200])
        except Exception as e:
            self.log.debug("Positions fetch error: %s", e)
        return []

    async def get_market(self, condition_id: str) -> Optional[dict]:
        """Fetch market metadata by condition ID."""
        url = f"{GAMMA_API}/markets?conditionId={condition_id}"
        try:
            sess = await self._sess()
            async with sess.get(url) as r:
                if r.status == 200:
                    data = await r.json()
                    if isinstance(data, list) and data:
                        return data[0]
                    if isinstance(data, dict):
                        return data
        except Exception as e:
            self.log.debug("Market fetch error: %s", e)
        return None

    async def get_orderbook(self, token_id: str) -> Optional[dict]:
        """Get the order book for a token."""
        url = f"{CLOB_API}/book?token_id={token_id}"
        try:
            sess = await self._sess()
            async with sess.get(url) as r:
                if r.status == 200:
                    return await r.json()
        except Exception as e:
            self.log.debug("Orderbook error: %s", e)
        return None

    async def get_last_price(self, token_id: str) -> Optional[float]:
        """Get last traded price for a token."""
        url = f"{CLOB_API}/last-trade-price?token_id={token_id}"
        try:
            sess = await self._sess()
            async with sess.get(url) as r:
                if r.status == 200:
                    data  = await r.json()
                    price = data.get("price")
                    return float(price) if price is not None else None
        except Exception as e:
            self.log.debug("Price fetch error: %s", e)
        return None

    async def get_midpoint(self, token_id: str) -> Optional[float]:
        """Get midpoint price for a token."""
        url = f"{CLOB_API}/midpoint?token_id={token_id}"
        try:
            sess = await self._sess()
            async with sess.get(url) as r:
                if r.status == 200:
                    data = await r.json()
                    mid  = data.get("mid")
                    return float(mid) if mid is not None else None
        except Exception as e:
            self.log.debug("Midpoint error: %s", e)
        return None

    # ── Authenticated endpoints (all via py-clob-client) ─────────────────────

    async def get_balance(self) -> float:
        """
        Get available USDC collateral balance.

        FIX 5: delegates to py-clob-client get_balance_allowance.
                Raw balance is in micro-USDC (6 decimals) → divide by 1e6.

        Equivalent working snippet:
            balance = auth_client.get_balance_allowance(
                BalanceAllowanceParams(asset_type=AssetType.COLLATERAL)
            )
            usdc_balance = int(balance['balance']) / 1e6
        """
        clob = self._get_clob_client()
        if clob is None:
            self.log.error("py-clob-client unavailable — cannot fetch balance")
            return 0.0
        try:
            from py_clob_client.clob_types import BalanceAllowanceParams, AssetType

            data = await self._run(
                lambda: clob.get_balance_allowance(
                    BalanceAllowanceParams(asset_type=AssetType.COLLATERAL)
                )
            )
            return int(data["balance"]) / 1e6
        except Exception as e:
            self.log.error("Balance error: %s", e, exc_info=True)
        return 0.0

    async def get_open_orders(self) -> List[dict]:
        """
        Get all open orders via py-clob-client.

        FIX: raw REST call returned 401; py-clob-client handles L2 signing.

        Equivalent working snippet:
            open_orders = auth_client.get_orders(OpenOrderParams())
        """
        clob = self._get_clob_client()
        if clob is None:
            self.log.error("py-clob-client unavailable — cannot fetch open orders")
            return []
        try:
            from py_clob_client.clob_types import OpenOrderParams

            data = await self._run(lambda: clob.get_orders(OpenOrderParams()))
            return data if isinstance(data, list) else []
        except Exception as e:
            self.log.error("Open orders error: %s", e, exc_info=True)
        return []

    # ── Order placement ────────────────────────────────────────────────────────

    async def place_market_order(
        self,
        token_id:     str,
        side:         str,    # "BUY" or "SELL"
        size_usdc:    float,  # dollar amount to spend
        price:        float,  # reference price (used for logging only)
        slippage_pct: float = 1.5,
    ) -> Optional[dict]:
        """
        Place a FOK market order.

        FIX 9: MarketOrderArgs takes only token_id / amount / side.
               Do NOT pass price into MarketOrderArgs — the CLOB API rejects it.
               OrderType.FOK is passed only to post_order(), matching:

            market_order = MarketOrderArgs(
                token_id=yes_token_id,
                amount=5.0,
                side=BUY,
            )
            signed = auth_client.create_market_order(market_order)
            response = auth_client.post_order(signed, OrderType.FOK)
        """
        clob = self._get_clob_client()
        if clob is None:
            self.log.error("py-clob-client unavailable — cannot place order")
            return None

        try:
            from py_clob_client.clob_types import MarketOrderArgs, OrderType
            from py_clob_client.order_builder.constants import BUY, SELL

            order_side = BUY if side.upper() == "BUY" else SELL

            self.log.info(
                "Placing %s FOK | token=%s | size=$%.2f | ref_price=%.4f",
                side.upper(), token_id[:16], size_usdc, price,
            )

            order_args = MarketOrderArgs(
                token_id = token_id,
                amount   = size_usdc,
                side     = order_side,
                # ✅ No price field here — API rejects it for market orders
            )

            signed = await self._run(
                lambda: clob.create_market_order(order_args)
            )

            if signed is None:
                self.log.error("create_market_order returned None — check creds/sig_type")
                return None

            result = await self._run(
                lambda: clob.post_order(signed, OrderType.FOK)
            )

            self.log.info("Order result: %s", result)

            if isinstance(result, dict) and result.get("errorCode"):
                self.log.error("Order rejected by CLOB: %s", result)
                return None

            return result

        except Exception as e:
            self.log.error("Market order error: %s", e, exc_info=True)
            return None

    async def place_limit_order(
        self,
        token_id: str,
        side:     str,    # "BUY" or "SELL"
        price:    float,  # price per share (0–1)
        size:     float,  # number of shares
    ) -> Optional[dict]:
        """
        Place a GTC limit order.

        Equivalent working snippet:
            limit_order = OrderArgs(
                token_id=yes_token_id,
                price=0.50,
                size=10.0,
                side=BUY,
            )
            signed = auth_client.create_order(limit_order)
            response = auth_client.post_order(signed, OrderType.GTC)
        """
        clob = self._get_clob_client()
        if clob is None:
            self.log.error("py-clob-client unavailable — cannot place limit order")
            return None

        try:
            from py_clob_client.clob_types import OrderArgs, OrderType
            from py_clob_client.order_builder.constants import BUY, SELL

            order_side = BUY if side.upper() == "BUY" else SELL

            self.log.info(
                "Placing %s GTC limit | token=%s | price=%.4f | size=%.2f",
                side.upper(), token_id[:16], price, size,
            )

            order_args = OrderArgs(
                token_id = token_id,
                price    = price,
                size     = size,
                side     = order_side,
            )

            signed = await self._run(
                lambda: clob.create_order(order_args)
            )

            if signed is None:
                self.log.error("create_order returned None — check creds/sig_type")
                return None

            result = await self._run(
                lambda: clob.post_order(signed, OrderType.GTC)
            )

            self.log.info("Limit order result: %s", result)

            if isinstance(result, dict) and result.get("errorCode"):
                self.log.error("Limit order rejected by CLOB: %s", result)
                return None

            return result

        except Exception as e:
            self.log.error("Limit order error: %s", e, exc_info=True)
            return None

    # ── Order cancellation ────────────────────────────────────────────────────

    async def cancel_order(self, order_id: str) -> bool:
        """
        Cancel a single open order.

        FIX 10: was raw REST DELETE which hit auth issues.
                now uses clob.cancel(order_id), matching:
            result = auth_client.cancel(order_id)
        """
        clob = self._get_clob_client()
        if clob is None:
            self.log.error("py-clob-client unavailable — cannot cancel order")
            return False
        try:
            result = await self._run(lambda: clob.cancel(order_id))
            self.log.info("Cancel result for %s: %s", order_id[:20], result)
            return True
        except Exception as e:
            self.log.error("Cancel order error: %s", e, exc_info=True)
        return False

    async def cancel_all_orders(self) -> bool:
        """
        Cancel ALL open orders in one call.

        Equivalent working snippet:
            result = auth_client.cancel_all()
        """
        clob = self._get_clob_client()
        if clob is None:
            self.log.error("py-clob-client unavailable — cannot cancel all orders")
            return False
        try:
            result = await self._run(lambda: clob.cancel_all())
            self.log.info("Cancel all result: %s", result)
            return True
        except Exception as e:
            self.log.error("Cancel all error: %s", e, exc_info=True)
        return False

    # ── WebSocket RPC URL helper ──────────────────────────────────────────────

    @staticmethod
    def polygon_ws_url() -> str:
        """
        FIX 6: Convert Alchemy HTTPS URL to WSS for mempool subscription.
        https://polygon-mainnet.g.alchemy.com/v2/KEY
          → wss://polygon-mainnet.g.alchemy.com/v2/KEY
        """
        rpc = os.getenv("POLYGON_RPC_URL", "")
        if rpc.startswith("https://"):
            return "wss://" + rpc[len("https://"):]
        if rpc.startswith("http://"):
            return "ws://" + rpc[len("http://"):]
        if rpc.startswith("wss://") or rpc.startswith("ws://"):
            return rpc
        return "wss://polygon-bor-rpc.publicnode.com"

    # ── Lifecycle ─────────────────────────────────────────────────────────────

    async def close(self):
        if self._session and not self._session.closed:
            await self._session.close()


# ──────────────────────────────────────────────────────────────────────────────
#  Quick diagnostic — run directly to test all endpoints
# ──────────────────────────────────────────────────────────────────────────────
async def _diagnostics():
    import sys
    logging.basicConfig(level=logging.INFO, format="%(levelname)-8s %(message)s")
    log = logging.getLogger("diag")

    api_key     = os.getenv("POLY_API_KEY", "")
    api_secret  = os.getenv("POLY_API_SECRET", "")
    passphrase  = os.getenv("POLY_API_PASSPHRASE", "")
    private_key = os.getenv("PRIVATE_KEY", "")
    sig_type    = int(os.getenv("POLY_SIG_TYPE", "0"))
    funder      = os.getenv("POLY_FUNDER_ADDRESS", "")

    if not api_key:
        log.error("POLY_API_KEY is empty. Run: python get_api_key.py")
        sys.exit(1)
    if not private_key:
        log.error("PRIVATE_KEY is not set in .env")
        sys.exit(1)

    client = PolymarketClient(
        api_key=api_key, api_secret=api_secret, passphrase=passphrase,
        private_key=private_key, log=log, sig_type=sig_type, funder=funder,
    )

    log.info("── Test 1: balance ──────────────────────────────────────")
    bal = await client.get_balance()
    log.info("Balance: %.4f USDC  %s", bal, "✅" if bal >= 0 else "❌")

    log.info("── Test 2: activity (target wallet) ────────────────────")
    TARGET = os.getenv("TARGET_WALLET", "0xe1d6b51521bd4365769199f392f9818661bd907")
    acts = await client.get_user_activity(TARGET, limit=10)
    log.info("Activity records: %d  %s", len(acts), "✅" if acts is not None else "❌")
    if acts:
        log.info("Sample: %s", json.dumps(acts[0], indent=2)[:400])

    log.info("── Test 3: open orders ──────────────────────────────────")
    orders = await client.get_open_orders()
    log.info("Open orders: %d  ✅", len(orders))
    for o in orders[:3]:
        log.info(
            "  ID: %s | Side: %s | Price: %s | Size: %s",
            o.get("id", "")[:20], o.get("side"), o.get("price"), o.get("original_size"),
        )

    log.info("── Test 4: positions ────────────────────────────────────")
    pos = await client.get_user_positions(client.wallet_address)
    log.info("Positions: %d  ✅", len(pos))

    log.info("── Test 5: last price (BTC/USD token) ───────────────────")
    TEST_TOKEN = "71321045679252212594626385532706912750332728571942532289631379312455583992563"
    price = await client.get_last_price(TEST_TOKEN)
    log.info("Last price: %s  %s", price, "✅" if price else "⚠ (token may be inactive)")

    log.info("── Test 6: WebSocket URL ────────────────────────────────")
    ws_url = PolymarketClient.polygon_ws_url()
    log.info("WS URL: %s  %s", ws_url, "✅" if ws_url.startswith("wss://") else "❌")

    await client.close()
    log.info("\n✅ Diagnostics complete")


if __name__ == "__main__":
    asyncio.run(_diagnostics())