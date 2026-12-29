import asyncio, hashlib, hmac, os, re, secrets, time
from argon2 import PasswordHasher
from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, Field
from .db import ROOT, hide, q
from .mail import send

router = APIRouter(prefix="/api")
ph = PasswordHasher()
fails: dict[str, list[float]] = {}


EMAIL = r"^[^@\s]+@[^@\s]+\.[^@\s]+$"


class Login(BaseModel):
    username: str = Field(min_length=3, max_length=24, pattern=r"^[A-Za-z0-9_]+$")
    password: str = Field(min_length=8, max_length=128)


class SignIn(BaseModel):
    username: str = Field(min_length=3, max_length=120)  # username or email
    password: str = Field(min_length=8, max_length=128)


class Register(Login):
    email: str = Field(max_length=120, pattern=EMAIL)


class Mail(BaseModel):
    email: str = Field(max_length=120, pattern=EMAIL)
    purpose: str = Field("verify", pattern="^(verify|reset)$")


class Code(BaseModel):
    email: str
    code: str = Field(pattern=r"^\d{6}$")
    password: str = Field("", max_length=128)


class Password(BaseModel):
    password: str = Field(max_length=128)


DEFAULT_AVATAR = (ROOT / "static" / "default.jpg").read_bytes()


def strong(password):
    rules = (r".{8,}", r"[a-z]", r"[A-Z]", r"\d", r"[^A-Za-z0-9]")
    if not all(re.search(r, password) for r in rules):
        raise HTTPException(400, "Password doesn't meet the rules")


def start_session(request, uid, hashed):
    request.session.update(uid=uid, pv=hashed[-12:])


async def current_user(request: Request) -> int:
    uid = request.session.get("uid")
    rows = await q("SELECT password_hash h FROM users WHERE id=%s", uid) if uid else []
    if not rows or rows[0]["h"][-12:] != request.session.get("pv"):
        raise HTTPException(401, "Please log in")
    return uid


def digest(code):
    return hashlib.sha256((os.environ["SESSION_SECRET"] + code).encode()).hexdigest()


async def send_code(uid, email, purpose):
    code = f"{secrets.randbelow(10**6):06}"
    # at most one email a minute per user and purpose
    if not await q("INSERT INTO codes (user_id,purpose,code_hash) VALUES (%s,%s,%s) "
                   "ON CONFLICT (user_id,purpose) DO UPDATE SET code_hash=EXCLUDED.code_hash, sent_at=now(), attempts=0 "
                   "WHERE codes.sent_at < now() - interval '60 seconds' RETURNING user_id", uid, purpose, digest(code)):
        return
    try:
        await send(email, "Your Our-Cutie code", f"Your code is {code}. It expires in 15 minutes.")
    except Exception as e:
        print(f"email failed: {e}", flush=True)
        await q("DELETE FROM codes WHERE user_id=%s AND purpose=%s", uid, purpose)
        raise HTTPException(502, "Couldn't send the email. Try again.")


async def use_code(email, code, purpose):
    rows = await q("UPDATE codes c SET attempts=attempts+1 FROM users u WHERE u.id=c.user_id "
                   "AND u.email=%s AND c.purpose=%s AND c.attempts<5 "
                   "AND c.sent_at > now() - interval '15 minutes' RETURNING c.user_id, c.code_hash", hide(email), purpose)
    if not rows or not hmac.compare_digest(rows[0]["code_hash"], digest(code)):
        raise HTTPException(400, "Wrong or expired code")
    await q("DELETE FROM codes WHERE user_id=%s AND purpose=%s", rows[0]["user_id"], purpose)
    return rows[0]["user_id"]


