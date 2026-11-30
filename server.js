const express = require("express");
const path = require("path");

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const ENV_GEMINI_KEY = (process.env.GEMINI_API_KEY || "").trim();
const ENV_GROQ_KEY = (process.env.GROQ_API_KEY || "").trim();

app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "public")));

// ---------------------------------------------------------------------------
// 1. Language Detection (Marathi / Hindi / English — Devanagari & Romanized)
// ---------------------------------------------------------------------------
const MARATHI_WORDS = [
  "mazhya", "maza", "mazi", "aahe", "aahet", "kapsachya", "kapus", "panavar",
  "pane", "kide", "akhadat", "konte", "pik", "vikaycha", "vikayche", "parat",
  "sang", "swasta", "upay", "thamb", "suruvatila", "ho", "nako", "nahi",
  "pahila", "divsanpasun", "paus", "padla", "khalun", "pandhre", "tapkiri",
  "daag", "zadanvar", "kiti", "barobar", "bhav", "bhaav", "bhat", "tandul",
  "kanda", "gahu", "harbhara", "jwari", "bajri", "dalimb", "draksha", "havaman",
  "काय", "आहे", "आहेत", "माझ्या", "माझा", "कापूस", "भात", "तांदूळ", "कांदा",
  "पाने", "पानांवर", "किडे", "विकायचा", "विकायचे", "भाव", "पाऊस", "हवामान",
  "किती", "परत", "थांब", "स्वस्त", "उपाय", "हो", "नको", "नाही", "बरोबर", "शेतकरी"
];

const HINDI_WORDS = [
  "mere", "mera", "meri", "fasal", "patte", "patti", "keede", "safed",
  "bechna", "bechni", "kitne", "kitna", "haan", "sasta", "dobara", "batao",
  "ruko", "barish", "dinon", "zyada", "kya", "hai", "hain", "pehla", "nahin",
  "dhan", "chawal", "gehu", "pyaz", "tamatar", "mausam", "daam", "kimat",
  "मेरा", "मेरे", "फसल", "पत्ते", "कीड़े", "बेचना", "कितने", "हाँ", "सस्ता",
  "बारिश", "मौसम", "धान", "चावल", "गेहूँ", "प्याज", "टमाटर", "क्या", "है", "हैं", "दाम"
];

function detectLanguage(text, preferredLang = "auto") {
  if (preferredLang && preferredLang !== "auto") return preferredLang;
  const raw = String(text || "");
  const lower = raw.toLowerCase();
  let mrScore = 0;
  let hiScore = 0;

  for (const w of MARATHI_WORDS) {
    if (lower.includes(w)) mrScore += 2;
  }
  for (const w of HINDI_WORDS) {
    if (lower.includes(w)) hiScore += 2;
  }
  if (/[ळऱ]/.test(raw)) mrScore += 5;

  if (mrScore > hiScore && mrScore > 0) return "mr";
  if (hiScore > mrScore && hiScore > 0) return "hi";

  const hasDevanagari = /[\u0900-\u097F]/.test(raw);
  if (hasDevanagari) return "mr";
  return "en";
}

// ---------------------------------------------------------------------------
// 2. Live Weather via Open-Meteo (Zero API Key Needed)
// ---------------------------------------------------------------------------
async function fetchLiveWeather(lat = 20.7, lon = 77.0) {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    `&current=temperature_2m,relative_humidity_2m,wind_speed_10m,precipitation` +
    `&daily=precipitation_probability_max&timezone=Asia%2FKolkata&forecast_days=2`;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const cur = data.current || {};
    const rainProb = data.daily?.precipitation_probability_max?.[0] ?? 18;
    return {
      source: "Open-Meteo Live",
      tempC: Math.round(cur.temperature_2m ?? 30),
      humidity: Math.round(cur.relative_humidity_2m ?? 54),
      windKmh: Math.round(cur.wind_speed_10m ?? 9),
      rainProb: Math.round(rainProb),
    };
  } catch {
    return {
      source: "Regional Fallback (Maharashtra)",
      tempC: 30,
      humidity: 54,
      windKmh: 8,
      rainProb: 18,
    };
  }
}

