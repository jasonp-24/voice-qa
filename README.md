# Fish Audio Phrase QA

This project does two things:

1. Generates one Fish Audio TTS file per phrase using the `DK Soft` voice.
2. Serves a mobile-friendly web page that listens for speech, picks the closest saved phrase, and plays back the matching audio clip.

## Files

- `data/phrases.txt`: one phrase per line
- `data/manifest.json`: generated mapping between phrases and audio files
- `audio/`: downloaded MP3 files
- `app/`: static web app
- `scripts/generate-tts.mjs`: Fish Audio batch generator
- `scripts/serve.mjs`: simple local static server

## Setup

1. Copy `.env.example` to `.env`.
2. Add your Fish Audio API key to `.env`.
3. Replace the sample entries in `data/phrases.txt` with your real phrase list.

## Generate Audio

```bash
cd /Users/paulyang/Documents/Playground/fish-audio-qa
npm run generate
```

Notes:

- The generator searches Fish Audio for the public voice titled `DK Soft`.
- If you already know the exact model id, set `FISH_VOICE_ID` in `.env`.
- Use `npm run generate -- --force` to re-create files that already exist.

## Run The Web App

```bash
cd /Users/paulyang/Documents/Playground/fish-audio-qa
npm run serve
```

Then open [http://localhost:4173/app/](http://localhost:4173/app/).

## Mobile Notes

- The UI is responsive and works well on phones.
- Speech recognition depends on browser support. On unsupported browsers, users can type instead.
- Audio playback should be started from a user gesture for the best mobile compatibility.

## Build For Hosting

```bash
cd /Users/paulyang/Documents/Playground/fish-audio-qa
npm run build
```

This creates a publish-safe `dist/` folder containing only:

- `dist/app/`
- `dist/audio/`
- `dist/data/manifest.json`

Do not publish `.env`, `scripts/`, or any other project files.

After uploading `dist/` to a static host, open:

- `https://your-domain/app/`

## Deploy To Vercel

1. Run `npm run build`.
2. In Vercel, create a new project and import this folder or its git repo.
3. Set `Framework Preset` to `Other`.
4. Set `Build Command` to `npm run build`.
5. Set `Output Directory` to `dist`.
6. Deploy.

The generated site will work at:

- `https://your-vercel-domain/`
- `https://your-vercel-domain/app/`
