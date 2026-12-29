import hashlib
import hmac
import json
import os
from pathlib import Path
from psycopg.rows import dict_row
from psycopg_pool import AsyncConnectionPool

ROOT = Path(__file__).resolve().parent.parent
CHARACTERS = json.loads((ROOT / "characters.json").read_text(encoding="utf-8"))
SLUGS = [c["slug"] for c in CHARACTERS]
pool = AsyncConnectionPool(
    os.environ["DATABASE_URL"], min_size=1, max_size=5, open=False,
    check=AsyncConnectionPool.check_connection,
    kwargs={"autocommit": True, "row_factory": dict_row, "prepare_threshold": None})


async def q(sql, *args):
    async with pool.connection() as conn:
        cur = await conn.execute(sql, args or None)
        return await cur.fetchall() if cur.description else []


def hide(email):  # emails are stored only as keyed hashes
    return hmac.new(os.environ["HASH_KEY"].encode(), email.strip().lower().encode(), hashlib.sha256).hexdigest()


async def init():
    missing = [n for n in ("HASH_KEY", "SESSION_SECRET") if not os.getenv(n)]
    if missing:  # fail at startup instead of on the first sign-up
        raise RuntimeError(f"Missing in .env or Render Environment: {', '.join(missing)}")
    await pool.open()
    await q((ROOT / "schema.sql").read_text())
    for u in await q("SELECT id,email FROM users WHERE email LIKE '%@%'"):  # hash old plain emails
        await q("UPDATE users SET email=%s WHERE id=%s", hide(u["email"]), u["id"])
    for c in CHARACTERS:  # characters.json is the source of truth
        await q("INSERT INTO characters (slug,name,tagline,system_prompt,greeting,theme_color) "
                "VALUES (%s,%s,%s,%s,%s,%s) ON CONFLICT (slug) DO UPDATE SET name=EXCLUDED.name, "
                "tagline=EXCLUDED.tagline, system_prompt=EXCLUDED.system_prompt, "
                "greeting=EXCLUDED.greeting, theme_color=EXCLUDED.theme_color",
                c["slug"], c["name"], c["tagline"], c["prompt"], c["greeting"], c["theme_color"])
