import asyncio, json, os, time, urllib.request
from fastapi import APIRouter

USER_ID = "895560596064464956"
router = APIRouter()
cache = {"at": 0.0, "name": None}


def fetch(token):
    req = urllib.request.Request(f"https://discord.com/api/v10/users/{USER_ID}", headers={
        "Authorization": f"Bot {token}", "User-Agent": "DiscordBot (https://github.com/Oh-My-Gahhh/Our-Cutie, 1.0)"})
    with urllib.request.urlopen(req, timeout=8) as r:
        return json.load(r)["username"]


@router.get("/api/discord")
async def discord_name():  # the token stays on the server; the result is cached for 10 minutes
    token = os.getenv("DISCORD_BOT_TOKEN")
    if token and time.time() - cache["at"] > 600:
        cache["at"] = time.time()
        try:
            cache["name"] = await asyncio.to_thread(fetch, token)
        except Exception as e:
            print(f"discord lookup failed: {e}", flush=True)
    return {"username": cache["name"]}
