# Our-Cutie

Ask questions and get answers in the voice of an anime character, with 3D models, saved chats and accounts.
An unofficial fan project by **Miku (Ohh My Gahhh)**.

## Features
- **Characters:** Citlali, Yae Miko and Agnes Tachyon, each with her own personality and optional 3D model
- **Chat:** streaming replies, stop and retry, code blocks with copy, read aloud, auto read, voice input, search, rename, export
- **Accounts:** email verification, password reset, avatars, change username, email or password, sign out other devices, delete data
- **Comforts:** light and dark themes, text size, saved drafts, jump to latest, offline notice, phone layout
- **Shortcuts:** `Ctrl+K` new chat, `/` focus the message box, `Enter` send, `Shift+Enter` new line, `Esc` close the menu
- **AI fallback:** Gemini, then OpenRouter, NVIDIA and DeepSeek

## Install as an app
Press **Install app** (needs HTTPS or localhost). On iPhone or iPad: Safari > Share > Add to Home Screen. Chat needs a connection.

## Model reactions
Models blush, wink, wave, hide shyly, jump, send hearts, dance and spin at random. Tap one to trigger a reaction. Edit them in `static/emote.js`.

## Stack
FastAPI (Python), Postgres on Neon, TypeScript frontend, three.js with three-vrm, Brevo for email, Render for hosting.

## Run locally
Needs Python 3.12 or newer. Node is needed only to rebuild the TypeScript.

```bash
python -m venv .venv
source .venv/bin/activate        # fish: source .venv/bin/activate.fish
pip install -r requirements.txt
cp .env.example .env             # then fill it in
uvicorn app.main:app --reload
```
Open http://localhost:8000. Database tables are created on startup.

## Settings (.env)
| Name | Purpose |
|---|---|
| `DATABASE_URL` | Neon connection string |
| `SESSION_SECRET` | Long random text that signs login cookies |
| `HASH_KEY` | Long random text for hashing emails. Use the same value everywhere and never change it |
| `DAILY_LIMIT` | Messages per user per day (default 30) |
| `PROVIDER_ORDER` | Which AI is tried first |
| `*_API_KEY`, `*_MODEL` | A provider is used only when both are set |
| `BREVO_API_KEY`, `MAIL_FROM` | Email sending. Without a key, local codes print in the terminal |

Generate a secret with `openssl rand -hex 32`.

## Characters, pictures and models
- Personalities: `characters.json` (restart after editing)
- Pictures: `static/avatars/<slug>.png`
- 3D models: `static/models/<slug>.vrm`
- Slugs: `citlali`, `yaemiko`, `tachyon`. The home page lists these three in `static/home.js` and `static/index.html`, so update both if you change characters.

Only publish art and models whose terms allow it.

## Rebuild the frontend
```bash
npx -p typescript tsc -p web
```
Edit `web/*.ts`, not the generated `.js` files, and commit both. `home.js` and `stage.js` are plain JavaScript.

## Deploy on Render
1. Push to GitHub. Check that `.env` is not included.
2. In Render choose **New > Blueprint** and pick the repository.
3. Enter the values from the table above (`SESSION_SECRET` is generated).
4. Open the site and test sign-up, email and one chat.

The free plan sleeps when idle, so the first visit can take about a minute.

## Project layout
```
app/      main, db, auth, account, chat, llm, mail
web/      TypeScript sources
static/   pages, styles, compiled scripts, avatars, models
schema.sql, characters.json, render.yaml
```

## Security
Deleting an account keeps only the hashed email and that day's message count, so the daily limit cannot be reset by signing up again. Passwords use Argon2. Emails and codes are stored as keyed hashes. Usernames and chat messages are stored as plain text.
There is no invite code, so anyone can sign up. Set spending limits on paid AI keys.

## Troubleshooting
| Problem | Try |
|---|---|
| `failed to resolve host` | Your DNS can't find Neon; use 1.1.1.1 |
| No email | Check Brevo logs, the verified sender and authorised IPs |
| "The reply failed" | Check the terminal for the provider's error |
| Old design showing | Press `Ctrl+Shift+R` |
| 3D model missing | File name must match the slug and be a real VRM |

## Contact
- Reddit: [u/yokeswaran_n](https://www.reddit.com/user/yokeswaran_n)
- Discord user ID: [oh_my_gahhh_](https://discord.com/users/895560596064464956)

## License
MIT, for the code only. Characters, names, art and models belong to their owners.
