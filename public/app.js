const micBtn = document.getElementById("micBtn");
const micLabel = document.getElementById("micLabel");
const dialerRing = document.getElementById("dialerRing");
const waveMeter = document.getElementById("waveMeter");
const callStatus = document.getElementById("callStatus");
const transcriptList = document.getElementById("transcriptList");
const cardContainer = document.getElementById("cardContainer");
const reminderBanner = document.getElementById("reminderBanner");
const engineBadge = document.getElementById("engineBadge");
const engineDetail = document.getElementById("engineDetail");
const engineSourceTag = document.getElementById("engineSourceTag");
const resetBtn = document.getElementById("resetBtn");
const textForm = document.getElementById("textForm");
const textInput = document.getElementById("textInput");
const settingsToggle = document.getElementById("settingsToggle");
const settingsDrawer = document.getElementById("settingsDrawer");
const runtimeKeyInput = document.getElementById("runtimeKeyInput");
const saveKeyBtn = document.getElementById("saveKeyBtn");

const wTemp = document.getElementById("wTemp");
const wHum = document.getElementById("wHum");
const wWind = document.getElementById("wWind");
const wRain = document.getElementById("wRain");
const sprayPill = document.getElementById("sprayPill");

const LANG_MAP = { mr: "mr-IN", hi: "hi-IN", en: "en-IN" };
const LANG_NAMES = { mr: "मराठी", hi: "हिन्दी", en: "English" };

let preferredLang = "auto";
let convState = { step: "await_intent" };
let userLat = 20.7;
let userLon = 77.0;
let recognition = null;
let isListening = false;
let silenceCount = 0;
let silenceTimer = null;
let hasStarted = false;
let runtimeGeminiKey = sessionStorage.getItem("km_runtime_gemini_key") || "";

// ---------------------------------------------------------------------------
// Init
// ---------------------------------------------------------------------------
async function init() {
  if (runtimeGeminiKey) {
    runtimeKeyInput.value = runtimeGeminiKey;
  }
  await refreshHealth();

  if (navigator.geolocation) {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        userLat = pos.coords.latitude;
        userLon = pos.coords.longitude;
        loadWeather();
      },
      () => loadWeather(),
      { timeout: 3000 }
    );
  } else {
    loadWeather();
  }

  renderSavedReminders();
  if ("speechSynthesis" in window) {
    window.speechSynthesis.getVoices();
  }
}

async function refreshHealth() {
  try {
    const h = await (await fetch("/api/health")).json();
    if (h.keyConfigured || runtimeGeminiKey) {
      engineBadge.textContent = runtimeGeminiKey ? "Gemini Key (Session)" : "Live LLM Active";
      engineBadge.classList.add("live");
      engineDetail.textContent = "Live Gemini LLM connected alongside the 16-crop Agronomy & Mandi engine.";
    } else {
      engineBadge.textContent = "16-Crop Built-in Engine";
      engineBadge.classList.remove("live");
      engineDetail.textContent =
        "No API key required. Running built-in 16-crop Mandi, Agronomy & Open-Meteo engine. Paste an optional Gemini key for open-ended queries.";
    }
  } catch {
    engineBadge.textContent = "Offline Mode";
  }
}

async function loadWeather() {
  try {
    const w = await (await fetch(`/api/weather?lat=${userLat}&lon=${userLon}`)).json();
    wTemp.textContent = `${w.tempC}°C`;
    wHum.textContent = `${w.humidity}%`;
    wWind.textContent = `${w.windKmh}`;
    wRain.textContent = `${w.rainProb}%`;
    sprayPill.textContent = w.rainProb >= 55 ? "Avoid Spraying (Rain)" : "Good Spray Window";
  } catch {
    sprayPill.textContent = "Regional Estimate";
  }
}

function renderSavedReminders() {
  const list = JSON.parse(localStorage.getItem("km_reminders") || "[]");
  if (!list.length) {
    reminderBanner.classList.add("hidden");
    return;
  }
  const latest = list[list.length - 1];
  reminderBanner.textContent = `7-Day Callback Reminder: Check ${latest.crop} on ${latest.date}`;
  reminderBanner.classList.remove("hidden");
}

// ---------------------------------------------------------------------------
// Controls
// ---------------------------------------------------------------------------
settingsToggle.addEventListener("click", () => {
  settingsDrawer.classList.toggle("hidden");
});

saveKeyBtn.addEventListener("click", () => {
  runtimeGeminiKey = runtimeKeyInput.value.trim();
  if (runtimeGeminiKey) {
    sessionStorage.setItem("km_runtime_gemini_key", runtimeGeminiKey);
  } else {
    sessionStorage.removeItem("km_runtime_gemini_key");
  }
  refreshHealth();
  settingsDrawer.classList.add("hidden");
});

document.querySelectorAll(".lang-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".lang-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    preferredLang = btn.dataset.lang;
  });
});

// ---------------------------------------------------------------------------
// Transcript & Structured Field Record
// ---------------------------------------------------------------------------
function clearEmptyNote() {
  const empty = transcriptList.querySelector(".empty-note");
  if (empty) empty.remove();
}

