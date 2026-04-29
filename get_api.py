"""
get_api_key.py — Run ONCE to derive your Polymarket API credentials.

Usage:
    pip install py-clob-client python-dotenv
    python get_api_key.py

Then copy the printed values into your .env file.
"""

import os
from dotenv import load_dotenv

load_dotenv()

try:
    from py_clob_client.client import ClobClient
except ImportError:
    print("❌  Run: pip install py-clob-client")
    raise SystemExit(1)

HOST       = "https://clob.polymarket.com"
CHAIN_ID   = 137   # Polygon mainnet
PRIVATE_KEY = os.getenv("PRIVATE_KEY", "")

if not PRIVATE_KEY:
    print("❌  Set PRIVATE_KEY in your .env file first.")
    raise SystemExit(1)

print(f"🔑  Deriving API credentials from wallet…")

# signature_type=0  → standard MetaMask/EOA wallet (private key controls the funds directly)
# signature_type=1  → Magic/email proxy wallet
# signature_type=2  → Gnosis Safe / browser proxy wallet (most Polymarket.com users)
#
# If you logged in to polymarket.com with MetaMask → use 0
# If you logged in with email → use 1
# If you logged in with browser wallet (most common) → use 2

SIG_TYPE = int(os.getenv("POLY_SIG_TYPE", "0"))

client = ClobClient(
    HOST,
    key=PRIVATE_KEY,
    chain_id=CHAIN_ID,
    signature_type=SIG_TYPE,
)

creds = client.create_or_derive_api_creds()

print("\n✅  Credentials derived. Add these to your .env:\n")
print(f"POLY_API_KEY={creds.api_key}")
print(f"POLY_API_SECRET={creds.api_secret}")
print(f"POLY_API_PASSPHRASE={creds.api_passphrase}")
print(f"POLY_SIG_TYPE={SIG_TYPE}")
print()

# Derive wallet address for verification
from eth_account import Account
acct = Account.from_key(PRIVATE_KEY)
print(f"ℹ️   Your signing address: {acct.address}")
print("    (Add as POLY_FUNDER_ADDRESS if using proxy wallet, otherwise leave blank)")