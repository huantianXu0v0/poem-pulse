<p align="center">
<a href="./README.md"><img src="https://img.shields.io/badge/%E4%B8%AD%E6%96%87-CN-64748b?style=flat-square&labelColor=111827" alt="中文"></a>
<a href="./README-en.md"><img src="https://img.shields.io/badge/English-EN-16a34a?style=flat-square&labelColor=111827" alt="English"></a>
</p>

<h1 align="center">Poempulse · Recite Poems Aloud</h1>

<p align="center">
<img src="https://img.shields.io/badge/React-18-61dafb?style=flat-square&labelColor=111827" alt="React 18">
<img src="https://img.shields.io/badge/TypeScript-3178c6?style=flat-square" alt="TypeScript">
<img src="https://img.shields.io/badge/Vite-5-646cff?style=flat-square&labelColor=111827" alt="Vite 5">
<img src="https://img.shields.io/badge/React%20Router-6%20HashRouter-ca4245?style=flat-square&labelColor=111827" alt="React Router 6 (HashRouter)">
<img src="https://img.shields.io/badge/SSECP-Alibaba%20Cloud%20Recitation%20Assessment-f59e0b?style=flat-square&labelColor=111827" alt="Alibaba Cloud SSECP Chinese Recitation Assessment">
<img src="https://img.shields.io/badge/Web%20Speech%20API-7c3aed?style=flat-square" alt="Web Speech API">
<img src="https://img.shields.io/badge/Vitest-6da3ce?style=flat-square" alt="Vitest">
</p>

<p align="center">
<a href="https://sequence-jawed-emit.ngrok-free.dev"><img src="https://img.shields.io/badge/Live%20Demo-ngrok--free.dev-2563eb?style=flat-square&labelColor=111827" alt="Live Demo"></a>
</p>

<p align="center">Live demo: <a href="https://sequence-jawed-emit.ngrok-free.dev">https://sequence-jawed-emit.ngrok-free.dev</a></p>

<table align="center" style="border: none; border-collapse: collapse;">
  <tr>
    <td align="center" style="border: none;"><img src="docs/screenshots/mobile-home.jpg" alt="Poempulse mobile home" width="200"></td>
    <td align="center" style="border: none;"><img src="docs/screenshots/mobile-library.jpg" alt="Poempulse mobile poem library" width="200"></td>
    <td align="center" style="border: none;"><img src="docs/screenshots/web-home.png" alt="Poempulse web version" width="480"></td>
  </tr>
  <tr>
    <td colspan="2" align="center" style="border: none;"><b>Mobile</b></td>
    <td align="center" style="border: none;"><b>Web</b></td>
  </tr>
</table>

## Background

When young children memorize poems by reciting, the real learning process is often a black box: parents can hardly see whether the reading was fluent, where the child got stuck, or whether lines were skipped or hints were used repeatedly. Simply repeating after the text and rote memorization is also inefficient. Poempulse aims to solve two problems: "the process is invisible, and the result is hard to judge":

- **Scientific memory methods**: Pair scene illustrations with the poem text, combining images and words to stimulate multiple memory cues; more memorization strategies (such as spaced repetition, review curves, and multi-sensory reinforcement) will be added in future versions.
- **Process visualization**: Recognize the child's reading character by character, and show "where they are, which characters were misread, which hints were used, and whether a line was skipped" on screen in real time.
- **Behavior and outcome quantification**: Record behavior markers such as misreads, hint usage, and skips, and provide an overall score along with sub-scores for intonation, completeness, and fluency — making learning behaviors traceable and outcomes measurable.

## Getting Started

Requires Node.js 18+.

1. Install dependencies:

   ```bash
   npm install
   ```

2. Configure SSECP: copy `.env.example` to `.env.local`, and fill in `SSECP_APP_ID` and `SSECP_APP_SECRET`.

3. Start the dev server:

   ```bash
   npm run dev
   ```

   Open the address shown in the terminal, which defaults to `http://localhost:5173`.


> Use `npm run build` for a production build. The SSECP authorization endpoint is provided locally by a Vite server plugin; for production deployment, deploy the same signing logic on your own server.

## Recitation Recognition Flow

### 1. Start and character-by-character recognition

- Select a poem on the home page → preview page → enter full-text recitation → tap "Start".
- Wait a moment after tapping "Start": the page shows "Preparing the microphone, please wait". Start speaking once the bottom text changes to "Listening to your recitation"; audio is not captured during preparation.
- After microphone permission is granted, SSECP recognizes the current line in real time: read characters fill into the boxes one by one, unconfirmed positions stay blank, and the correct text is not shown in advance.
- A character is filled in and kept only after it is recognized stably and continuously, avoiding flicker or rollback caused by short-term fluctuations in the engine result.

### 2. What counts as correct, and how to advance to the next line

- A line passes only when **all reference characters have been confirmed and recognized**.
- After passing, it automatically advances to the next line; once the whole poem passes, recording stops automatically and the result is generated.
- A low score only shows a small yellow dot on the character box as a pronunciation reminder; it does not block passing, nor is it counted as a missed or misread character.

### 3. What counts as a mistake, and when the current line fails

- While some characters in the current line are still unconfirmed, any of the following triggers one error feedback:
  - Speaking for 2 seconds without any new character being confirmed;
  - Pausing for 2 seconds after speaking while the line is still incomplete.
- The feedback makes the corresponding character box shake slightly and turn red for about 0.6 seconds before recovering; no popup, no microphone shutdown, and no automatic advance to the next line.
- The child can keep retrying within the same recording session. The error is retained: even if they later read it correctly, the line is still marked as "previously misread" and does not count toward independent mastery this time.
- If the child does not pause at all and corrects it themselves within 2 seconds, SSECP's final result will not keep that misread (the API returns only reference-character scores, not a speech transcript).

### 4. Hints

- Tapping "Give me a hint" pauses the recording, and three small icons appear beside the button: "First character / Image / Voice"; after selecting, the option box stays visible and can be switched at any time.
- First character: the central text becomes "First-character hint: x" (x in bold);
- Image: the central text becomes "Image hint: xxx";
- Voice: a small speaker button appears in the center; tap it to play the voice hint.
- After all three hints have been used on the same line, if the next line has not been reached after 4.5 seconds, a "Show full line" text link appears in the center; tapping it shows the complete line in the same place.
- Tapping "Continue" collapses the hints and restarts recording from the current line.

### 5. Silence, skip, and finish

- No sound for 6 seconds: only a gentle message is shown on the page, and recording continues.
- No sound for 10 seconds: the current recording segment is paused automatically, the microphone is released, and progress is kept; tap "Continue" to resume from the start of the current line.
- "Skip this line": ends the current recording segment; tap "Continue" to advance to the next line; the line keeps a skip marker.
- Once the whole poem passes or is skipped, the result is generated: the original overall score is kept, and SSECP sub-scores for intonation / completeness / fluency are shown.
- The result page keeps per-line markers of "previously misread / hint used / skipped"; if any of these markers appear this time, the line does not count as "mastered", and it is also written into the practice log.
