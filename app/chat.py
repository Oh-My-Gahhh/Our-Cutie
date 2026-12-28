import json, os
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from .auth import current_user
from .db import SLUGS, q
from .llm import stream_reply

router = APIRouter(prefix="/api")
LIMIT = int(os.getenv("DAILY_LIMIT", "30"))
RULES = """You are role-playing {name}. {prompt}
Write your own lines; don't quote the show. No romantic or sexual roleplay.
Stay in character in tone, but answer correctly and completely.
Keep code, numbers and facts exact. If you don't know, say so; never invent.
Keep it suitable for all ages. If someone seems in real distress, drop the act and reply plainly and kindly."""


class New(BaseModel):
    character_id: int


class Ask(BaseModel):
    content: str = Field(min_length=1, max_length=2000)


async def owned(cid, uid):
    rows = await q("SELECT c.id, ch.name, ch.system_prompt FROM conversations c "
                   "JOIN characters ch ON ch.id=c.character_id WHERE c.id=%s AND c.user_id=%s", cid, uid)
    if not rows:
        raise HTTPException(404, "Chat not found")
    return rows[0]


@router.get("/me")
async def me(uid: int = Depends(current_user)):
    rows = await q("SELECT u.username, COALESCE(d.count,0) used FROM users u LEFT JOIN usage_daily d "
                   "ON d.user_id=u.id AND d.day=CURRENT_DATE WHERE u.id=%s", uid)
    if not rows:
        raise HTTPException(401, "Please log in")
    return {"username": rows[0]["username"], "left": max(LIMIT - rows[0]["used"], 0)}


@router.get("/characters")
async def characters(uid: int = Depends(current_user)):
    return await q("SELECT id,slug,name,tagline,greeting,theme_color FROM characters "
                   "WHERE slug=ANY(%s) ORDER BY id", SLUGS)


@router.get("/conversations")
async def conversations(uid: int = Depends(current_user)):
    return await q("SELECT id,title,character_id FROM conversations WHERE user_id=%s "
                   "AND character_id IN (SELECT id FROM characters WHERE slug=ANY(%s)) "
                   "ORDER BY updated_at DESC LIMIT 50", uid, SLUGS)


@router.post("/conversations")
async def create(body: New, uid: int = Depends(current_user)):
    rows = await q("INSERT INTO conversations (user_id,character_id) SELECT %s,id FROM characters "
                   "WHERE id=%s RETURNING id,title,character_id", uid, body.character_id)
    if not rows:
        raise HTTPException(404, "Character not found")
    return rows[0]


@router.delete("/conversations/{cid}")
async def delete(cid: int, uid: int = Depends(current_user)):
    await q("DELETE FROM conversations WHERE id=%s AND user_id=%s", cid, uid)
    return {"ok": True}


@router.get("/conversations/{cid}/messages")
async def history(cid: int, uid: int = Depends(current_user)):
    await owned(cid, uid)
    return await q("SELECT role,content FROM messages WHERE conversation_id=%s ORDER BY id", cid)


@router.post("/conversations/{cid}/messages")
async def ask(cid: int, body: Ask, uid: int = Depends(current_user)):
    chat = await owned(cid, uid)
    if not await q("INSERT INTO usage_daily VALUES (%s,CURRENT_DATE,1) ON CONFLICT (user_id,day) "
                   "DO UPDATE SET count=usage_daily.count+1 WHERE usage_daily.count<%s RETURNING count",
                   uid, LIMIT):
        raise HTTPException(429, "No messages left today. Come back tomorrow.")
    mid = (await q("INSERT INTO messages (conversation_id,role,content) VALUES (%s,'user',%s) RETURNING id",
                   cid, body.content))[0]["id"]
    await q("UPDATE conversations SET updated_at=now(), title=CASE WHEN title='New chat' "
            "THEN %s ELSE title END WHERE id=%s", body.content[:40], cid)
    past = await q("SELECT role,content FROM (SELECT id,role,content FROM messages WHERE "
                   "conversation_id=%s ORDER BY id DESC LIMIT 20) t ORDER BY id", cid)
    system = RULES.format(name=chat["name"], prompt=chat["system_prompt"])
    prompt = [{"role": "system", "content": system}, *past]

    async def events():
        reply = ""
        try:
            async for text in stream_reply(prompt):
                reply += text
                yield f"data: {json.dumps({'t': text})}\n\n"
        except Exception as e:
            print(f"chat error: {e}", flush=True)
            if not reply:  # nothing came back: undo the question and refund it
                await q("DELETE FROM messages WHERE id=%s", mid)
                await q("UPDATE usage_daily SET count=count-1 WHERE user_id=%s AND day=CURRENT_DATE", uid)
            yield f"data: {json.dumps({'error': 'The reply failed. Try again.'})}\n\n"
        finally:
            if reply:
                await q("INSERT INTO messages (conversation_id,role,content) VALUES (%s,'assistant',%s)",
                        cid, reply)

    return StreamingResponse(events(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})