function addMessage(who, text, langCode) {
  clearEmptyNote();
  const div = document.createElement("div");
  div.className = `msg ${who}`;
  const meta = document.createElement("span");
  meta.className = "msg-meta";
  meta.textContent =
    who === "farmer"
      ? `Farmer · ${LANG_NAMES[langCode] || "Auto"}`
      : `Krushi Mittra · ${LANG_NAMES[langCode] || "मराठी"}`;
  div.appendChild(meta);
  div.appendChild(document.createTextNode(text));
  transcriptList.appendChild(div);
  transcriptList.scrollTop = transcriptList.scrollHeight;
}

function renderCard(card, engineUsed) {
  if (engineUsed) engineSourceTag.textContent = engineUsed;
  if (!card) return;

  if (card.type === "market") {
    const buyersHtml = (card.buyers || [])
      .map(
        (b, i) => `
        <div class="buyer-card">
          <div><strong>${i + 1}. ${b.name}</strong><span class="gst-tag">GST Verified · ${b.gst}</span></div>
          <span class="buyer-price">₹${b.offer}</span>
        </div>`
      )
      .join("");
    cardContainer.innerHTML = `
      <div class="record-title">${card.title}</div>
      <div class="record-block"><strong>Mandi Benchmark:</strong> ${card.mandi}</div>
      ${buyersHtml}
    `;
    return;
  }

  if (card.type === "deal") {
    cardContainer.innerHTML = `
      <div class="record-title">${card.title}</div>
      <div class="record-row"><span class="k">Buyer</span><span class="v">${card.buyer}</span></div>
      <div class="record-row"><span class="k">GSTIN</span><span class="v">${card.gst}</span></div>
      <div class="record-row"><span class="k">Lot &amp; Rate</span><span class="v">${card.qty} @ ${card.rate}</span></div>
      <div class="record-row"><span class="k">Total Value</span><span class="v">${card.total}</span></div>
      <div class="record-block"><strong>${card.payout}</strong></div>
    `;
    return;
  }

  if (card.type === "info") {
    const rowsHtml = (card.rows || [])
      .map(([k, v]) => `<div class="record-row"><span class="k">${k}</span><span class="v">${v}</span></div>`)
      .join("");
    cardContainer.innerHTML = `
      <div class="record-title">${card.title}</div>
      ${rowsHtml}
    `;
    return;
  }

  if (card.type === "fallback") {
    cardContainer.innerHTML = `
      <div class="record-title">${card.title}</div>
      <div class="record-row"><span class="k">Helpline</span><span class="v">${card.helpline}</span></div>
      <div class="record-block">${card.note}</div>
    `;
    return;
  }

  // Diagnosis card
  cardContainer.innerHTML = `
    <div class="record-title">${card.crop} · ${card.problem}</div>
    <div class="record-block"><strong>Recommended Spray:</strong> ${card.spray}</div>
    <div class="record-row"><span class="k">Dose (15L Pump)</span><span class="v">${card.dose}</span></div>
    <div class="record-block"><strong>Timing &amp; Weather:</strong> ${card.when}</div>
    <div class="record-block"><strong>Safety:</strong> ${card.safety}</div>
    <div class="record-block"><strong>Organic / Cheaper:</strong> ${card.organic}</div>
  `;
}

// ---------------------------------------------------------------------------
// Text-to-Speech (Matches Detected Language in Native Script)
// ---------------------------------------------------------------------------
function speak(text, langCode, onDone) {
  if (!("speechSynthesis" in window)) {
    if (onDone) onDone();
    return;
  }
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  const bcp47 = LANG_MAP[langCode] || "mr-IN";
  utter.lang = bcp47;
  utter.rate = 0.97;

  const voices = window.speechSynthesis.getVoices();
  const match =
    voices.find((v) => v.lang.toLowerCase() === bcp47.toLowerCase()) ||
    voices.find((v) => v.lang.toLowerCase().startsWith(langCode || "mr")) ||
    voices.find((v) => v.lang.toLowerCase().includes("hi-in")) ||
    voices.find((v) => v.lang.toLowerCase().includes("in"));
  if (match) utter.voice = match;

  dialerRing.classList.remove("listening");
  dialerRing.classList.add("speaking");
  waveMeter.classList.add("active", "speaking");
  micLabel.textContent = "SPEAKING";
  callStatus.textContent = `Speaking in ${LANG_NAMES[langCode] || "मराठी"}...`;

  utter.onend = () => {
    dialerRing.classList.remove("speaking");
    waveMeter.classList.remove("active", "speaking");
    micLabel.textContent = "TAP TO SPEAK";
    callStatus.textContent = "Tap to reply or ask another question";
    if (onDone) onDone();
  };
  utter.onerror = () => {
    dialerRing.classList.remove("speaking");
    waveMeter.classList.remove("active", "speaking");
    micLabel.textContent = "TAP TO SPEAK";
    if (onDone) onDone();
  };
  window.speechSynthesis.speak(utter);
}

