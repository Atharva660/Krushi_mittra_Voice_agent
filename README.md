# Krushi Mittra Voice · कृषी मित्र

> **A voice-first, multilingual agronomy & direct mandi assistant for Indian smallholders.**  
> Built for the **Wispr Flow × Scaler Hackathon (Round 2)**.

Smallholder farmers in Maharashtra and across India face two costly problems every season: **late or biased pest advice** from pesticide shops, and **opaque mandi prices** where middlemen take 8–15% commission. Most agri-apps are English-first and menu-heavy.

**Krushi Mittra Voice** replaces menus and typing with a single spoken phone-call interface. Speak naturally in **Marathi (मराठी)**, **Hindi (हिन्दी)**, **English**, or mixed speech—the assistant automatically detects your language, pulls live local weather (**Open-Meteo**), and speaks back in your own language with structured Field Records.

---

## Quick Start (One Command · Zero API Keys Needed)

```bash
git clone https://github.com/Atharva660/Krushi_mittra_Voice_agent.git
cd Krushi_mittra_Voice_agent
docker compose up --build
```

Open **http://localhost:3000** in Chrome or Edge.

- **No `.env` file or secret keys required.** The app starts immediately using the built-in **16-Crop Multilingual Agronomy & Mandi Engine** plus live **Open-Meteo** weather.
- **Optional Live LLM:** To test open-ended questions with live Gemini 2.5 Flash or Groq, copy `.env.example` to `.env` and add `GEMINI_API_KEY` (or click **Engine** in the top-right corner of the UI to enter a session-only key).

### Run Locally Without Docker
```bash
npm install
npm start
# Open http://localhost:3000
```

---

## What You Can Try Right Away

| Flow | Sample Utterance (Speak or 1-Tap in UI) | What the Agent Does |
|---|---|---|
| **Mandi Rates (16 Crops)** | `भाताचा आजचा भाव काय आहे?` *(Rice price in Marathi)* | Detects Marathi → replies in Devanagari with APMC price range, MSP, and top GST-verified buyer offers |
| **Crop Pest Triage** | `माझ्या कापसाच्या पानांवर पांढरे किडे आहेत` *(Cotton whitefly)* | Asks 3 short follow-ups → confirms aloud → checks live weather → gives spray, exact dose per 15L pump, timing, safety & organic option + 7-day reminder |
| **Direct B2B Selling** | `20 क्विंटल कापूस विकायचा आहे` *(Sell 20 qtl cotton)* | Reads Akola APMC benchmark + 3 GST-verified offers → confirms deal by voice (`हो, पहिला`) with 98% farmer payout receipt |
| **Live Weather & Spraying** | `आज पाऊस पडेल का?` *(Will it rain today?)* | Calls live **Open-Meteo** API and advises whether today's wind/rain allows safe spraying |
| **Hindi / English Auto-Switch** | `मेरे टमाटर के पत्ते पर भूरे धब्बे हैं` | Auto-switches UI responses and voice TTS to Hindi (`hi-IN`) |
| **Voice Commands & Safety** | `स्वस्त उपाय सांग` / `परत सांग` / `थांब` | Gives organic alternative, repeats last reply, stops speech, or routes uncertain cases to **Kisan Call Centre (`1800-180-1551`)** |

---

## Architecture Overview

```text
Browser (Chrome / Edge Mobile Web)
  ├── Web Speech API (mr-IN / hi-IN / en-IN STT + Devanagari TTS)
  ├── Warm Editorial 2-Column UI (Voice Console + Live Field Desk)
  └── localStorage (7-Day Callback Reminders)
          │
          ▼  HTTP / JSON (Port 3000)
Node.js + Express Server (Dockerized, Zero-Key Startup)
  ├── Language Auto-Detector (Marathi / Hindi / English + Mixed Speech)
  ├── 16-Crop Indian Mandi & GST Buyer Engine
  ├── Crop Pest Triage State Machine + Safety Guardrails
  ├── Live Weather Adapter (Open-Meteo API — Free, Zero Keys)
  └── Optional Live LLM Adapter (Gemini 2.5 Flash / Groq Llama 3.3)
```

---

## Environment Variables (`.env.example`)

| Variable | Required? | Purpose |
|---|---|---|
| `PORT` | No (default `3000`) | HTTP server port exposed in `docker-compose.yml` |
| `GEMINI_API_KEY` | **Optional** | Enables live Gemini 2.5 Flash for open-ended queries |
| `GROQ_API_KEY` | **Optional** | Optional fallback LLM via Groq Llama 3.3 |

---

## Project Structure

```text
├── server.js            # Express backend, multilingual NLU, 16-crop mandi & pest engine, weather & optional LLM
├── public/
│   ├── index.html       # Voice Console + Live Field Desk layout
│   ├── styles.css       # Editorial Warm Paper, Charcoal & Terracotta design system
│   └── app.js           # Web Speech STT/TTS, silence timer, reminders & optional session-key settings
├── Dockerfile           # Lightweight Node 20 Alpine image
├── docker-compose.yml   # One-command startup on port 3000:3000
├── .env.example         # Placeholder env template (app runs without .env)
└── package.json
```

---

## Team
**Atharva Panchal, Aayush Ajit Rane & Vedant Atulkumar Patil** — Built for Bharat's 100M+ smallholder farmers.
