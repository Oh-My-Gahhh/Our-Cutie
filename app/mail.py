import asyncio, json, os, urllib.request


def _send(to, subject, text):
    key = os.getenv("BREVO_API_KEY")
    if not key:
        if os.getenv("RENDER"):
            raise RuntimeError("BREVO_API_KEY is missing")
        print(f"[local email] {to}: {text}", flush=True)
        return
    body = {"sender": {"name": "Our-Cutie", "email": os.environ["MAIL_FROM"]},
            "to": [{"email": to}], "subject": subject, "textContent": text}
    req = urllib.request.Request("https://api.brevo.com/v3/smtp/email", json.dumps(body).encode(),
                                 {"api-key": key, "content-type": "application/json"})
    urllib.request.urlopen(req, timeout=15).close()


async def send(to, subject, text):
    await asyncio.to_thread(_send, to, subject, text)
