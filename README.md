# Dolphin AI — AI Coding Platform

An original, open-source AI-powered coding website inspired by the Dolphin AI app. Features a welcome/community gate, AI chat with code generation, file upload & analysis, an in-browser code editor, copy/download of generated code, and persistent chat history.

## Features

- **Welcome gate** — Join your YouTube & WhatsApp channels, then continue to the website (configurable links)
- **AI coding chat** — Write, debug, explain, and improve code with Claude AI
- **File upload** — `.py`, `.js`, `.html`, `.css`, `.txt`, `.zip`, and more. AI reads and analyzes your files
- **ZIP project support** — Upload a whole project; AI extracts and analyzes the contents
- **In-browser code editor** — Write code directly in the website
- **Copy & Download** — One-click copy or download any AI-generated code block
- **Persistent history** — Chats saved to browser `localStorage` (no account required)
- **Responsive** — Mobile-friendly sidebar, works on phones and desktops
- **Secure** — API keys stay server-side; uploaded files are never executed

## Project Structure

```
dolphin-ai-website/
├── README.md
├── backend/
│   ├── server.js           # Express entry point
│   ├── .env.example        # Copy to .env and add your API key
│   ├── .gitignore
│   ├── package.json
│   ├── routes/
│   │   ├── chat.js         # POST /api/chat (streams AI responses)
│   │   └── upload.js       # POST /api/upload (file + ZIP handling)
│   ├── uploads/            # stored uploads (gitignored)
│   └── temp/               # temp extraction (gitignored)
└── frontend/
    ├── index.html
    ├── .gitignore
    ├── css/
    │   └── style.css
    ├── js/
    │   ├── config.js       # YOUR branding & links go here
    │   ├── storage.js      # localStorage persistence
    │   ├── welcome.js      # welcome/community gate
    │   └── app.js          # main chat + AI + file logic
    └── assets/
        └── logo.svg
```

## Quick Start (Development)

### 1. Clone / open the project
```bash
cd dolphin-ai-website
```

### 2. Configure the backend
```bash
cd backend
cp .env.example .env
# Edit .env and add your ANTHROPIC_API_KEY
npm install
npm start
```

Backend runs on `http://localhost:3000`.

### 3. Open the frontend
Open `frontend/index.html` in your browser, or serve it:
```bash
cd frontend
python3 -m http.server 8080
# then visit http://localhost:8080
```

Configure `frontend/js/config.js` with your app name, brand color, YouTube link, WhatsApp link, and backend URL.

### 4. Get an AI API key
- Sign up at https://console.anthropic.com/ and create an API key
- Add it to `backend/.env` as `ANTHROPIC_API_KEY`
- Free tier credits available for new accounts

## Free Hosting Options

| Part | Provider | Cost |
|------|----------|------|
| Frontend (static) | GitHub Pages, Netlify, Vercel | Free |
| Backend (API) | Render free tier, PythonAnywhere, self-hosted | Free / low-cost |
| AI API | Anthropic Console | Free credits, then pay-per-use |

**Recommended:** GitHub Pages (frontend) + Render (backend).

## Security

- `ANTHROPIC_API_KEY` is stored only in backend `.env`, never sent to the browser
- File uploads are validated by extension; dangerous types (`.exe`, `.php`, `.sh`, etc.) are rejected
- Uploaded files are read as text for AI context only — never executed on the server
- Filenames are sanitized; uploads stored outside the web root

## Customization

Edit `frontend/js/config.js`:
- `appName` — your website name
- `tagline` — your tagline
- `brandColor` — your primary color (CSS hex)
- `youtubeLink` / `whatsappLink` — your community links
- `apiBaseUrl` — your deployed backend URL

## License

MIT — build something great.
