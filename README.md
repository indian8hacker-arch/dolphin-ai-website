# Dolphin AI — AI Coding Platform

An original, open-source AI-powered coding website inspired by the Dolphin AI app. Features a welcome/community gate, AI chat with code generation, file upload & analysis, an in-browser code editor, copy/download of generated code, project workspace, and persistent chat history.

## Features

- **Welcome gate** — Join your YouTube & WhatsApp channels, then continue to the website (your links pre-configured)
- **AI coding chat** — Write, debug, explain, and improve code with multi-provider AI
- **Multi-provider AI with automatic fallback** — Groq, Google Gemini, and OpenRouter. If one provider hits a rate limit or error, the system automatically switches to another available provider. No paid API key required.
- **File upload** — `.py`, `.js`, `.html`, `.css`, `.txt`, `.zip`, and more. AI reads and analyzes your files
- **ZIP project support** — Upload a whole project; AI extracts and analyzes the contents
- **Project workspace** — File explorer, create/open/delete projects, per-project file management
- **In-browser code editor** — Monaco Editor with syntax highlighting; edit, save, and send code to AI
- **Copy & Download** — One-click copy or download any AI-generated code block; download full project ZIPs
- **Persistent history** — Chats saved to browser `localStorage` (no account required)
- **Responsive** — Mobile-friendly sidebar, works on phones and desktops
- **Secure** — API keys stay server-side in backend `.env`; never exposed to frontend or localStorage; uploaded files are never executed

## Project Structure

```
dolphin-ai-website/
├── README.md
├── backend/
│   ├── server.js           # Express entry point
│   ├── .env.example        # Copy to .env and add your free API keys
│   ├── .gitignore
│   ├── package.json
│   ├── providers.js        # Multi-provider AI manager with fallback
│   ├── routes/
│   │   ├── chat.js         # POST /api/chat (streams AI responses with fallback)
│   │   ├── upload.js       # POST /api/upload (file + ZIP handling)
│   │   ├── project.js      # Project workspace CRUD + ZIP download
│   │   └── settings.js     # GET /api/settings/providers (status only, no keys)
│   ├── uploads/            # stored uploads (gitignored)
│   └── temp/               # temp extraction (gitignored)
└── frontend/
    ├── index.html
    ├── .gitignore
    ├── css/
    │   └── style.css
    ├── js/
    │   ├── config.js       # Your branding & community links
    │   ├── storage.js      # localStorage persistence (chats only, no keys)
    │   ├── welcome.js      # welcome/community gate
    │   └── app.js          # main chat + AI + file + project logic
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
# Edit .env and add at least one free API key:
#   GROQ_API_KEY          (from https://console.groq.com/)
#   GEMINI_API_KEY        (from https://aistudio.google.com/)
#   OPENROUTER_API_KEY    (from https://openrouter.ai/)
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

### 4. Get free AI API keys (no payment required)
- **Groq**: https://console.groq.com/ — fast, free tier
- **Google Gemini**: https://aistudio.google.com/ — free tier
- **OpenRouter**: https://openrouter.ai/ — free models available

Add at least one key to `backend/.env`. If you add multiple, the system automatically falls back between them.

## Free Hosting Options

| Part | Provider | Cost |
|------|----------|------|
| Frontend (static) | GitHub Pages, Netlify, Vercel | Free |
| Backend (API) | Render free tier, PythonAnywhere, self-hosted | Free / low-cost |
| AI API | Groq / Gemini / OpenRouter | Free tiers available |

**Recommended:** GitHub Pages (frontend) + Render (backend).

## Security

- API keys are stored only in backend `.env`, never sent to the browser or stored in localStorage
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