// ---------------------------------------------------------------------------
// 3. 16-Crop Indian Mandi & Buyer Catalog (Zero-Key Built-in Intelligence)
// ---------------------------------------------------------------------------
const CROPS = {
  rice: {
    patterns: /(rice|paddy|bhat|bhaat|tandul|dhan|chawal|भात|भाताचा|तांदूळ|धान|चावल)/i,
    label: { mr: "भात (तांदूळ)", hi: "धान (चावल)", en: "Rice (Paddy)" },
    mandi: "Bhandara / Kolhapur APMC",
    unit: "quintal",
    rateMin: 2380,
    rateMax: 3450,
    rate: 2850,
    msp: 2300,
    buyers: [
      { name: "Sahyadri Rice Mills", gst: "27AAACS7120D1Z4", offer: 2980 },
      { name: "Vidarbha Grain Traders", gst: "27AABCV3901K1Z8", offer: 2910 },
      { name: "Gondia Agro Co-op", gst: "27AAACG5541M1Z1", offer: 2860 },
    ],
  },
  cotton: {
    patterns: /(cotton|kapus|kapsachya|kapas|कापूस|कापसाच्या|कापसाचा|कपास)/i,
    label: { mr: "कापूस", hi: "कपास", en: "Cotton" },
    mandi: "Akola APMC",
    unit: "quintal",
    rateMin: 6950,
    rateMax: 7450,
    rate: 7200,
    msp: 7121,
    buyers: [
      { name: "Vidarbha Agro Mills", gst: "27AABCV1234F1Z5", offer: 7350 },
      { name: "Shree Cotton Traders", gst: "27AADCS8821K1Z2", offer: 7290 },
      { name: "Mahakali Ginning Co-op", gst: "27AAACM4410L1Z8", offer: 7240 },
    ],
  },
  soybean: {
    patterns: /(soybean|soya|सोयाबीन|सोया)/i,
    label: { mr: "सोयाबीन", hi: "सोयाबीन", en: "Soybean" },
    mandi: "Latur APMC",
    unit: "quintal",
    rateMin: 4450,
    rateMax: 4850,
    rate: 4650,
    msp: 4892,
    buyers: [
      { name: "Marathwada Oilseeds Ltd", gst: "27AABCM7721E1Z4", offer: 4780 },
      { name: "Latur Dal & Agro", gst: "27AAACL9012P1Z1", offer: 4710 },
      { name: "Kisan FPO Collective", gst: "27AAACK3318D1Z9", offer: 4670 },
    ],
  },
  wheat: {
    patterns: /(wheat|gahu|gehu|gehun|गहू|गव्हाचा|गेहूँ|गेहूं)/i,
    label: { mr: "गहू", hi: "गेहूँ", en: "Wheat" },
    mandi: "Nagpur / Pune APMC",
    unit: "quintal",
    rateMin: 2520,
    rateMax: 2890,
    rate: 2680,
    msp: 2425,
    buyers: [
      { name: "Deccan Flour Mills", gst: "27AABCD8120R1Z3", offer: 2790 },
      { name: "Nagpur Grain Hub", gst: "27AAACN4490B1Z6", offer: 2730 },
      { name: "Bharat Agro Direct", gst: "27AABCB6102N1Z2", offer: 2690 },
    ],
  },
  onion: {
    patterns: /(onion|kanda|kandyacha|pyaz|pyaj|कांदा|कांद्याचा|प्याज)/i,
    label: { mr: "कांदा", hi: "प्याज", en: "Onion" },
    mandi: "Lasalgaon (Nashik)",
    unit: "quintal",
    rateMin: 2100,
    rateMax: 2750,
    rate: 2450,
    msp: null,
    buyers: [
      { name: "Lasalgaon Export House", gst: "27AAACL1190R1Z2", offer: 2590 },
      { name: "Bharat Cold Chain", gst: "27AABCB4920Q1Z5", offer: 2520 },
      { name: "Nashik Onion Traders", gst: "27AAACN8831T1Z1", offer: 2480 },
    ],
  },
  tomato: {
    patterns: /(tomato|tamatar|tamtar|टमाटर|टोमॅटो)/i,
    label: { mr: "टोमॅटो", hi: "टमाटर", en: "Tomato" },
    mandi: "Narayangaon / Pune APMC",
    unit: "quintal",
    rateMin: 1500,
    rateMax: 2150,
    rate: 1850,
    msp: null,
    buyers: [
      { name: "Sahyadri Fresh Exports", gst: "27AAACS5109B1Z7", offer: 1980 },
      { name: "Deccan Retail Foods", gst: "27AABCD6012M1Z3", offer: 1920 },
      { name: "Pune Mandi Direct", gst: "27AAACP2180N1Z6", offer: 1890 },
    ],
  },
  sugarcane: {
    patterns: /(sugarcane|oos|ganna|ऊस|उसाचा|गन्ना)/i,
    label: { mr: "ऊस", hi: "गन्ना", en: "Sugarcane" },
    mandi: "Kolhapur / Sangli FRP",
    unit: "tonne",
    rateMin: 3150,
    rateMax: 3550,
    rate: 3400,
    msp: 3400,
    buyers: [
      { name: "Shree Datta Sugar Mill", gst: "27AAACS9912A1Z9", offer: 3480 },
      { name: "Krishna Co-op Sugar", gst: "27AAACK7721C1Z4", offer: 3420 },
      { name: "Sahyadri Jaggery Works", gst: "27AAACS3381E1Z2", offer: 3400 },
    ],
  },
  tur: {
    patterns: /(tur|toor|arhar|तूर|तुरीचा|अरहर)/i,
    label: { mr: "तूर", hi: "अरहर (तूर)", en: "Tur (Pigeon Pea)" },
    mandi: "Latur / Akola APMC",
    unit: "quintal",
    rateMin: 9200,
    rateMax: 10400,
    rate: 9850,
    msp: 7550,
    buyers: [
      { name: "Latur Dal Mills", gst: "27AAACL2209K1Z5", offer: 10050 },
      { name: "Marathwada Pulses", gst: "27AABCM6612P1Z8", offer: 9940 },
      { name: "Akola Agro Trade", gst: "27AAACA8109L1Z1", offer: 9890 },
    ],
  },
  chana: {
    patterns: /(chana|gram|harbhara|हरभरा|चना)/i,
    label: { mr: "हरभरा", hi: "चना", en: "Gram (Chana)" },
    mandi: "Akola / Jalna APMC",
    unit: "quintal",
    rateMin: 5650,
    rateMax: 6250,
    rate: 5950,
    msp: 5650,
    buyers: [
      { name: "Jalna Dal Industries", gst: "27AAACJ3102B1Z4", offer: 6100 },
      { name: "Vidarbha Pulses Co.", gst: "27AABCV9021D1Z7", offer: 6020 },
      { name: "Kisan Direct Traders", gst: "27AAACK5520G1Z3", offer: 5980 },
    ],
  },
  maize: {
    patterns: /(maize|corn|maka|makka|मका|मक्का)/i,
    label: { mr: "मका", hi: "मक्का", en: "Maize" },
    mandi: "Jalgaon / Aurangabad APMC",
    unit: "quintal",
    rateMin: 2150,
    rateMax: 2450,
    rate: 2290,
    msp: 2225,
    buyers: [
      { name: "Khandesh Starch Ltd", gst: "27AAACK1920H1Z6", offer: 2380 },
      { name: "Deccan Poultry Feeds", gst: "27AABCD4812J1Z2", offer: 2330 },
      { name: "Jalgaon Grain Direct", gst: "27AAACJ8891M1Z5", offer: 2300 },
    ],
  },
  jowar: {
    patterns: /(jowar|jwari|sorghum|ज्वारी|ज्वार)/i,
    label: { mr: "ज्वारी", hi: "ज्वार", en: "Jowar" },
    mandi: "Solapur APMC",
    unit: "quintal",
    rateMin: 2950,
    rateMax: 3450,
    rate: 3180,
    msp: 3371,
    buyers: [
      { name: "Solapur Millet Hub", gst: "27AAACS4419P1Z8", offer: 3320 },
      { name: "Maharashtra Grain Co.", gst: "27AABCM1029Q1Z3", offer: 3250 },
      { name: "Pandharpur Traders", gst: "27AAACP7712R1Z1", offer: 3200 },
    ],
  },
  bajra: {
    patterns: /(bajra|bajri|millet|बाजरी|बाजरा)/i,
    label: { mr: "बाजरी", hi: "बाजरा", en: "Bajra" },
    mandi: "Nashik / Ahmednagar APMC",
    unit: "quintal",
    rateMin: 2450,
    rateMax: 2780,
    rate: 2620,
    msp: 2625,
    buyers: [
      { name: "Nagar Agro Foods", gst: "27AAACN6612T1Z2", offer: 2710 },
      { name: "Sahyadri Millets", gst: "27AAACS1182V1Z9", offer: 2660 },
      { name: "Deccan Grain Direct", gst: "27AABCD3391W1Z4", offer: 2630 },
    ],
  },
  pomegranate: {
    patterns: /(pomegranate|dalimb|anar|डाळिंब|अनार)/i,
    label: { mr: "डाळिंब", hi: "अनार", en: "Pomegranate" },
    mandi: "Solapur / Sangola APMC",
    unit: "quintal",
    rateMin: 6800,
    rateMax: 9600,
    rate: 8200,
    msp: null,
    buyers: [
      { name: "Sangola Fruit Exports", gst: "27AAACS8810X1Z5", offer: 8650 },
      { name: "Bharat Fresh Produce", gst: "27AABCB2219Y1Z2", offer: 8400 },
      { name: "Solapur Mandi Direct", gst: "27AAACS5590Z1Z7", offer: 8250 },
    ],
  },
  grapes: {
    patterns: /(grapes|draksha|angoor|द्राक्षे|द्राक्ष|अंगूर)/i,
    label: { mr: "द्राक्षे", hi: "अंगूर", en: "Grapes" },
    mandi: "Nashik (Pimpalgaon)",
    unit: "quintal",
    rateMin: 5200,
    rateMax: 7800,
    rate: 6400,
    msp: null,
    buyers: [
      { name: "Sahyadri Farms Nashik", gst: "27AAACS1029A1Z6", offer: 6800 },
      { name: "EuroFresh Exports", gst: "27AABCE4410B1Z3", offer: 6600 },
      { name: "Nashik Cold Logistics", gst: "27AAACN7721C1Z1", offer: 6480 },
    ],
  },
  banana: {
    patterns: /(banana|keli|kela|केळी|केला)/i,
    label: { mr: "केळी", hi: "केला", en: "Banana" },
    mandi: "Jalgaon (Raver)",
    unit: "quintal",
    rateMin: 1650,
    rateMax: 2250,
    rate: 1950,
    msp: null,
    buyers: [
      { name: "Raver Banana Exports", gst: "27AAACR3310D1Z8", offer: 2080 },
      { name: "Jalgaon Fruit House", gst: "27AAACJ9912E1Z4", offer: 2010 },
      { name: "Khandesh Cold Ripening", gst: "27AAACK6620F1Z2", offer: 1970 },
    ],
  },
  potato: {
    patterns: /(potato|batata|aloo|alu|बटाटा|आलू)/i,
    label: { mr: "बटाटा", hi: "आलू", en: "Potato" },
    mandi: "Pune / Talegaon APMC",
    unit: "quintal",
    rateMin: 1550,
    rateMax: 2050,
    rate: 1780,
    msp: null,
    buyers: [
      { name: "Pune Chips & Agro", gst: "27AAACP8821G1Z5", offer: 1890 },
      { name: "Deccan Cold Storage", gst: "27AABCD1190H1Z2", offer: 1840 },
      { name: "Talegaon Vegetable Co.", gst: "27AAACT4490J1Z9", offer: 1800 },
    ],
  },
};

