# Confluent Canal: Voltage Nexus

A 2D hydro-electrical strategy game built with **HTML5 Canvas**, **Vanilla JavaScript (ES Modules)**, and **Web Audio API** procedural synthesis.

Balance braided delta aqueducts, regulate twin-motor confluent-canal potentiometers using real-time voltage division, and survive timed EMP control locks and silted floodgate hazards across 5 progressively harder sectors.

---

## Gameplay Objective

Keep **Motor A**, **Motor B**, and all active **Canal Distribution Nodes** within their target voltage windows simultaneously until the **Nexus Lock-In** charge reaches **100%**, while preserving **System Integrity** above **0%** before the sector timer expires.

---

## Core Mechanics

- **Confluent-Canal Potentiometer Voltage Division**:
  Every potentiometer splits its incoming voltage across upper and lower canal branches in real time:
  - `Motor A / Upper Branch = Input Voltage × (Slider Position / 100)`
  - `Motor B / Lower Branch = Input Voltage × (1 - Slider Position / 100)`
- **Twin Motor System**:
  Motor A and Motor B respond instantaneously with animated turbine RPM, luminous status rings (`OPTIMAL`, `ADJUSTING`, `UNDERVOLT`, `OVERCHARGE`), midpoint markers, and live voltage delta readouts.
- **Telemetry & Accessibility**:
  Interactive Canvas hover tooltips, a clickable holographic node inspector, an intake surge oscilloscope preview, live projected star ratings in the HUD, dynamic Web Audio motor hum modulation, and a **High-Contrast & Colorblind Symbols** mode in Settings.
- **EMP Disruption Pulses**:
  Periodic electromagnetic pulses display a pre-strike targeting reticle before locking the **most recently used control**, forcing you to adapt using secondary potentiometers and junction switches.
- **Silted Floodgates & Bypass Routing**:
  Floodgates emit advance silt warnings before closing and visualize control links to their bypass switches. Routing voltage into a silted gate causes backpressure integrity damage unless you engage a **Bypass Switch** or divert flow through cross-canals.
- **Progression & Scoring**:
  Scores factor voltage accuracy, completion speed, control efficiency, and preserved integrity, awarding **1–3 Stars** and persisting unlocked levels, best scores, best times, and peak accuracy via `localStorage`.

---

## Controls

| Input | Action |
| --- | --- |
| **Mouse Drag** | Drag potentiometer wipers left/right |
| **Mouse Click** | Select nodes/controls or toggle junction & bypass switches |
| **1–4** | Quick-select Potentiometers `P1`–`P4` |
| **5–7** | Quick-toggle Switches `S1`–`S3` |
| **Arrow Up / Down** or **Tab** | Cycle active potentiometers and switches (or navigate menus) |
| **A / D** or **Arrow Left / Right** | Adjust selected potentiometer (hold **Shift** for fine 0.5% precision) |
| **Enter** | Toggle selected junction/bypass switch |
| **Space** | Pause / Resume gameplay |
| **Escape** | Pause game or return from sub-menus |
| **R** | Instant restart of current level |
| **M** | Mute / unmute audio |

---

## Sector (Level) Descriptions

1. **L1 — Canal Initiation (Tutorial)**: Single intake canal, one potentiometer (`P1`), stable `100V` input, and guided interactive steps.
2. **L2 — EMP Disruption (Moderate)**: Dual parallel conduits (`P1`, `P2`), Phase Shunt switch (`S1`), `120V` surging input, and periodic EMP control locks.
3. **L3 — Braided Aqueduct (Hard)**: Three interconnected canal nodes (`Alpha`, `Beta`, `Gamma`), `P1`–`P3`, confluence routing switches (`S1`, `S2`), and multi-node voltage targets.
4. **L4 — Silted Floodgate (Very Hard)**: Braided network with dynamic North/South silted floodgates, bypass switches (`S1`, `S2`), and faster EMP pulses.
5. **L5 — Voltage Nexus (Expert)**: Four potentiometers (`P1`–`P4`), three bypass switches (`S1`–`S3`), three cycling floodgates, surging `160V` grid load, rapid EMP strikes, and strict time pressure.

---

## Technologies Used

- **HTML5 Canvas** (1280×720 logical resolution, responsive 16:9 scaling)
- **CSS3** (Container-query responsive HUD, glassmorphic dark-navy & neon-cyan UI)
- **Vanilla JavaScript (ES6+ Modules)** (`game.js`, `physics.js`, `levels.js`, `controls.js`, `effects.js`, `ui.js`)
- **Web Audio API** (Original zero-dependency procedural sound synthesizer)
- **localStorage** (Persistent progression, stars, high scores, and settings)

---

## Project Structure

```text
confluent-canal-voltage-nexus/
├── .github/workflows/ci.yml
├── .gitignore
├── index.html
├── style.css
├── game.js
├── levels.js
├── physics.js
├── controls.js
├── effects.js
├── ui.js
├── package.json
├── README.md
├── tests/
│   └── physics.test.mjs
└── assets/
    ├── favicon.svg
    └── nexus-emblem.svg
```

---

## Automated Testing & CI

Run syntax validation and unit tests locally with Node.js (v18+):

```bash
npm run check
npm test
```

GitHub Actions automatically runs both checks on every push and pull request to `main` via `.github/workflows/ci.yml`.

---

## Installation & Running Locally

Because the game uses native ES Modules (`<script type="module">`), serve the directory over a local HTTP server rather than opening `index.html` via `file://`.

### Option 1: Python (Recommended)
```bash
cd confluent-canal-voltage-nexus
python -m http.server 8080
```
Then open: `http://localhost:8080`

### Option 2: Node.js (`npx serve`)
```bash
cd confluent-canal-voltage-nexus
npx serve -l 8080 .
```
Then open: `http://localhost:8080`

---

## Screenshots

*(Add gameplay screenshots here after capturing from your browser session, e.g. Main Menu, Level 3 Braided Aqueduct, and Level 5 Voltage Nexus Victory.)*

---

## GitHub Pages Deployment

1. Push the contents of `confluent-canal-voltage-nexus/` to the root (or `docs/`) of a GitHub repository.
2. In your GitHub repository, go to **Settings → Pages**.
3. Under **Build and deployment**, select **Deploy from a branch**.
4. Choose your `main` branch and `/ (root)` folder, then click **Save**.
5. GitHub Pages will publish the live game at `https://<your-username>.github.io/<repo-name>/`.
