const state = {
  manifest: null,
  bestMatch: null,
  pendingAutoplay: false,
  recognition: null,
  isListening: false
};

const elements = {
  libraryCount: document.querySelector("#libraryCount"),
  listenButton: document.querySelector("#listenButton"),
  manualInput: document.querySelector("#manualInput"),
  matchButton: document.querySelector("#matchButton"),
  matchedPhrase: document.querySelector("#matchedPhrase"),
  matchedReason: document.querySelector("#matchedReason"),
  phraseList: document.querySelector("#phraseList"),
  playButton: document.querySelector("#playButton"),
  player: document.querySelector("#player"),
  scorePill: document.querySelector("#scorePill"),
  status: document.querySelector("#status"),
  stopButton: document.querySelector("#stopButton")
};

const STOP_WORDS = new Set([
  "a",
  "about",
  "am",
  "an",
  "are",
  "do",
  "for",
  "how",
  "i",
  "is",
  "me",
  "my",
  "please",
  "tell",
  "the",
  "to",
  "what",
  "whats",
  "who",
  "you",
  "your"
]);

function stripStageDirections(value) {
  return value.replace(/\[[^\]]+\]/g, " ");
}

function normalizeText(value) {
  return stripStageDirections(value)
    .replace(/'/g, "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w\s]|_/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenize(value) {
  return normalizeText(value).split(" ").filter(Boolean);
}

function bigrams(value) {
  const text = ` ${normalizeText(value)} `;
  const grams = [];
  for (let index = 0; index < text.length - 1; index += 1) {
    grams.push(text.slice(index, index + 2));
  }
  return grams;
}

function diceCoefficient(left, right) {
  const leftBigrams = bigrams(left);
  const rightBigrams = bigrams(right);
  if (!leftBigrams.length || !rightBigrams.length) return 0;

  const counts = new Map();
  for (const gram of leftBigrams) {
    counts.set(gram, (counts.get(gram) || 0) + 1);
  }

  let overlap = 0;
  for (const gram of rightBigrams) {
    const count = counts.get(gram) || 0;
    if (count > 0) {
      overlap += 1;
      counts.set(gram, count - 1);
    }
  }

  return (2 * overlap) / (leftBigrams.length + rightBigrams.length);
}

function overlapScore(input, candidate) {
  const left = tokenize(input);
  const right = tokenize(candidate);
  if (!left.length || !right.length) return 0;

  const leftSet = new Set(left);
  const rightSet = new Set(right);
  let shared = 0;
  for (const token of leftSet) {
    if (rightSet.has(token)) shared += 1;
  }
  return shared / Math.max(leftSet.size, rightSet.size);
}

function keywordScore(input, candidate) {
  const left = tokenize(input).filter((token) => !STOP_WORDS.has(token));
  const right = tokenize(candidate).filter((token) => !STOP_WORDS.has(token));
  if (!left.length || !right.length) return 0;

  const leftSet = new Set(left);
  const rightSet = new Set(right);
  let shared = 0;
  for (const token of leftSet) {
    if (rightSet.has(token)) shared += 1;
  }

  return shared / Math.max(1, Math.min(leftSet.size, rightSet.size));
}

function buildIntentVariants(text) {
  const normalized = normalizeText(text);
  const variants = new Set([normalized]);

  if (/\bmy name is\b/.test(normalized)) {
    variants.add("what is your name");
    variants.add("whats your name");
    variants.add("who are you");
    variants.add("tell me your name");
    variants.add("your name");
    variants.add("name");
  }

  if (/\b\d+\s+years?\s+old\b/.test(normalized)) {
    variants.add("how old are you");
    variants.add("what is your age");
    variants.add("whats your age");
    variants.add("your age");
    variants.add("age");
  }

  if (/\bhow are you\b/.test(normalized)) {
    variants.add("hi");
    variants.add("hello");
    variants.add("how are you");
    variants.add("how are things");
  }

  if (/\bwhat is yours\b/.test(normalized)) {
    variants.add("what is your name");
    variants.add("whats your name");
    variants.add("and yours");
    variants.add("how about you");
  }

  return [...variants];
}

function bestVariantScore(input, variants) {
  let best = 0;
  for (const variant of variants) {
    let score = 0;

    if (variant.includes(input) || input.includes(variant)) {
      score += 0.35;
    }

    score += overlapScore(input, variant) * 0.2;
    score += keywordScore(input, variant) * 0.3;
    score += diceCoefficient(input, variant) * 0.15;
    best = Math.max(best, Math.min(score, 0.999));
  }
  return best;
}

function scoreCandidate(input, candidate) {
  const inputNorm = normalizeText(input);
  if (!inputNorm) return 0;

  const variants = buildIntentVariants(candidate.text);
  if (variants.includes(inputNorm)) return 1;
  return bestVariantScore(inputNorm, variants);
}

function updateStatus(message) {
  elements.status.textContent = message;
}

function highlightMatch(matchId) {
  for (const item of elements.phraseList.querySelectorAll("li")) {
    item.classList.toggle("active", item.dataset.id === matchId);
  }
}

async function playCurrentMatch() {
  if (!state.bestMatch) return false;

  try {
    elements.player.currentTime = 0;
    await elements.player.play();
    updateStatus(`Playing: "${state.bestMatch.text}"`);
    return true;
  } catch (error) {
    updateStatus(`Match found, but playback needs a tap: ${error.message}`);
    return false;
  }
}

function renderPhraseLibrary(phrases) {
  elements.phraseList.innerHTML = "";
  const fragment = document.createDocumentFragment();

  for (const phrase of phrases) {
    const item = document.createElement("li");
    item.dataset.id = phrase.id;
    item.textContent = phrase.text;
    fragment.append(item);
  }

  elements.phraseList.append(fragment);
  elements.libraryCount.textContent = `${phrases.length} loaded`;
}

function applyMatch(match) {
  state.bestMatch = match;
  elements.matchedPhrase.textContent = match.text;
  elements.matchedReason.textContent = `Confidence ${(match.score * 100).toFixed(1)}%. Transcript matched against the saved phrase library and selected the highest scoring answer.`;
  elements.scorePill.textContent = `${(match.score * 100).toFixed(1)}% confidence`;
  elements.player.src = match.file;
  elements.playButton.disabled = false;
  highlightMatch(match.id);
  updateStatus(`Matched: "${match.text}"`);

  if (state.pendingAutoplay) {
    state.pendingAutoplay = false;
    void playCurrentMatch();
  }
}

function findBestMatch(input) {
  if (!state.manifest?.phrases?.length) return null;
  const scored = state.manifest.phrases
    .map((phrase) => ({
      ...phrase,
      score: scoreCandidate(input, phrase)
    }))
    .sort((left, right) => right.score - left.score);

  return scored[0] || null;
}

function handleMatchRequest() {
  const input = elements.manualInput.value.trim();
  if (!input) {
    updateStatus("Add a spoken or typed question first.");
    state.pendingAutoplay = false;
    return;
  }

  const match = findBestMatch(input);
  if (!match || match.score < 0.2) {
    elements.matchedPhrase.textContent = "No confident match";
    elements.matchedReason.textContent = "Try a clearer phrase, or expand the saved phrase list so matching has better coverage.";
    elements.scorePill.textContent = "Below threshold";
    elements.playButton.disabled = true;
    elements.player.removeAttribute("src");
    highlightMatch(null);
    state.pendingAutoplay = false;
    updateStatus("No strong match found.");
    return;
  }

  applyMatch(match);
}

function buildRecognition() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    updateStatus("Speech recognition is not available in this browser. Type into the box instead.");
    elements.listenButton.disabled = true;
    return null;
  }

  const recognition = new SpeechRecognition();
  recognition.lang = "en-US";
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;

  recognition.onstart = () => {
    state.isListening = true;
    elements.listenButton.disabled = true;
    elements.stopButton.disabled = false;
    updateStatus("Listening… speak your question.");
  };

  recognition.onresult = (event) => {
    const transcript = Array.from(event.results)
      .map((result) => result[0]?.transcript || "")
      .join(" ")
      .trim();

    elements.manualInput.value = transcript;
    if (event.results[event.results.length - 1]?.isFinal) {
      state.pendingAutoplay = true;
      handleMatchRequest();
    }
  };

  recognition.onerror = (event) => {
    updateStatus(`Speech recognition error: ${event.error}`);
  };

  recognition.onend = () => {
    state.isListening = false;
    elements.listenButton.disabled = false;
    elements.stopButton.disabled = true;
  };

  return recognition;
}

async function loadManifest() {
  const response = await fetch("../data/manifest.json", { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`Could not load manifest (${response.status}).`);
  }

  return response.json();
}

elements.listenButton.addEventListener("click", () => {
  if (!state.recognition || state.isListening) return;
  state.recognition.start();
});

elements.stopButton.addEventListener("click", () => {
  if (!state.recognition || !state.isListening) return;
  state.recognition.stop();
});

elements.matchButton.addEventListener("click", handleMatchRequest);

elements.playButton.addEventListener("click", async () => {
  await playCurrentMatch();
});

async function init() {
  try {
    state.manifest = await loadManifest();
    renderPhraseLibrary(state.manifest.phrases || []);
    updateStatus(
      state.manifest.phrases?.length
        ? `Loaded ${state.manifest.phrases.length} phrase(s) from the Fish Audio manifest.`
        : "The manifest is empty. Run the generation script after updating data/phrases.txt."
    );
  } catch (error) {
    updateStatus(error.message);
  }

  state.recognition = buildRecognition();
}

init();