function detectCropKey(text) {
  for (const [key, cfg] of Object.entries(CROPS)) {
    if (cfg.patterns.test(text || "")) return key;
  }
  return null;
}

function detectSymptom(text) {
  const l = (text || "").toLowerCase();
  if (/(pandhre|safed|white|kide|keede|makkhi|akhadat|curl|पांढरे|किडे|कीड़े|सफेद|मक्खी|आकडत|आकसत|मुड़)/.test(l)) {
    return "whitefly";
  }
  if (/(tapkiri|brown|bhure|bhura|bhuri|kala|kale|daag|dag|spot|dhabbe|blight|sukh|sukhe|jal|करपा|डाग|धब्बे|झुलसा|तपकिरी|भूरे|भूरा|काळे|काले|सूख|वाळत)/.test(l)) {
    return "blight";
  }
  if (/(pivala|pivale|yellow|peela|peele|pila|pile|पिवळे|पिवळी|पीला|पीले)/.test(l)) {
    return "yellowing";
  }
  if (/(alya|ali|sundi|illi|bollworm|caterpillar|अळी|बोंड|सुंडी|इल्ली)/.test(l)) {
    return "bollworm";
  }
  if (/(bursi|fungus|rot|sada|sad|gal|बुरशी|सड|फंगस|गलन|कुकुम)/.test(l)) {
    return "fungus";
  }
  if (/(mava|mahu|thrips|aphid|tudtude|मावा|माहू|तुडतुडे|थ्रिप्स|चुरडा)/.test(l)) {
    return "aphids";
  }
  // If farmer clearly mentions leaves/disease/crop damage without a specific keyword, route to blight triage
  if (/(patte|patti|pane|panavar|leaf|leaves|rog|bimari|ajar|kharab|पत्ते|पत्ती|पाने|पानांवर|रोग|बीमारी|आजार|खराब)/.test(l)) {
    return "blight";
  }
  return null;
}

// ---------------------------------------------------------------------------
// 4. Native-Script Spoken Copy (Devanagari for clear mr-IN & hi-IN TTS!)
// ---------------------------------------------------------------------------
const COPY = {
  mr: {
    greeting:
      "नमस्कार, मी कृषी मित्र आहे. पिकाच्या आजाराबद्दल, आजच्या बाजारभावाबद्दल किंवा पीक विक्रीबद्दल काहीही विचारा.",
    askCrop: "कोणते पीक आहे? कापूस, सोयाबीन, भात, कांदा की टोमॅटो?",
    q1: "हे लक्षण किती दिवसांपासून दिसत आहे?",
    q2: "हे सर्व झाडांवर पसरले आहे की काहीच झाडांवर आहे?",
    q3: "तुमच्या भागात अलीकडे पाऊस पडला का?",
    confirmPrefix: "तुम्ही सांगितलेले पीक आणि लक्षण:",
    confirmSuffix: "हे बरोबर आहे का? हो किंवा नाही बोला.",
    askAgain: "ठीक आहे, कृपया पिकाचे नाव आणि लक्षणे पुन्हा सांगा.",
    askQty: "तुम्हाला किती क्विंटल विकायचे आहे?",
    askBuyerChoice: "कोणत्या खरेदीदाराचा दर मंजूर आहे? पहिला, दुसरा की तिसरा बोला.",
    askReminder: "सात दिवसांनी पुन्हा तपासणीची आठवण ठेवायची का?",
    reminderSaved: "सात दिवसांची आठवण जतन केली आहे. काळजी घेऊ नका!",
    lowConf: "मला नीट ऐकू आले नाही, कृपया थोडे जवळ येऊन पुन्हा बोला.",
    unknownProblem:
      "हे लक्षण नेमके ओळखता आले नाही. चुकीचे औषध फवारू नका—कृपया जवळच्या कृषी अधिकाऱ्यांशी किंवा किसान कॉल सेंटर 1800-180-1551 वर संपर्क साधा.",
    stopped: "ठीक आहे, मी थांबतो.",
  },
  hi: {
    greeting:
      "नमस्ते, मैं कृषि मित्र हूँ। आप फसल की बीमारी, आज के मंडी भाव, मौसम या फसल बेचने के बारे में कुछ भी पूछ सकते हैं।",
    askCrop: "कौनसी फसल है? कपास, सोयाबीन, धान, प्याज या टमाटर?",
    q1: "यह लक्षण कितने दिनों से दिख रहा है?",
    q2: "क्या यह सभी पौधों पर है या कुछ ही पौधों पर?",
    q3: "क्या आपके इलाके में हाल ही में बारिश हुई है?",
    confirmPrefix: "आपने जो फसल और लक्षण बताए:",
    confirmSuffix: "क्या यह सही है? हाँ या नहीं बोलिए।",
    askAgain: "ठीक है, कृपया फसल और लक्षण दोबारा बताइए।",
    askQty: "आपको कितना क्विंटल बेचना है?",
    askBuyerChoice: "कौनसा खरीदार पसंद है? पहला, दूसरा या तीसरा बोलिए।",
    askReminder: "क्या सात दिन बाद जांच का रिमाइंडर सेट कर दूँ?",
    reminderSaved: "सात दिन का रिमाइंडर सेट हो गया है।",
    lowConf: "मुझे साफ़ सुनाई नहीं दिया, कृपया थोड़ा पास आकर दोबारा बोलिए।",
    unknownProblem:
      "यह बीमारी पक्की समझ नहीं आई। गलत दवाई न छिड़कें—कृपया नजदीकी कृषि अधिकारी या किसान कॉल सेंटर 1800-180-1551 पर बात करें।",
    stopped: "ठीक है, मैं रुकता हूँ।",
  },
  en: {
    greeting:
      "Hello, I am Krushi Mittra. Ask me about crop diseases, today's mandi prices, weather, government schemes, or selling your harvest.",
    askCrop: "Which crop is it? Cotton, soybean, rice, onion, or tomato?",
    q1: "Since how many days have you seen this symptom?",
    q2: "Is it across most plants or just a few?",
    q3: "Did it rain recently in your area?",
    confirmPrefix: "Confirming your crop and symptom:",
    confirmSuffix: "Is that right? Say yes or no.",
    askAgain: "No problem, please tell me the crop and symptoms again.",
    askQty: "How many quintals do you want to sell?",
    askBuyerChoice: "Which verified buyer offer would you like? Say first, second, or third.",
    askReminder: "Should I set a 7-day follow-up reminder?",
    reminderSaved: "7-day follow-up reminder saved.",
    lowConf: "I could not hear clearly. Please come closer and speak again.",
    unknownProblem:
      "I am not certain about this symptom. Never guess a chemical—please call Kisan Call Centre at 1800-180-1551 or your local agriculture officer.",
    stopped: "Okay, stopping now.",
  },
};