// ---------------------------------------------------------------------------
// Backend Turn
// ---------------------------------------------------------------------------
async function handleUserUtterance(transcript, confidence = 0.95) {
  const clean = transcript.trim();
  if (!clean) return;

  hasStarted = true;
  addMessage("farmer", clean, preferredLang === "auto" ? "mr" : preferredLang);
  callStatus.textContent = "Processing...";

  try {
    const res = await fetch("/api/voice-turn", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        transcript: clean,
        confidence,
        preferredLang,
        state: convState,
        lat: userLat,
        lon: userLon,
        runtimeGeminiKey,
      }),
    });
    const data = await res.json();
    convState = data.state || convState;

    if (data.stopAudio && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }

    if (data.saveReminder) {
      const targetDate = new Date(Date.now() + 7 * 86400000).toLocaleDateString("en-IN");
      const list = JSON.parse(localStorage.getItem("km_reminders") || "[]");
      list.push({ crop: data.saveReminder.crop || "Crop", date: targetDate });
      localStorage.setItem("km_reminders", JSON.stringify(list));
      renderSavedReminders();
    }

    renderCard(data.card, data.engineUsed);
    addMessage("agent", data.reply, data.lang);
    speak(data.reply, data.lang);
  } catch {
    callStatus.textContent = "Network error — please try again.";
  }
}

// ---------------------------------------------------------------------------
// Web Speech Recognition
// ---------------------------------------------------------------------------
function startListening() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    callStatus.textContent = "Mic unsupported in this browser — use Sample Utterances or text box.";
    return;
  }

  if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }

  recognition = new SR();
  recognition.lang = preferredLang === "auto" ? "mr-IN" : LANG_MAP[preferredLang];
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;

  isListening = true;
  dialerRing.classList.remove("speaking");
  dialerRing.classList.add("listening");
  waveMeter.classList.remove("speaking");
  waveMeter.classList.add("active");
  micLabel.textContent = "LISTENING";
  callStatus.textContent = "Listening... speak clearly";

  clearTimeout(silenceTimer);
  silenceTimer = setTimeout(() => {
    if (!isListening) return;
    stopListening();
    silenceCount += 1;
    const msg =
      silenceCount >= 2
        ? "कॉल संपला आहे. गरज असल्यास पुन्हा कॉल करा."
        : "तुम्ही बोलू शकता, मी ऐकत आहे.";
    addMessage("agent", msg, "mr");
    speak(msg, "mr");
  }, 6000);

  recognition.onresult = (event) => {
    clearTimeout(silenceTimer);
    silenceCount = 0;
    const result = event.results[0][0];
    stopListening();
    handleUserUtterance(result.transcript, result.confidence || 0.9);
  };

  recognition.onerror = () => {
    clearTimeout(silenceTimer);
    stopListening();
    callStatus.textContent = "Could not hear clearly — tap again or use sample utterances.";
  };

  recognition.onend = () => {
    clearTimeout(silenceTimer);
    if (isListening) stopListening();
  };

  recognition.start();
}

function stopListening() {
  isListening = false;
  dialerRing.classList.remove("listening");
  waveMeter.classList.remove("active");
  micLabel.textContent = "TAP TO SPEAK";
  try {
    if (recognition) recognition.stop();
  } catch {
    // ignore
  }
}

micBtn.addEventListener("click", () => {
  if (!hasStarted) {
    hasStarted = true;
    const greetLang = preferredLang === "auto" ? "mr" : preferredLang;
    const greets = {
      mr: "नमस्कार, मी कृषी मित्र आहे. पिकाच्या आजाराबद्दल, बाजारभावाबद्दल किंवा पीक विक्रीबद्दल काहीही विचारा.",
      hi: "नमस्ते, मैं कृषि मित्र हूँ। फसल की बीमारी, मंडी भाव या बिक्री के बारे में कुछ भी पूछें।",
      en: "Hello, I am Krushi Mittra. Ask about crop diseases, today's mandi prices, weather, or selling your harvest.",
    };
    const g = greets[greetLang];
    addMessage("agent", g, greetLang);
    speak(g, greetLang, () => startListening());
    return;
  }

  if (isListening) stopListening();
  else startListening();
});

// Sample Utterance & Quick Reply Buttons
document.querySelectorAll(".sample-btn, .mini-pill").forEach((btn) => {
  btn.addEventListener("click", () => {
    handleUserUtterance(btn.dataset.say, 0.96);
  });
});

// Dictation / Wispr Flow / Keyboard Input
textForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const val = textInput.value.trim();
  if (!val) return;
  textInput.value = "";
  handleUserUtterance(val, 0.98);
});

// Reset
resetBtn.addEventListener("click", () => {
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  stopListening();
  convState = { step: "await_intent" };
  hasStarted = false;
  transcriptList.innerHTML =
    '<div class="empty-note">Session cleared. Tap <strong>START CALL</strong> or choose a sample utterance.</div>';
  cardContainer.innerHTML =
    '<p class="placeholder-copy">Ask about any of <strong>16 Indian crop prices</strong>, crop pests, live weather, or direct selling.</p>';
  engineSourceTag.textContent = "Ready";
  micLabel.textContent = "START CALL";
  callStatus.textContent = "Tap to speak in Marathi, Hindi, or English — auto-detected";
});

init();
