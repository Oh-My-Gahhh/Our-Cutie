# Our-Cutie

## Run locally
    python -m venv .venv && source .venv/bin/activate
    pip install -r requirements.txt
    cp .env.example .env    # fill in DATABASE_URL, secrets and at least one API key
    uvicorn app.main:app --reload
Open http://localhost:8000. Tables and characters are created on startup.

## Characters and art
- Personality prompts: `characters.json` (the `prompt` field). Restart or redeploy after editing.
- Picture: `static/avatars/<slug>.png` (transparent background looks best).
- 3D model: `static/models/<slug>.vrm`. Slugs: citlali, yaemiko, tachyon.
Use only art and models whose terms allow it.

## Deploy on Render
1. Create a free database at neon.com and copy its connection string.
2. Push this folder to GitHub (never commit .env).
3. Render: New > Blueprint, pick the repo, fill in the values it asks for.
   Leave unused providers blank.

## Settings
- PROVIDER_ORDER: which AI is tried first. Default: gemini,openrouter,nvidia,deepseek.
- DAILY_LIMIT: messages per user per day.
- Add a character: add an entry to characters.json.