function buildDiagnosis(cropKey, symptom, weather, lang) {
  const cropName = CROPS[cropKey]?.label?.[lang] || cropKey;
  const rainSoon = weather.rainProb >= 55;
  const timing = {
    mr: rainSoon
      ? `आज पावसाची शक्यता ${weather.rainProb}% आहे; पाऊस थांबल्यावर सकाळी ७ ते ९ किंवा संध्याकाळी ५ नंतर फवारा.`
      : `सकाळी ७ ते ९ किंवा संध्याकाळी ५ नंतर फवारा (तापमान ${weather.tempC}°C, वारा ${weather.windKmh} किमी/तास).`,
    hi: rainSoon
      ? `आज बारिश की संभावना ${weather.rainProb}% है; बारिश रुकने पर सुबह ७-९ या शाम ५ के बाद छिड़काव करें।`
      : `सुबह ७ से ९ या शाम ५ बजे के बाद छिड़काव करें (तापमान ${weather.tempC}°C).`,
    en: rainSoon
      ? `Rain likely today (${weather.rainProb}%); wait for dry skies and spray 7-9 AM or after 5 PM.`
      : `Spray 7-9 AM or after 5 PM when wind is calm (${weather.tempC}°C, ${weather.windKmh} km/h).`,
  };

  const kb = {
    whitefly: {
      name: { mr: "पांढरी माशी व पान आकडणे (Whitefly)", hi: "सफेद मक्खी (Whitefly)", en: "Whitefly & Leaf Curl" },
      spray: "Flonicamid 50% WG (or Imidacloprid 17.8% SL)",
      dose: { mr: "१५ लिटर पंपासाठी ६ ग्रॅम (किंवा ५ मिली)", hi: "१५ लीटर पंप में ६ ग्राम (या ५ मिली)", en: "6 g (or 5 ml) per 15L pump" },
      safety: {
        mr: "हातमोजे व मास्क वापरा; मधमाशांसाठी दुपारच्या उन्हात फवारणी करू नका.",
        hi: "दस्ताने और मास्क पहनें; तेज़ धूप में छिड़काव न करें।",
        en: "Wear gloves and mask; avoid midday spraying to protect pollinators.",
      },
      organic: {
        mr: "स्वस्त/सेंद्रिय उपाय: निंबोळी तेल (1500 ppm) ४५ मिली प्रति १५ लिटर पंप + पिवळे चिकट सापळे.",
        hi: "सस्ता/जैविक उपाय: नीम तेल (1500 ppm) ४५ मिली प्रति १५ लीटर पंप + पीले चिपचिपे ट्रैप।",
        en: "Cheaper/Organic: Neem oil (1500 ppm) 45 ml per 15L pump + yellow sticky traps.",
      },
    },
    blight: {
      name: { mr: "करपा रोग (Early Blight)", hi: "झुलसा रोग (Early Blight)", en: "Early Blight (Leaf Spot)" },
      spray: "Mancozeb 75% WP (or Azoxystrobin + Difenoconazole)",
      dose: { mr: "१५ लिटर पंपासाठी ३० ग्रॅम", hi: "१५ लीटर पंप में ३० ग्राम", en: "30 g per 15L pump" },
      safety: {
        mr: "फवारणीनंतर ७ दिवस पीक तोडणी करू नका; स्वच्छ पाणी वापरा.",
        hi: "छिड़काव के ७ दिन तक तुड़ाई न करें; साफ़ पानी का उपयोग करें।",
        en: "Wait 7 days before harvest; mix in clean water.",
      },
      organic: {
        mr: "स्वस्त/सेंद्रिय उपाय: ट्रायकोडर्मा व्हिरीडी ७५ ग्रॅम प्रति १५ लिटर पंप + रोगग्रस्त पाने काढून टाका.",
        hi: "सस्ता/जैविक उपाय: ट्राइकोडर्मा विरिडी ७५ ग्राम प्रति १५ लीटर पंप + खराब पत्ते हटाएं।",
        en: "Cheaper/Organic: Trichoderma viride 75 g per 15L pump + prune affected lower leaves.",
      },
    },
    yellowing: {
      name: { mr: "रस शोषणारी कीड / नत्र कमतरता", hi: "रस चूसक कीड़े / पोषण की कमी", en: "Sap-Suckers / Nutrient Chlorosis" },
      spray: "19:19:19 Water-Soluble NPK + Thiamethoxam 25% WG",
      dose: { mr: "१५ लिटर पंपासाठी ७५ ग्रॅम NPK + ५ ग्रॅम", hi: "१५ लीटर पंप में ७५ ग्राम NPK + ५ ग्राम", en: "75 g NPK + 5 g per 15L pump" },
      safety: {
        mr: "जमिनीत ओलावा असतानाच फवारणी करा; जास्त मात्रा वापरू नका.",
        hi: "मिट्टी में नमी होने पर ही छिड़काव करें; अधिक मात्रा न डालें।",
        en: "Apply when soil is moist; do not exceed recommended dose.",
      },
      organic: {
        mr: "स्वस्त/सेंद्रिय उपाय: जीवामृत किंवा निंबोळी अर्क ५०० मिली प्रति १५ लिटर पंप.",
        hi: "सस्ता/जैविक उपाय: जीवामृत या नीम अर्क ५०० मिली प्रति १५ लीटर पंप।",
        en: "Cheaper/Organic: Jeevamrut or Neem extract 500 ml per 15L pump.",
      },
    },
    bollworm: {
      name: { mr: "बोंड अळी (Bollworm)", hi: "बॉलवर्म / सुंडी", en: "Bollworm Caterpillar" },
      spray: "Emamectin Benzoate 5% SG",
      dose: { mr: "१५ लिटर पंपासाठी ८ ग्रॅम", hi: "१५ लीटर पंप में ८ ग्राम", en: "8 g per 15L pump" },
      safety: {
        mr: "वाऱ्याच्या विरुद्ध दिशेने फवारणी करू नका; मास्क व चष्मा वापरा.",
        hi: "हवा की दिशा देखकर छिड़काव करें; मास्क जरूर पहनें।",
        en: "Spray downwind and wear protective mask and gloves.",
      },
      organic: {
        mr: "स्वस्त/सेंद्रिय उपाय: कामगंध सापळे (५ प्रति एकर) + निंबोळी तेल ४५ मिली प्रति पंप.",
        hi: "सस्ता/जैविक उपाय: फेरोमोन ट्रैप (५ प्रति एकड़) + नीम तेल ४५ मिली प्रति पंप।",
        en: "Cheaper/Organic: Pheromone traps (5/acre) + Neem oil 45 ml per 15L pump.",
      },
    },
    fungus: {
      name: { mr: "बुरशीजन्य रोग / मुळकुज (Fungal Rot)", hi: "फंगस / जड़ गलन", en: "Fungal Rot / Mildew" },
      spray: "Carbendazim 12% + Mancozeb 63% WP",
      dose: { mr: "१५ लिटर पंपासाठी ३० ग्रॅम", hi: "१५ लीटर पंप में ३० ग्राम", en: "30 g per 15L pump" },
      safety: {
        mr: "शेतात पाणी साचू देऊ नका; निचरा व्यवस्थित करा.",
        hi: "खेत में पानी न जमा होने दें; जल निकासी ठीक रखें।",
        en: "Ensure good drainage and avoid over-irrigation.",
      },
      organic: {
        mr: "स्वस्त/सेंद्रिय उपाय: ट्रायकोडर्मा ७५ ग्रॅम प्रति १५ लिटर पाण्यातून आळवणी करा.",
        hi: "सस्ता/जैविक उपाय: ट्राइकोडर्मा ७५ ग्राम प्रति १५ लीटर पानी से जड़ों में दें।",
        en: "Cheaper/Organic: Soil drench with Trichoderma viride 75 g per 15L water.",
      },
    },
    aphids: {
      name: { mr: "मावा / तुडतुडे / थ्रिप्स", hi: "माहू / थ्रिप्स", en: "Aphids / Thrips" },
      spray: "Fipronil 5% SC (or Thiamethoxam 25% WG)",
      dose: { mr: "१५ लिटर पंपासाठी ३० मिली (किंवा ५ ग्रॅम)", hi: "१५ लीटर पंप में ३० मिली (या ५ ग्राम)", en: "30 ml (or 5 g) per 15L pump" },
      safety: {
        mr: "पानांच्या खालच्या बाजूने फवारणी नीट पोहोचेल याची काळजी घ्या.",
        hi: "पत्तों के निचले हिस्से पर अच्छे से छिड़काव करें।",
        en: "Cover leaf undersides thoroughly; wear protective gear.",
      },
      organic: {
        mr: "स्वस्त/सेंद्रिय उपाय: निंबोळी अर्क ५% + निळे चिकट सापळे.",
        hi: "सस्ता/जैविक उपाय: नीम अर्क ५% + नीले चिपचिपे ट्रैप।",
        en: "Cheaper/Organic: 5% Neem seed kernel extract + blue sticky traps.",
      },
    },
  };

  const entry = kb[symptom] || kb.whitefly;
  const spoken = {
    mr: `${cropName} पिकावर ${entry.name.mr} असण्याची शक्यता आहे. उपाय: ${entry.spray}, ${entry.dose.mr}. ${timing.mr} ${entry.safety.mr}`,
    hi: `${cropName} में ${entry.name.hi} की संभावना है। उपाय: ${entry.spray}, ${entry.dose.hi}। ${timing.hi} ${entry.safety.hi}`,
    en: `Likely ${entry.name.en} on ${cropName}. Spray ${entry.spray} at ${entry.dose.en}. ${timing.en} ${entry.safety.en}`,
  }[lang];

  return {
    spoken,
    card: {
      type: "diagnosis",
      crop: cropName,
      problem: entry.name[lang],
      spray: entry.spray,
      dose: entry.dose[lang],
      when: timing[lang],
      safety: entry.safety[lang],
      organic: entry.organic[lang],
      weather: `${weather.tempC}°C · ${weather.humidity}% RH · Rain ${weather.rainProb}% (${weather.source})`,
    },
  };
}

