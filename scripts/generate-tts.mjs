import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";

const projectRoot = path.resolve(import.meta.dirname, "..");
const dataDir = path.join(projectRoot, "data");
const audioDir = path.join(projectRoot, "audio");
const phrasesPath = path.join(dataDir, "phrases.txt");
const manifestPath = path.join(dataDir, "manifest.json");
const envPath = path.join(projectRoot, ".env");

const args = new Set(process.argv.slice(2));
const force = args.has("--force");

async function ensureDirectory(dirPath) {
  await fs.mkdir(dirPath, { recursive: true });
}

async function loadDotEnv(filePath) {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eqIndex = trimmed.indexOf("=");
      if (eqIndex < 0) continue;
      const key = trimmed.slice(0, eqIndex).trim();
      const value = trimmed.slice(eqIndex + 1).trim().replace(/^['"]|['"]$/g, "");
      if (!process.env[key]) {
        process.env[key] = value;
      }
    }
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

function slugify(text, index) {
  const slug = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${String(index + 1).padStart(3, "0")}-${slug || "phrase"}`;
}

function uniquePhrases(lines) {
  const seen = new Set();
  const results = [];
  for (const line of lines) {
    const value = line.trim();
    if (!value) continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    results.push(value);
  }
  return results;
}

async function readPhrases() {
  const raw = await fs.readFile(phrasesPath, "utf8");
  return uniquePhrases(raw.split(/\r?\n/));
}

async function fishFetch(url, options = {}) {
  const response = await fetch(url, options);
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Fish Audio request failed (${response.status}): ${body}`);
  }
  return response;
}

async function resolveVoice(apiKey) {
  if (process.env.FISH_VOICE_ID) {
    return { _id: process.env.FISH_VOICE_ID, title: "DK Soft" };
  }

  const query = new URL("https://api.fish.audio/model");
  query.searchParams.set("title", "DK Soft");
  query.searchParams.set("page_size", "25");

  const response = await fishFetch(query, {
    headers: {
      Authorization: `Bearer ${apiKey}`
    }
  });

  const payload = await response.json();
  const exactMatch = (payload.items || []).find((item) => {
    return String(item.title || "").trim().toLowerCase() === "dk soft";
  });

  if (!exactMatch) {
    const available = (payload.items || []).map((item) => item.title).filter(Boolean).join(", ");
    throw new Error(
      `Could not resolve the "DK Soft" voice automatically.${available ? ` Matches returned: ${available}` : ""}`
    );
  }

  return exactMatch;
}

async function generateAudioForPhrase(apiKey, voiceId, phrase, outputPath) {
  const response = await fishFetch("https://api.fish.audio/v1/tts", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      model: "s2-pro"
    },
    body: JSON.stringify({
      text: phrase,
      reference_id: voiceId,
      format: "mp3",
      latency: "normal",
      normalize: true,
      chunk_length: 200,
      mp3_bitrate: 128,
      prosody: {
        speed: 1,
        volume: 0,
        normalize_loudness: true
      }
    })
  });

  const arrayBuffer = await response.arrayBuffer();
  await fs.writeFile(outputPath, Buffer.from(arrayBuffer));
}

async function main() {
  await loadDotEnv(envPath);
  await ensureDirectory(audioDir);

  const apiKey = process.env.FISH_API_KEY;
  if (!apiKey) {
    throw new Error(`Missing FISH_API_KEY. Add it to ${envPath} or export it in your shell.`);
  }

  const phrases = await readPhrases();
  if (phrases.length === 0) {
    throw new Error(`No phrases found in ${phrasesPath}. Add one phrase per line.`);
  }

  console.log(`Loaded ${phrases.length} phrase(s). Resolving "DK Soft"...`);
  const voice = await resolveVoice(apiKey);
  console.log(`Using voice "${voice.title}" (${voice._id}).`);

  const manifest = {
    generatedAt: new Date().toISOString(),
    voice: {
      title: voice.title,
      id: voice._id
    },
    phrases: []
  };

  for (const [index, phrase] of phrases.entries()) {
    const baseName = slugify(phrase, index);
    const fileName = `${baseName}.mp3`;
    const outputPath = path.join(audioDir, fileName);
    const relativePath = `../audio/${fileName}`;

    if (!force) {
      try {
        await fs.access(outputPath);
        console.log(`Skipping existing file for: ${phrase}`);
        manifest.phrases.push({
          id: baseName,
          text: phrase,
          file: relativePath
        });
        continue;
      } catch {
        // Continue with generation.
      }
    }

    console.log(`Generating ${index + 1}/${phrases.length}: ${phrase}`);
    await generateAudioForPhrase(apiKey, voice._id, phrase, outputPath);
    manifest.phrases.push({
      id: baseName,
      text: phrase,
      file: relativePath
    });
  }

  await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2));
  console.log(`Saved manifest to ${manifestPath}`);
  console.log(`Saved audio files in ${audioDir}`);
}

main().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
