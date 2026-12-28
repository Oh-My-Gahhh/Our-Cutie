import asyncio, hmac, os, time
from argon2 import PasswordHasher
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field
from .db import q

router = APIRouter(prefix="/api")
ph = PasswordHasher()
fails: dict[str, list[float]] = {}


class Login(BaseModel):
    username: str = Field(min_length=3, max_length=24, pattern=r"^\w+$")
    password: str = Field(min_length=8, max_length=128)
    invite: str = ""


def current_user(request: Request) -> int:
    uid = request.session.get("uid")
    if not uid:
        raise HTTPException(401, "Please log in")
    return uid


@router.post("/register")
async def register(body: Login, request: Request):
    code = os.getenv("INVITE_CODE", "")
    if not code or not hmac.compare_digest(body.invite.encode(), code.encode()):
        raise HTTPException(403, "Wrong invite code")
    hashed = await asyncio.to_thread(ph.hash, body.password)
    rows = await q("INSERT INTO users (username,password_hash) VALUES (%s,%s) "
                   "ON CONFLICT DO NOTHING RETURNING id", body.username.lower(), hashed)
    if not rows:
        raise HTTPException(409, "That username is taken")
    request.session["uid"] = rows[0]["id"]
    return {"ok": True}


@router.post("/login")
async def login(body: Login, request: Request):
    name = body.username.lower()
    recent = [t for t in fails.get(name, []) if time.time() - t < 600]
    if len(recent) >= 5:
        raise HTTPException(429, "Too many tries. Wait 10 minutes.")
    rows = await q("SELECT id,password_hash FROM users WHERE username=%s", name)
    try:
        await asyncio.to_thread(ph.verify, rows[0]["password_hash"], body.password)
    except Exception:
        fails[name] = recent + [time.time()]
        raise HTTPException(401, "Wrong username or password")
    fails.pop(name, None)
    request.session["uid"] = rows[0]["id"]
    return {"ok": True}


@router.post("/logout")
async def logout(request: Request):
    request.session.clear()
    return {"ok": True}