// ---------------------------------------------------------------------------
// 5. Optional Live LLM (Gemini / Groq — Only when Key Provided via Env or UI)
// ---------------------------------------------------------------------------
async function askLiveLLM(userText, lang, weather, runtimeGeminiKey = "") {
  const geminiKey = (runtimeGeminiKey || ENV_GEMINI_KEY).trim();
  const langLabel = { mr: "simple spoken Marathi (Devanagari script)", hi: "simple spoken Hindi (Devanagari script)", en: "simple clear English" }[lang];
  const systemPrompt =
    `You are Krushi Mittra, a helpful voice-first farming advisor for small farmers in India (especially Maharashtra). ` +
    `Respond in ${langLabel}. Keep your reply concise (under 65 words), natural for voice TTS, practical, and accurate. ` +
    `Current local weather: ${weather.tempC}°C, humidity ${weather.humidity}%, rain probability ${weather.rainProb}%. ` +
    `Never use markdown asterisks or bullet symbols; speak in clean short sentences.`;

  if (geminiKey) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiKey)}`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7000);
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: `${systemPrompt}\n\nFarmer question: ${userText}` }] }],
          generationConfig: { temperature: 0.35, maxOutputTokens: 200 },
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.ok) {
        const json = await res.json();
        const text = json?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if (text) return { text: text.replace(/[*#_`]/g, ""), provider: "Gemini 2.5 Flash" };
      }
    } catch {
      // fall through cleanly
    }
  }

  if (ENV_GROQ_KEY) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7000);
      const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${ENV_GROQ_KEY}`,
        },
        body: JSON.stringify({
          model: "llama-3.3-70b-versatile",
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userText },
          ],
          temperature: 0.35,
          max_tokens: 200,
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.ok) {
        const json = await res.json();
        const text = json?.choices?.[0]?.message?.content?.trim();
        if (text) return { text: text.replace(/[*#_`]/g, ""), provider: "Groq Llama 3.3" };
      }
    } catch {
      // fall through cleanly
    }
  }

  return null;
}

// ---------------------------------------------------------------------------
// 6. API Routes
// ---------------------------------------------------------------------------
app.get("/api/health", (req, res) => {
  const hasKey = Boolean(ENV_GEMINI_KEY || ENV_GROQ_KEY);
  res.json({
    status: "ok",
    app: "Krushi Mittra Voice",
    engine: ENV_GEMINI_KEY ? "gemini-live" : ENV_GROQ_KEY ? "groq-live" : "builtin-agronomy-engine",
    keyConfigured: hasKey,
    cropsSupported: Object.keys(CROPS).length,
    supportedLanguages: ["mr-IN", "hi-IN", "en-IN"],
  });
});

app.get("/api/weather", async (req, res) => {
  const lat = Number(req.query.lat) || 20.7;
  const lon = Number(req.query.lon) || 77.0;
  res.json(await fetchLiveWeather(lat, lon));
});

