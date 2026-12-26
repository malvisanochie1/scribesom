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
- **Works while you are away.** The server writes the note, so the app can be closed. With no connection, or at a free limit, teachings wait and continue by themselves.
- **One team, one list.** Admins add people with a one-time code. Everyone sees the same teachings, and two people can never overwrite each other's edits.

## How it works

1. Press record when the teaching starts, or upload a recording.
2. Press stop. The recording is saved on the phone and sent to the team's server.
3. The server turns the teaching into text in ten-minute parts.
4. The note is written from the full text, then checked against the King James Bible and the recording.
5. The team reads it, settles the marked places and approves it.
6. The note is shared as PDF or Word.

## Tech stack

| Layer         | Technology                                              |
| ------------- | ------------------------------------------------------- |
| App           | Expo SDK 58, React Native, TypeScript                   |
| Navigation    | Expo Router                                             |
| Styling       | NativeWind, Tailwind CSS                                |
| Animation     | Reanimated                                              |
| State         | Zustand, files on the device                            |
| Server        | Supabase: Postgres, Storage, Edge Functions             |
| Sign-in       | One-time codes, sessions in the phone's encrypted store |
| Speech        | Whisper on Groq, with Gemini as backup                  |
| Writing       | Gemini, with GPT-OSS on Groq as backup                  |
| Scripture     | King James Version, stored in the app                   |
| Build, update | GitHub Actions, EAS Build, EAS Update                   |

## Project structure

```text
scribesom/
  frontend/
    src/app/           Screens
    src/components/    Shared interface, layout and motion
    src/features/
      audio/           Reads and cuts recordings without re-encoding
      recording/       Microphone, mixer and uploads
      teachings/       Saved teachings, sending and syncing
      notes/           Reading, checking and editing a note
      export/          PDF and Word documents
      team/            Members, codes and problems
      auth/            Sessions
  backend/
    migrations/        Tables, access rules and the job queue
    src/functions/     The two server functions: team and note-writer
    src/notes/         Listening, writing and checking
    scripts/           Deployment and live checks
  shared/              Note format, Bible lookup and the King James text
  .github/workflows/   Checks, builds, deployment and updates
```

## Getting started

You need Node.js 22 and, for the tests, FFmpeg.

```bash
cd frontend
npm install
npm start
```

The app talks to the server named in `frontend/src/config/server.ts`. To run the checks, in `frontend` or `backend`:

```bash
npm run typecheck
npm test
```

## Build and release

| Workflow          | What it does                                                   |
| ----------------- | -------------------------------------------------------------- |
| Build Android APK | Builds an installable APK and prints its link                  |
| Publish update    | Sends each change on `main` to installed apps                  |
| Service check     | Confirms the repository's keys still work                      |
| Deploy server     | Applies migrations and deploys the server functions            |
| Server check      | Uses the live server like a team would, then cleans up         |
| Android check     | Drives an APK on an Android emulator from recording to sharing |

Changes to native code need a new `version` in `frontend/app.json` and a new APK. Everything else arrives as an update.

## Configuration

| Name                    | Where             | Purpose                                           |
| ----------------------- | ----------------- | ------------------------------------------------- |
| `EXPO_TOKEN`            | Repository secret | Builds and updates                                |
| `SUPABASE_ACCESS_TOKEN` | Repository secret | Deploys the server                                |
| `OWNER_CODE`            | Repository secret | The owner's first sign-in, at least 12 characters |
| `GROQ_API_KEY`          | Repository secret | Speech to text, used by the server                |
| `GEMINI_API_KEY`        | Repository secret | Writing and checking, used by the server          |

## License

Copyright 2026 Scribesom. All rights reserved. The King James text is in the public domain in most countries.
