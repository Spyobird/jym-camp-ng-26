# /// script
# dependencies = ["httpx", "qrcode[pil]"]
# ///
"""Throwaway bot for the Real-phone scan test ticket. Not product code.

Run:  BOT_TOKEN=<token from BotFather> uv run scan-test-bot.py
Then: send /code from one phone, scan the picture with the other phone's camera.
"""
import io, os, secrets, sys, time

import httpx
import qrcode


def qr_png(text: str) -> bytes:
    buf = io.BytesIO()
    qrcode.make(text).save(buf, format="PNG")
    return buf.getvalue()


assert qr_png("https://t.me/x?start=y").startswith(b"\x89PNG")  # self-check

TOKEN = os.environ.get("BOT_TOKEN") or sys.exit(__doc__)
http = httpx.Client(base_url=f"https://api.telegram.org/bot{TOKEN}/", timeout=40)


def call(method: str, **kw) -> dict:
    r = http.post(method, **kw).json()
    if not r["ok"]:
        print("API error:", r)
    return r.get("result")


me = call("getMe")["username"]
minted: dict[str, float] = {}  # token -> time minted; popped on first use
offset = 0
print(f"@{me} running. Ctrl-C to stop.")

while True:
    for u in call("getUpdates", json={"offset": offset, "timeout": 30}) or []:
        offset = u["update_id"] + 1
        m = u.get("message") or {}
        chat, text = m.get("chat", {}).get("id"), m.get("text", "")
        if not chat:
            continue
        now = time.time()
        if text.startswith("/start ") and len(text.split()) == 2:
            tok = text.split()[1]
            born = minted.pop(tok, None)
            state = f"valid, scanned {now - born:.0f}s after the code was sent" if born else "unknown or already used"
            reply = (f"Token {tok}: {state}.\n"
                     f"Message date field is {now - m['date']:.0f}s before the bot received it.")
        elif text.startswith("/code"):
            tok = secrets.token_urlsafe(16)  # 22 chars, within the 64-char payload limit
            minted[tok] = now
            call("sendPhoto",
                 data={"chat_id": chat, "protect_content": "true", "caption": "Scan me with the other phone's camera."},
                 files={"photo": ("code.png", qr_png(f"https://t.me/{me}?start={tok}"), "image/png")})
            continue
        elif text == "/outage":  # fake an outage: updates queue at Telegram meanwhile
            call("sendMessage", json={"chat_id": chat, "text": "Deaf for 60s. Scan a code and tap Start now."})
            time.sleep(60)
            continue
        else:
            reply ="Send /code to get a QR code. (Start arrived with no token.)" if text == "/start" else "Send /code."
        print(m.get("from", {}).get("username"), "|", text, "->", reply)
        call("sendMessage", json={"chat_id": chat, "text": reply})