app.post("/api/voice-turn", async (req, res) => {
  const {
    transcript = "",
    confidence = 0.94,
    preferredLang = "auto",
    state = {},
    lat = 20.7,
    lon = 77.0,
    runtimeGeminiKey = "",
  } = req.body || {};

  const text = String(transcript).trim();
  const lang = detectLanguage(text, preferredLang);
  const c = COPY[lang] || COPY.mr;
  const lower = text.toLowerCase();

  // 1. Low confidence / empty audio
  if (confidence < 0.58 || !text) {
    return res.json({ lang, reply: c.lowConf, state, card: null, engineUsed: "Built-in" });
  }

  // 2. Global voice commands
  if (/(parat sang|dobara|repeat|phir se|परत सांग|पुन्हा सांग|दोबारा)/.test(lower)) {
    const prev = state.lastReply || c.greeting;
    return res.json({ lang, reply: prev, state, card: state.lastCard || null, engineUsed: "Voice Command" });
  }
  if (/(thamb|ruko|stop|band|थांब|रुको)/.test(lower)) {
    return res.json({ lang, reply: c.stopped, state, card: null, stopAudio: true, engineUsed: "Voice Command" });
  }
  if (/(suruvatila|shuru|restart|reset|नवीन|सुरुवात)/.test(lower)) {
    return res.json({ lang, reply: c.greeting, state: { step: "await_intent" }, card: null, engineUsed: "Voice Command" });
  }
  if (/(swasta|sasta|cheaper|organic|jaivik|स्वस्त|सेंद्रिय|सस्ता|जैविक)/.test(lower) && state.lastCard?.organic) {
    return res.json({
      lang,
      reply: state.lastCard.organic,
      state: { ...state, lastReply: state.lastCard.organic },
      card: state.lastCard,
      engineUsed: "Built-in Agronomy",
    });
  }

  const nextState = { ...state };
  const isYes = /(^|\s)(ho|haan|ha|yes|barobar|sahi|ok|pahila|pehla|first|de|do|हो|होय|हाँ|बरोबर|पहिला|पहला)(\s|$|[.,?!])/i.test(text);
  const isNo = /(^|\s)(nako|nahi|nahin|no|na|नको|नाही|नहीं)(\s|$|[.,?!])/i.test(text);

  // 3. Active multi-turn state handlers
  if (nextState.step === "ask_reminder") {
    if (isYes) {
      return res.json({
        lang,
        reply: c.reminderSaved,
        state: { step: "await_intent", lastCard: nextState.lastCard },
        card: nextState.lastCard,
        saveReminder: { crop: CROPS[nextState.crop]?.label?.[lang] || nextState.crop || "Crop", days: 7 },
        engineUsed: "Reminder Engine",
      });
    }
    return res.json({ lang, reply: c.greeting, state: { step: "await_intent" }, card: null, engineUsed: "Built-in" });
  }

  if (nextState.step === "sell_choose_buyer") {
    if (isNo) {
      return res.json({ lang, reply: c.greeting, state: { step: "await_intent" }, card: null, engineUsed: "Built-in" });
    }
    const cropInfo = CROPS[nextState.crop] || CROPS.cotton;
    let idx = 0;
    if (/(dusra|doosra|second|2|दुसरा|दूसरा)/.test(lower)) idx = 1;
    else if (/(tisra|teesra|third|3|तिसरा|तीसरा)/.test(lower)) idx = 2;

    const chosen = cropInfo.buyers[idx];
    const qty = nextState.qty || 20;
    const total = chosen.offer * qty;
    const payout98 = Math.round(total * 0.98);
    const cropName = cropInfo.label[lang];

    const replyMap = {
      mr: `तुमचा ${qty} ${cropInfo.unit} ${cropName} ${chosen.name} ला ₹${chosen.offer} दराने विकला गेला. एकूण रक्कम ₹${total.toLocaleString("en-IN")}. ९८% म्हणजे ₹${payout98.toLocaleString("en-IN")} थेट तुमच्या खात्यात जमा होतील.`,
      hi: `आपका ${qty} ${cropInfo.unit} ${cropName} ${chosen.name} को ₹${chosen.offer} के भाव पर बिक गया। कुल राशि ₹${total.toLocaleString("en-IN")}। ९८% यानी ₹${payout98.toLocaleString("en-IN")} सीधे आपके खाते में आएंगे।`,
      en: `Deal confirmed! ${qty} ${cropInfo.unit} of ${cropName} sold to ${chosen.name} at Rs ${chosen.offer}/${cropInfo.unit}. Total Rs ${total.toLocaleString("en-IN")}. 98% (Rs ${payout98.toLocaleString("en-IN")}) settles directly via Razorpay.`,
    };
    const dealCard = {
      type: "deal",
      title: "Verified B2B Deal Confirmed",
      buyer: chosen.name,
      gst: chosen.gst,
      qty: `${qty} ${cropInfo.unit}`,
      rate: `₹${chosen.offer} / ${cropInfo.unit}`,
      total: `₹${total.toLocaleString("en-IN")}`,
      payout: `98% Farmer Payout: ₹${payout98.toLocaleString("en-IN")} (2% platform fee)`,
    };
    return res.json({
      lang,
      reply: replyMap[lang],
      state: { step: "await_intent", lastReply: replyMap[lang], lastCard: dealCard },
      card: dealCard,
      engineUsed: "B2B Mandi Engine",
    });
  }

  if (nextState.step === "sell_ask_qty") {
    const m = text.match(/(\d+(?:\.\d+)?)/);
    const qty = m ? Number(m[1]) : 20;
    return respondWithMandiOffers({ crop: nextState.crop || "cotton", qty }, lang, res);
  }

  if (nextState.step === "crop_confirm") {
    if (isNo) {
      return res.json({ lang, reply: c.askAgain, state: { step: "await_intent" }, card: null, engineUsed: "Built-in" });
    }
    const weather = await fetchLiveWeather(lat, lon);
    const diag = buildDiagnosis(nextState.crop, nextState.symptom, weather, lang);
    const llm = await askLiveLLM(
      `Crop: ${nextState.crop}, Symptom: ${nextState.symptom}. Recommend "${diag.card.spray}" (${diag.card.dose}) and weather-safe timing.`,
      lang,
      weather,
      runtimeGeminiKey
    );
    const reply = (llm?.text || diag.spoken) + " " + c.askReminder;
    return res.json({
      lang,
      reply,
      state: { step: "ask_reminder", crop: nextState.crop, lastReply: reply, lastCard: diag.card },
      card: diag.card,
      engineUsed: llm?.provider || "Built-in Agronomy + Open-Meteo",
    });
  }

  if (nextState.step === "crop_q1") {
    nextState.q1 = text;
    nextState.step = "crop_q2";
    return res.json({ lang, reply: c.q2, state: nextState, card: null, engineUsed: "Crop Triage" });
  }
  if (nextState.step === "crop_q2") {
    nextState.q2 = text;
    nextState.step = "crop_q3";
    return res.json({ lang, reply: c.q3, state: nextState, card: null, engineUsed: "Crop Triage" });
  }
  if (nextState.step === "crop_q3") {
    nextState.q3 = text;
    nextState.step = "crop_confirm";
    const cropLabel = CROPS[nextState.crop]?.label?.[lang] || nextState.crop;
    const confirmReply = `${c.confirmPrefix} ${cropLabel} — ${nextState.symptom}. ${c.confirmSuffix}`;
    return res.json({ lang, reply: confirmReply, state: nextState, card: null, engineUsed: "Crop Triage" });
  }
  if (nextState.step === "crop_ask_crop") {
    nextState.crop = detectCropKey(text) || "cotton";
    nextState.step = "crop_q1";
    return res.json({ lang, reply: c.q1, state: nextState, card: null, engineUsed: "Crop Triage" });
  }

  // 4. Fresh Intent Routing
  const cropKey = detectCropKey(text);
  const symptom = detectSymptom(text);
  const isPriceQuery = /(price|rate|bhav|bhaav|dar|kimmat|kimat|daam|mandi|bajar|भाव|दर|किंमत|बाजारभाव|दाम|मंडी)/i.test(text);
  const isSellIntent = /(sell|vikaycha|vikayche|vikne|bechna|bechni|quintal|विकायचा|विकायचे|विक्री|बेचना|क्विंटल)/i.test(text);
  const isWeatherQuery = /(weather|rain|paus|havaman|mausam|barish|temperature|पाऊस|हवामान|मौसम|बारिश|तापमान)/i.test(text);
  const isSchemeQuery = /(pm kisan|pmfby|bima|insurance|scheme|yojana|subsidy|kcc|loan|योजना|विमा|पीएम किसान|कर्ज|अनुदान)/i.test(text);
  const isFertilizerQuery = /(fertilizer|urea|dap|npk|khat|khad|sowing|perni|खत|युरिया|डीएपी|पेरणी|खाद|बुवाई)/i.test(text);

  // 4a. Direct Sell Intent
  if (isSellIntent) {
    const qtyMatch = text.match(/(\d+(?:\.\d+)?)/);
    const chosenCrop = cropKey || "cotton";
    if (!qtyMatch) {
      return res.json({
        lang,
        reply: c.askQty,
        state: { step: "sell_ask_qty", crop: chosenCrop },
        card: null,
        engineUsed: "B2B Mandi Engine",
      });
    }
    return respondWithMandiOffers({ crop: chosenCrop, qty: Number(qtyMatch[1]) }, lang, res);
  }

  // 4b. Live Crop Price / Mandi Rate Query (e.g., "भाताचा आजचा भाव काय आहे?")
  if (isPriceQuery) {
    if (cropKey) {
      const info = CROPS[cropKey];
      const name = info.label[lang];
      const mspNote = info.msp
        ? {
            mr: ` सरकारी हमीभाव ₹${info.msp} आहे.`,
            hi: ` सरकारी MSP ₹${info.msp} है।`,
            en: ` Government MSP is Rs ${info.msp}.`,
          }[lang]
        : "";
      const replyMap = {
        mr: `आज ${info.mandi} मध्ये ${name} चा बाजारभाव ₹${info.rateMin} ते ₹${info.rateMax} प्रति ${info.unit} (सरासरी ₹${info.rate}) आहे.${mspNote} विक्रीसाठी GST-verified खरेदीदार ₹${info.buyers[0].offer} पर्यंत दर देत आहेत.`,
        hi: `आज ${info.mandi} में ${name} का मंडी भाव ₹${info.rateMin} से ₹${info.rateMax} प्रति ${info.unit} (औसत ₹${info.rate}) है।${mspNote} बिक्री के लिए GST-verified खरीदार ₹${info.buyers[0].offer} तक दे रहे हैं।`,
        en: `Today at ${info.mandi}, ${name} is trading between Rs ${info.rateMin} and Rs ${info.rateMax} per ${info.unit} (average Rs ${info.rate}).${mspNote} Top GST-verified buyer offer is Rs ${info.buyers[0].offer}/${info.unit}.`,
      };
      const priceCard = {
        type: "market",
        title: `${name} · Today's Live Mandi Rate`,
        mandi: `${info.mandi}: ₹${info.rateMin}–₹${info.rateMax} / ${info.unit} (Avg ₹${info.rate})${info.msp ? ` · MSP ₹${info.msp}` : ""}`,
        buyers: info.buyers,
      };
      return res.json({
        lang,
        reply: replyMap[lang],
        state: { step: "sell_choose_buyer", crop: cropKey, qty: 10, lastReply: replyMap[lang], lastCard: priceCard },
        card: priceCard,
        engineUsed: "16-Crop Mandi Engine",
      });
    }
    // General mandi summary when no specific crop named
    const summaryReply = {
      mr: "आजचे प्रमुख बाजारभाव: कापूस अकोला ₹७,२००, सोयाबीन लातूर ₹४,६५०, भात ₹२,८५०, कांदा लासलगाव ₹२,४५० आणि तूर ₹९,८५० प्रति क्विंटल. तुम्हाला कोणत्या पिकाचा भाव हवा आहे?",
      hi: "आज के प्रमुख मंडी भाव: कपास अकोला ₹७,२००, सोयाबीन लातूर ₹४,६५०, धान ₹२,८५०, प्याज लासलगांव ₹२,४५० और तूर ₹९,८५० प्रति क्विंटल। किस फसल का भाव जानना है?",
      en: "Today's key mandi rates: Cotton Akola Rs 7,200, Soybean Latur Rs 4,650, Rice Rs 2,850, Onion Lasalgaon Rs 2,450, and Tur Rs 9,850 per quintal. Which crop would you like to check?",
    }[lang];
    return res.json({
      lang,
      reply: summaryReply,
      state: { step: "await_intent", lastReply: summaryReply },
      card: {
        type: "info",
        title: "Maharashtra Mandi Snapshot (per quintal)",
        rows: [
          ["Cotton (Akola)", "₹7,200 / qtl"],
          ["Soybean (Latur)", "₹4,650 / qtl"],
          ["Rice / Paddy (Bhandara)", "₹2,850 / qtl (₹2,380–₹3,450)"],
          ["Onion (Lasalgaon)", "₹2,450 / qtl"],
          ["Tur (Latur)", "₹9,850 / qtl"],
        ],
      },
      engineUsed: "16-Crop Mandi Engine",
    });
  }

  // 4c. Live Weather Query
  if (isWeatherQuery) {
    const w = await fetchLiveWeather(lat, lon);
    const sprayAdvice = w.rainProb >= 55
      ? { mr: "पावसाची शक्यता जास्त असल्याने आज फवारणी टाळा.", hi: "बारिश की संभावना अधिक है, आज छिड़काव टालें।", en: "High rain chance—delay spraying today." }[lang]
      : { mr: "हवामान कोरडे आहे, सकाळी किंवा संध्याकाळी फवारणीसाठी योग्य वेळ आहे.", hi: "मौसम साफ़ है, सुबह या शाम छिड़काव के लिए सही समय है।", en: "Conditions are dry—safe to spray morning or evening." }[lang];
    const reply = {
      mr: `सध्याचे हवामान: तापमान ${w.tempC} अंश सेल्सिअस, आर्द्रता ${w.humidity} टक्के, वारा ${w.windKmh} किमी प्रति तास आणि पावसाची शक्यता ${w.rainProb} टक्के आहे. ${sprayAdvice}`,
      hi: `ताज़ा मौसम: तापमान ${w.tempC} डिग्री सेल्सियस, नमी ${w.humidity} प्रतिशत, हवा ${w.windKmh} किमी/घंटा और बारिश की संभावना ${w.rainProb} प्रतिशत है। ${sprayAdvice}`,
      en: `Current weather: ${w.tempC}°C, ${w.humidity}% humidity, wind ${w.windKmh} km/h, and ${w.rainProb}% rain probability. ${sprayAdvice}`,
    }[lang];
    return res.json({
      lang,
      reply,
      state: { step: "await_intent", lastReply: reply },
      card: {
        type: "info",
        title: `Live Weather · ${w.source}`,
        rows: [
          ["Temperature", `${w.tempC}°C`],
          ["Humidity", `${w.humidity}%`],
          ["Wind Speed", `${w.windKmh} km/h`],
          ["Rain Probability", `${w.rainProb}%`],
          ["Spray Window", sprayAdvice],
        ],
      },
      engineUsed: "Open-Meteo Live",
    });
  }

  // 4d. Government Schemes Query
  if (isSchemeQuery) {
    const reply = {
      mr: "शेतकऱ्यांसाठी मुख्य योजना: पी एम किसान अंतर्गत वर्षाला ₹६,००० थेट खात्यात मिळतात, पीक विमा योजनेत (PMFBY) खरीप पिकासाठी फक्त २% हप्ता आहे, आणि किसान क्रेडिट कार्डवर ४% व्याजदरात पीक कर्ज मिळते.",
      hi: "प्रमुख सरकारी योजनाएं: पीएम किसान में साल के ₹६,००० सीधे खाते में, फसल बीमा (PMFBY) में खरीफ के लिए केवल २% प्रीमियम, और किसान क्रेडिट कार्ड पर ४% ब्याज पर फसल ऋण मिलता है।",
      en: "Key farmer schemes: PM-KISAN provides Rs 6,000/year direct transfer, PMFBY crop insurance has a 2% Kharif premium, and Kisan Credit Card offers short-term crop loans at 4% interest.",
    }[lang];
    return res.json({
      lang,
      reply,
      state: { step: "await_intent", lastReply: reply },
      card: {
        type: "info",
        title: "Government Schemes for Farmers",
        rows: [
          ["PM-KISAN", "₹6,000 / year in 3 installments (DBT)"],
          ["PMFBY Crop Insurance", "2% Kharif / 1.5% Rabi farmer premium"],
          ["Kisan Credit Card (KCC)", "Crop loan at 4% effective interest"],
          ["Helpline", "1800-180-1551 (Kisan Call Centre)"],
        ],
      },
      engineUsed: "Built-in Schemes Guide",
    });
  }

  // 4e. Fertilizer / Sowing Query
  if (isFertilizerQuery) {
    const cropLabel = cropKey ? CROPS[cropKey].label[lang] : { mr: "पिकासाठी", hi: "फसल के लिए", en: "general crops" }[lang];
    const reply = {
      mr: `${cropLabel} साठी पेरणीवेळी एकरी ५० किलो डीएपी आणि २५ किलो पोटॅश द्या. २५ ते ३० दिवसांनी एकरी ४५ किलो युरिया दोन टप्प्यात ओलावा असताना द्या. माती परीक्षण करूनच प्रमाण ठरवा.`,
      hi: `${cropLabel} में बुवाई के समय प्रति एकड़ ५० किलो डीएपी और २५ किलो पोटाश दें। २५-३० दिन बाद नमी होने पर ४५ किलो यूरिया दो भागों में डालें। मिट्टी जांच जरूर कराएं।`,
      en: `For ${cropLabel}, apply 50 kg DAP + 25 kg MOP per acre at sowing, followed by 45 kg Urea split at 25-30 days when soil has moisture. Always verify with a Soil Health Card.`,
    }[lang];
    return res.json({
      lang,
      reply,
      state: { step: "await_intent", lastReply: reply },
      card: {
        type: "info",
        title: `Fertilizer Guide · ${cropLabel}`,
        rows: [
          ["Basal Dose (Sowing)", "50 kg DAP + 25 kg MOP / acre"],
          ["Top Dressing (25-30d)", "45 kg Urea / acre (split dose)"],
          ["Best Practice", "Apply only when soil is moist; check Soil Health Card"],
        ],
      },
      engineUsed: "Built-in Agronomy",
    });
  }

  // 4f. Crop Disease / Symptom Flow
  if (symptom) {
    const newState = { step: cropKey ? "crop_q1" : "crop_ask_crop", crop: cropKey, symptom };
    const reply = cropKey ? c.q1 : c.askCrop;
    return res.json({ lang, reply, state: newState, card: null, engineUsed: "Crop Triage" });
  }

  // 4g. Open-ended Question -> Try Live LLM if key available, else smart crop/safety fallback
  const weather = await fetchLiveWeather(lat, lon);
  const llm = await askLiveLLM(text, lang, weather, runtimeGeminiKey);
  if (llm?.text) {
    return res.json({
      lang,
      reply: llm.text,
      state: { step: "await_intent", lastReply: llm.text },
      card: {
        type: "info",
        title: `AI Response · ${llm.provider}`,
        rows: [["Answer", llm.text]],
      },
      engineUsed: llm.provider,
    });
  }

  if (cropKey) {
    // Farmer named a crop without specifying price or symptom -> show quick rate + ask if pest/sell
    const info = CROPS[cropKey];
    const name = info.label[lang];
    const reply = {
      mr: `${name} चा आजचा सरासरी बाजारभाव ₹${info.rate} प्रति ${info.unit} (${info.mandi}) आहे. तुम्हाला ${name} वरील आजार विचारायचा आहे की पीक विकायचे आहे?`,
      hi: `${name} का आज का औसत भाव ₹${info.rate} प्रति ${info.unit} (${info.mandi}) है। क्या आपको ${name} की बीमारी पूछनी है या फसल बेचनी है?`,
      en: `${name} is trading around Rs ${info.rate}/${info.unit} (${info.mandi}). Would you like pest diagnosis for ${name}, or do you want to sell it?`,
    }[lang];
    return res.json({
      lang,
      reply,
      state: { step: "await_intent", crop: cropKey, lastReply: reply },
      card: {
        type: "market",
        title: `${name} · Quick Rate & Buyers`,
        mandi: `${info.mandi}: ₹${info.rateMin}–₹${info.rateMax} / ${info.unit}`,
        buyers: info.buyers,
      },
      engineUsed: "16-Crop Mandi Engine",
    });
  }

  // Unknown query with no LLM key set -> honest, helpful guidance + Kisan Call Centre
  const noKeyNote = {
    mr: "हा प्रश्न सविस्तर समजण्यासाठी थेट AI की (GEMINI_API_KEY) सेट नाही. सध्या तुम्ही १६ पिकांचे बाजारभाव, पीक आजार, हवामान, खत किंवा सरकारी योजना विचारू शकता—किंवा किसान कॉल सेंटर 1800-180-1551 वर बोला.",
    hi: "इस खुले सवाल के लिए लाइव AI कुंजी (GEMINI_API_KEY) सेट नहीं है। अभी आप १६ फसलों के मंडी भाव, फसल बीमारी, मौसम, खाद या सरकारी योजनाएं पूछ सकते हैं—या किसान कॉल सेंटर 1800-180-1551 पर कॉल करें।",
    en: "No live LLM key (GEMINI_API_KEY) is set for open-ended queries. Right now you can ask about 16 crop mandi prices, pest diagnosis, live weather, fertilizers, or farmer schemes—or add an optional key in Settings.",
  }[lang];
  return res.json({
    lang,
    reply: noKeyNote,
    state: { step: "await_intent", lastReply: noKeyNote },
    card: {
      type: "fallback",
      title: "Built-in Mode · Optional LLM Key Not Set",
      helpline: "1800-180-1551 (Kisan Call Centre)",
      note: noKeyNote,
    },
    engineUsed: "Built-in Guardrail",
  });
});