@router.post("/register")
async def register(body: Register, request: Request):
    strong(body.password)
    name, email = body.username.lower(), body.email.lower()
    mail = hide(email)
    # an unverified sign-up can be redone (e.g. after a typo in the email)
    for old in await q("SELECT id,password_hash,lower(email) email, created_at < now() - interval '15 minutes' stale "
                       "FROM users WHERE NOT verified AND email IS NOT NULL AND (username=%s OR lower(email)=%s)", name, mail):
        mine = old["email"] == mail or old["stale"]
        if not mine:
            try:
                mine = await asyncio.to_thread(ph.verify, old["password_hash"], body.password)
            except Exception:
                pass
        if mine:
            await q("DELETE FROM users WHERE id=%s", old["id"])
    hashed = await asyncio.to_thread(ph.hash, body.password)  # Argon2, salted
    rows = await q("INSERT INTO users (username,email,password_hash,avatar) VALUES (%s,%s,%s,%s) "
                   "ON CONFLICT DO NOTHING RETURNING id", name, mail, hashed, DEFAULT_AVATAR)
    if not rows:
        raise HTTPException(409, "That username or email is taken")
    try:
        await send_code(rows[0]["id"], email, "verify")
    except HTTPException:
        await q("DELETE FROM users WHERE id=%s", rows[0]["id"])
        raise
    return {"ok": True}


@router.post("/send-code")
async def resend(body: Mail):
    rows = await q("SELECT id FROM users WHERE email=%s", hide(body.email))
    if rows:
        await send_code(rows[0]["id"], body.email, body.purpose)
    return {"ok": True}


@router.post("/verify")
async def verify(body: Code, request: Request):
    uid = await use_code(body.email, body.code, "verify")
    rows = await q("UPDATE users SET verified=true WHERE id=%s RETURNING password_hash", uid)
    start_session(request, uid, rows[0]["password_hash"])
    return {"ok": True}


@router.post("/reset")
async def reset(body: Code, request: Request):
    if len(body.password) < 8:
        raise HTTPException(400, "Password needs 8 or more characters")
    strong(body.password)
    uid = await use_code(body.email, body.code, "reset")
    hashed = await asyncio.to_thread(ph.hash, body.password)
    await q("UPDATE users SET password_hash=%s, verified=true WHERE id=%s", hashed, uid)
    start_session(request, uid, hashed)
    return {"ok": True}


async def check(rows, password, name):
    recent = [t for t in fails.get(name, []) if time.time() - t < 600]
    if len(recent) >= 5:
        raise HTTPException(429, "Too many tries. Wait 10 minutes.")
    try:
        await asyncio.to_thread(ph.verify, rows[0]["password_hash"], password)
    except Exception:
        fails[name] = recent + [time.time()]
        raise HTTPException(401, "Wrong username or password")
    fails.pop(name, None)


@router.post("/login")
async def login(body: SignIn, request: Request):
    name = body.username.lower()
    rows = await q("SELECT id,password_hash,email,verified FROM users WHERE username=%s OR lower(email)=%s", name, hide(name))
    await check(rows, body.password, name)
    u = rows[0]
    if u["email"] and not u["verified"]:
        if "@" not in name:  # we can't read the stored email back
            return {"verify": ""}
        await send_code(u["id"], name, "verify")
        return {"verify": name}
    start_session(request, u["id"], u["password_hash"])
    return {"ok": True}


@router.post("/logout")
async def logout(request: Request):
    request.session.clear()
    return {"ok": True}


@router.post("/avatar")
async def set_avatar(request: Request):
    uid = await current_user(request)
    data = b""
    async for chunk in request.stream():
        data += chunk
        if len(data) > 200_000:
            raise HTTPException(413, "Picture is too large")
    if not data.startswith(b"\xff\xd8\xff"):
        raise HTTPException(400, "Upload a picture")
    await q("UPDATE users SET avatar=%s WHERE id=%s", data, uid)
    return {"ok": True}


@router.get("/avatar")
async def get_avatar(request: Request):
    uid = await current_user(request)
    data = (await q("SELECT avatar FROM users WHERE id=%s", uid))[0]["avatar"]
    return Response(bytes(data or DEFAULT_AVATAR), media_type="image/jpeg", headers={"Cache-Control": "no-store"})


@router.post("/delete-account")
async def delete_account(body: Password, request: Request):
    uid = await current_user(request)
    rows = await q("SELECT username,password_hash FROM users WHERE id=%s", uid)
    await check(rows, body.password, rows[0]["username"])
    await q("DELETE FROM users WHERE id=%s", uid)
    request.session.clear()
    return {"ok": True}
