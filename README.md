<div align="center">
  <img src="docs/icon.png" width="96" alt="Scribesom icon" />
  <h1>Scribesom</h1>
  <p>Every teaching, written down.</p>
  <p>
    <img src="https://img.shields.io/badge/platform-Android-7A1F2E" alt="Platform: Android" />
    <img src="https://img.shields.io/badge/Expo-SDK%2058-7A1F2E" alt="Expo SDK 58" />
    <img src="https://img.shields.io/badge/version-1.0.0-7A1F2E" alt="Version 1.0.0" />
  </p>
</div>

<table align="center">
  <tr>
    <td align="center"><img src="docs/screenshots/recording.png" width="200" alt="Recording a teaching" /></td>
    <td align="center"><img src="docs/screenshots/preparing.png" width="200" alt="The note being prepared" /></td>
    <td align="center"><img src="docs/screenshots/note.png" width="200" alt="A finished teaching note" /></td>
    <td align="center"><img src="docs/screenshots/review.png" width="200" alt="Places marked for checking" /></td>
  </tr>
  <tr>
    <td align="center">Record</td>
    <td align="center">Prepare</td>
    <td align="center">Read</td>
    <td align="center">Check</td>
  </tr>
</table>

## About

Scribesom is the secretary of a church's media team. It records a teaching and turns it into a clear, concise teaching note: every scripture, what was taught from it, the key lessons, and the questions that were asked.

## Features

- **Records anywhere.** No internet needed. Works with the phone's microphone or a cable from the sound mixer.
- **Never loses a teaching.** Audio is written to the phone as it is spoken, so a crash or a dead battery keeps everything up to that moment.
- **Takes old recordings.** Upload MP3, M4A, WAV or MP4 files and they go through the same steps.
- **Three checks on every note.** The note is written from the whole teaching, each reference is looked up in the King James Bible, and the result is compared with what was said.
- **Shows its doubts.** Uncertain places are marked, with a suggested correction and the exact moment to listen to.
- **Leaves the last word to people.** Everything can be edited, and nothing is shared before it is approved.
- **PDF and Word.** Share to Google Drive, WhatsApp or anywhere else on the phone.
- **Patient.** With no connection, or when a free limit is reached, teachings wait in line and continue from where they stopped.

## How it works

1. Press record when the teaching starts, or upload a recording.
2. Press stop. The recording is saved and joins the line.
3. The teaching is turned into text in ten-minute parts.
4. The note is written from the full text, then checked against the King James Bible and the recording.
5. The team reads it, settles the marked places and approves it.
6. The note is shared as PDF or Word.

## Tech stack

| Layer         | Technology                             |
| ------------- | -------------------------------------- |
| App           | Expo SDK 58, React Native, TypeScript  |
| Navigation    | Expo Router                            |
| Styling       | NativeWind, Tailwind CSS               |
| Animation     | Reanimated                             |
| State         | Zustand, files on the device           |
| Speech        | Whisper on Groq, with Gemini as backup |
| Writing       | Gemini, with GPT-OSS on Groq as backup |
| Scripture     | King James Version, stored in the app  |
| Build, update | GitHub Actions, EAS Build, EAS Update  |

## Project structure

```text
scribesom/
  frontend/
    assets/            Icons and the King James text
    src/app/           Screens
    src/components/    Shared interface, layout and motion
    src/config/        Brand, services and accounts
    src/features/
      audio/           Reads and cuts recordings without re-encoding
      recording/       Microphone, mixer and uploads
      notes/           Writing, checking, editing and the queue
      scripture/       References and verse lookup
      export/          PDF and Word documents
      teachings/       Saved teachings
      settings/        Church details and keys
      auth/            Team sign-in, off until configured
    src/lib/           Files, formatting and diagnostics
  .github/workflows/   Checks, builds and updates
```

## Getting started

You need Node.js 22 and, for the tests, FFmpeg.

```bash
cd frontend
npm install
cp .env.example .env
npm start
```

Add a free [Groq key](https://console.groq.com/keys) and [Gemini key](https://aistudio.google.com/apikey) inside the app, under Settings, Keys. They are kept in the phone's encrypted store.

```bash
npm run typecheck
npm run lint
npm test
```

## Build and release

| Workflow          | What it does                                                   |
| ----------------- | -------------------------------------------------------------- |
| Build Android APK | Builds an installable APK and prints its link                  |
| Publish update    | Sends each change on `main` to installed apps                  |
| Service check     | Confirms the repository's keys still work                      |
| Note check        | Prepares a real note from a public domain recording            |
| Android check     | Drives an APK on an Android emulator from recording to sharing |

Changes to native code need a new `version` in `frontend/app.json` and a new APK. Everything else arrives as an update.

## Configuration

| Name                       | Where             | Purpose                          |
| -------------------------- | ----------------- | -------------------------------- |
| `EXPO_TOKEN`               | Repository secret | Builds and updates               |
| `GROQ_API_KEY`             | Repository secret | Service check and Note check     |
| `GEMINI_API_KEY`           | Repository secret | Service check and Note check     |
| `EXPO_PUBLIC_SUPABASE_URL` | Variable          | Turns on team sign-in, optional  |
| `EXPO_PUBLIC_SUPABASE_KEY` | Variable          | Public key for sign-in, optional |

## License

Copyright 2026 Scribesom. All rights reserved. The King James text is in the public domain in most countries.