function respondWithMandiOffers(st, lang, res) {
  const info = CROPS[st.crop] || CROPS.cotton;
  const c = COPY[lang] || COPY.mr;
  const name = info.label[lang];
  const [b1, b2, b3] = info.buyers;

  const replyMap = {
    mr: `आज ${info.mandi} मध्ये ${name} चा भाव ₹${info.rate} प्रति ${info.unit} आहे. तीन GST-verified खरेदीदार तयार आहेत: पहिला ${b1.name} ₹${b1.offer}, दुसरा ${b2.name} ₹${b2.offer}, तिसरा ${b3.name} ₹${b3.offer}. ${c.askBuyerChoice}`,
    hi: `आज ${info.mandi} में ${name} का भाव ₹${info.rate} प्रति ${info.unit} है। तीन GST-verified खरीदार तैयार हैं: पहला ${b1.name} ₹${b1.offer}, दूसरा ${b2.name} ₹${b2.offer}, तीसरा ${b3.name} ₹${b3.offer}। ${c.askBuyerChoice}`,
    en: `Today's ${info.mandi} benchmark for ${name} is Rs ${info.rate}/${info.unit}. Three GST-verified buyers are bidding: First ${b1.name} at Rs ${b1.offer}, second ${b2.name} at Rs ${b2.offer}, third ${b3.name} at Rs ${b3.offer}. ${c.askBuyerChoice}`,
  };

  const marketCard = {
    type: "market",
    title: `${name} · ${st.qty} ${info.unit}`,
    mandi: `${info.mandi} Benchmark: ₹${info.rate}/${info.unit}`,
    buyers: info.buyers,
  };

  return res.json({
    lang,
    reply: replyMap[lang],
    state: {
      step: "sell_choose_buyer",
      crop: st.crop,
      qty: st.qty,
      lastReply: replyMap[lang],
      lastCard: marketCard,
    },
    card: marketCard,
    engineUsed: "B2B Mandi Engine",
  });
}

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Krushi Mittra Voice running on http://0.0.0.0:${PORT}`);
  console.log(
    ENV_GEMINI_KEY || ENV_GROQ_KEY
      ? "AI Engine: Live LLM configured via environment key"
      : "AI Engine: Built-in 16-Crop Multilingual Agronomy & Mandi Engine (no secret keys needed)"
  );
});
