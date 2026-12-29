import os
from contextlib import asynccontextmanager
from dotenv import load_dotenv

load_dotenv()  # must run before the imports that read env vars

from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.sessions import SessionMiddleware
from . import account, auth, chat, db, discord


@asynccontextmanager
async def lifespan(app):
    await db.init()
    yield
    await db.pool.close()


app = FastAPI(lifespan=lifespan)
app.add_middleware(SessionMiddleware, secret_key=os.environ["SESSION_SECRET"],
                   https_only=bool(os.getenv("RENDER")), same_site="lax")
app.include_router(auth.router)
app.include_router(chat.router)
app.include_router(account.router)
app.include_router(discord.router)
app.mount("/static", StaticFiles(directory=db.ROOT / "static"), name="static")


@app.get("/")
async def index():
    return FileResponse(db.ROOT / "static" / "index.html")


@app.get("/sw.js")
async def service_worker():
    return FileResponse(db.ROOT / "static" / "sw.js", media_type="text/javascript")


@app.get("/healthz")
async def healthz():
    return {"ok": True}
