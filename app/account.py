import asyncio
from fastapi import APIRouter, Depends, HTTPException, Request
from psycopg.errors import UniqueViolation
from pydantic import BaseModel, Field
from .auth import EMAIL, check, current_user, digest, ph, send_code, start_session, strong
from .db import hide, q

router = APIRouter(prefix="/api/account")


class Confirm(BaseModel):
    password: str = Field(max_length=128)


class Username(Confirm):
    username: str = Field(min_length=3, max_length=24, pattern=r"^[A-Za-z0-9_]+$")


class NewPassword(Confirm):
    new: str = Field(max_length=128)


class Email(Confirm):
    email: str = Field(max_length=120, pattern=EMAIL)


class EmailCode(BaseModel):
    email: str = Field(max_length=120, pattern=EMAIL)
    code: str = Field(pattern=r"^\d{6}$")


async def confirmed(uid, password):
    rows = await q("SELECT username,password_hash FROM users WHERE id=%s", uid)
    await check(rows, password, rows[0]["username"])


async def rehash(request, uid, password):  # a new hash signs out every other session
    hashed = await asyncio.to_thread(ph.hash, password)
    await q("UPDATE users SET password_hash=%s WHERE id=%s", hashed, uid)
    start_session(request, uid, hashed)


@router.get("")
async def info(uid: int = Depends(current_user)):
    return (await q("SELECT username, to_char(created_at,'DD Mon YYYY') joined, "
                    "(SELECT count(*) FROM conversations WHERE user_id=users.id) chats FROM users WHERE id=%s", uid))[0]


@router.post("/username")
async def username(body: Username, uid: int = Depends(current_user)):
    await confirmed(uid, body.password)
    try:
        await q("UPDATE users SET username=%s WHERE id=%s", body.username.lower(), uid)
    except UniqueViolation:
        raise HTTPException(409, "That username is taken")
    return {"ok": True}


@router.post("/password")
async def password(body: NewPassword, request: Request, uid: int = Depends(current_user)):
    await confirmed(uid, body.password)
    strong(body.new)
    await rehash(request, uid, body.new)
    return {"ok": True}


@router.post("/logout-all")
async def logout_all(body: Confirm, request: Request, uid: int = Depends(current_user)):
    await confirmed(uid, body.password)
    await rehash(request, uid, body.password)
    return {"ok": True}


@router.post("/clear-chats")
async def clear_chats(body: Confirm, uid: int = Depends(current_user)):
    await confirmed(uid, body.password)
    await q("DELETE FROM conversations WHERE user_id=%s", uid)
    return {"ok": True}


@router.post("/email")
async def email(body: Email, uid: int = Depends(current_user)):
    await confirmed(uid, body.password)
    if await q("SELECT 1 FROM users WHERE email=%s", hide(body.email)):
        raise HTTPException(409, "That email is already used")
    if await q("SELECT 1 FROM codes WHERE user_id=%s AND purpose LIKE 'change:%%' "
               "AND sent_at > now() - interval '60 seconds'", uid):
        raise HTTPException(429, "Wait a minute before asking again")
    await send_code(uid, body.email, "change:" + hide(body.email))  # code only works for this address
    return {"ok": True}


@router.post("/email/confirm")
async def confirm_email(body: EmailCode, uid: int = Depends(current_user)):
    purpose = "change:" + hide(body.email)
    rows = await q("UPDATE codes SET attempts=attempts+1 WHERE user_id=%s AND purpose=%s AND attempts<5 "
                   "AND sent_at > now() - interval '15 minutes' RETURNING code_hash", uid, purpose)
    if not rows or rows[0]["code_hash"] != digest(body.code):
        raise HTTPException(400, "Wrong or expired code")
    try:
        await q("UPDATE users SET email=%s, verified=true WHERE id=%s", hide(body.email), uid)
    except UniqueViolation:
        raise HTTPException(409, "That email is already used")
    await q("DELETE FROM codes WHERE user_id=%s", uid)
    return {"ok": True}


@router.get("/export")
async def export(uid: int = Depends(current_user)):
    return await q("SELECT c.title, m.role, m.content FROM messages m JOIN conversations c "
                   "ON c.id=m.conversation_id WHERE c.user_id=%s ORDER BY c.id, m.id", uid)
