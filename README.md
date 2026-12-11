# Whisper — whisperselling.xyz

Private Couple Rooms, Random Matchmaking, One-Time View Images, Voice Notes & WebRTC Voice/Video Calls.
Creator: [@Be5ng](https://t.me/Be5ng)

## Features
- **Couple Room**: Private 2-person room with 6-character code & 1-click shareable invite link (`https://whisperselling.xyz/?room=XXXXXX`).
- **Random Match**: Instant stranger matchmaking with a **Next / Skip** button.
- **One-Time View Photos (1x)**: Tap the `1` photo icon to send disappearing images that lock & wipe from memory immediately after being viewed.
- **Voice Notes**: Built-in audio recorder and playback inside chat.
- **HD Voice & Video Calls**: Peer-to-peer WebRTC audio and video calling with mute, camera toggle, and incoming call ringtone.
- **Zero Storage**: No database or disk storage — everything stays ephemeral in memory.

---

## Option A: Deploy Backend on Heroku + Frontend on Vercel (Recommended for `whisperselling.xyz`)

> **Why?** Vercel is great for blazing-fast static frontends (`whisperselling.xyz`), while Heroku keeps persistent WebSocket / Socket.IO connections alive for real-time chat & WebRTC signaling.

### Step 1: Deploy Backend on Heroku
1. Push this folder to a GitHub repository.
2. Go to **Heroku Dashboard** -> Create New App (e.g., `whisper-chat-api`).
3. Connect your GitHub repo and deploy the `main` branch (or use Heroku CLI: `git push heroku main`).
4. In Heroku **Settings -> Domains**, add custom domain: `api.whisperselling.xyz` (or just copy your `https://your-app.herokuapp.com` URL).
5. Add the Heroku DNS Target as a `CNAME` record for `api` in your domain DNS panel.

### Step 2: Set Backend URL for Vercel
Open `public/config.js` and verify `HEROKU_BACKEND_URL`:
```js
HEROKU_BACKEND_URL: "https://api.whisperselling.xyz" // or "https://your-app.herokuapp.com"
```

### Step 3: Deploy Frontend on Vercel
1. Go to **Vercel Dashboard** -> **Add New Project** -> Import the same GitHub repo.
2. `vercel.json` is already configured (`outputDirectory: "public"`). Just click **Deploy**.
3. Go to **Project Settings -> Domains** -> Add `whisperselling.xyz` and `www.whisperselling.xyz`.

---

## Option B: Deploy Everything Directly on Heroku
Heroku automatically serves the frontend (`public/`) AND the Socket.IO backend together!
Just push this repo to Heroku and open your Heroku URL (or attach `whisperselling.xyz` directly to Heroku).

## Run Locally
```bash
npm install
npm start
# Open http://localhost:3000
```
