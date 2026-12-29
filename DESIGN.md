# Design "Ballwechsel" for BVM Liga

## The idea

Every match in badminton is a rally over one net. This design shows every match from the side line: home on the left, guest on the right, the net in the middle. There are no boxes around content — the open cool-air page is the hall, and the floor line and net line hold everything in place. A reader knows the state and weight of a match before reading a single word.

### What each form of the flight curve means (`src/design/Flight.tsx`, `src/design/matchView.ts`)

| Drawing | Meaning |
| --- | --- |
| Solid arc over the net with shuttle on the floor | Played match. Starts at the winner; the larger the win, the deeper it lands in the opponent's half (crimson = BVM won, steel blue = opponent won). |
| Solid arc ending with shuttle on the net cord | Draw (e.g. 4:4), in ink. |
| Arc ending in the air with a yellow shuttle | Live match: a captain tapped "Live", or it is the day of the match and one game has a result. Solid when a score is known, dotted while still 0:0. A new point sends the shuttle once over the net. |
| Dotted start arc from a hollow ring before the net | Coming match or postponed match ("Verlegt"). |
| Solid arc to the net, dotted behind it (muted) | Time is over, result still missing ("Offen", score `– : –`) or not complete (the score so far). |
| Hollow ring on the floor, no arc | Walkover ("Kampflos"): won without playing a point. |
| Dashed floor line, no net, no flight | Cancelled match ("Abgesagt"); empty team circles. |
| Several arcs over one net (`ResultCourt`, `SeasonRally`, `RallySpark`) | All 6 or 8 games of one match, or all matches of a team's season (wins rise above the net cord, losses drop below). |

## Colours (`src/index.css`)

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--air`, `--air-deep` | `#e6edf4`, `#d6e1ec` | `#0f1a33`, `#1a2848` | Page background ("cool air"); quiet bands, tracks, notices |
| `--surface` | `#ffffff` | `#22335a` | Only interactive elements (buttons, inputs, active pads, own table row) |
| `--ink`, `--ink-soft` | `#0c1a36`, `#465876` | `#eaf1fa`, `#aabad3` | Primary text, 2 px net line, primary button; secondary text |
| `--line`, `--edge` | `#a3b5c8`, `#6b809c` | `#465a85`, `#7d93ba` | Floor lines and thin dividers (no text); borders of fields |
| `--bvm` | `#930404` | `#ff8b80` | Flights and wins of 1. BV Mülheim, errors and destructive actions |
| `--opponent` | `#1d6496` | `#7dbbe8` | Flights and wins of the opponent, focus outlines, positive confirmations |
| `--warn` | `#8c5200` | `#f0b849` | Rule hints and caution notes (amber bar and icon) |
| `--live`, `--on-live` | `#ffd23f`, `#0c1a36` | `#ffd23f`, `#0c1a36` | Yellow nylon shuttle: exclusively for "Live" |
| `--disc` | `#ffffff` | `#f6f9fc` | Round plate behind club crests so crests never lose corners or contrast |
| `--scrim` | `rgb(12 26 54 / 0.5)` | `rgb(4 9 22 / 0.66)` | Backdrop behind dialogs and full-screen sheets |

## Type (`src/design/fonts/archivo-bvm.woff2`, 60.1 kB gzip)

One variable family for everything: `Archivo BVM` (weight 250–700, width 75%–118%, Latin characters). A metric-matched system fallback (`Archivo Ersatz`, scaled Arial / Roboto / Helvetica Neue) keeps line heights stable before the web font arrives and avoids overflow when the font cannot load.

- Display headlines (`.bw-display`): `clamp(2.3rem, 1.65rem + 2.9vw, 3.6rem)`, weight 680, width 116%. Spielplan uses a compact header (`.bw-sp-h1`) on phones so two matches appear immediately below it.
- Section titles (`.bw-title`): `1.5rem`, weight 660, width 108%.
- Scores (`.bw-score`): winning figure in weight 700, losing figure in weight 300–350. Walkover sets (`21:0 21:0`) stay in the light weight without bolding either side, paired with the word `Kampflos`.
- All numbers use equal-width digits (`font-variant-numeric: tabular-nums`).
- Team and player names are never cut with "…". Long names narrow slightly (`.bw-fit`, width 84%) and wrap cleanly with `overflow-wrap: break-word; hyphens: auto; hyphenate-limit-chars: 9`. Very long unbroken strings wrap with `overflow-wrap: anywhere` inside `min-width: 0` flex/grid tracks.

## Space and lines

- Page width: max `72rem` (`1152 px`), horizontal margin `1rem` (`16 px`) on phones, `2rem` (`32 px`) from `48rem` (`768 px`), and `0.75rem` (`12 px`) below `20rem` (`320 px`).
- Vertical section distance: `3.25rem` on phones, `4.5rem` from `48rem`.
- The net line is always `2px solid var(--ink)` (header bottom on desktop, bottom nav top on phones, tab bars, day headings, vertical axis through match rows and tables). Active navigation and tab items sit on a half-cork semicircle on that net cord.
- Every interactive control meets at least `44 × 44 px` (`2.75rem`), and primary buttons `48 px` (`3rem`). One exception: on screens below `308 px` a day of the calendar is `40 px` wide and `68 px` high, so all seven days stay visible.
- Every page fits from `280 px` width without horizontal page scrolling. Below `340 px`, the team overview drops the season sparkline column and its heading so names never collide.

## Layout rules

```
Phone (<= 959 px)                      Desktop (>= 960 px)
 [Logo] BVM Liga   2026/27  [Theme]     [Logo] BVM Liga  Teams Live Spielplan Feedback   2026/27 [Theme] [Kapitän]
                                        ============================================================================
 Heading / Tabs on 2 px net cord        Heading                                          [Primary action]
 ----------------------------------     Tabs on 2 px net cord
 Open flight curves on cool air         ----------------------------------------------------------------------------
 (no card boxes; white = clickable)     Two balanced editorial columns (<= 300 px height difference)
 ==================================
 [Teams] [Live] [Spielplan] ...         Quiet footer with sync stamp and legal links
```

1. **Air, not boxes.** Content stands directly on `--air`. White (`--surface`) is reserved for controls, fields, active score pads, legal reading sheets and the highlighted BVM row in tables.
2. **Spielplan opens at today or the next matchday.** In `Karten` and `Liste` with status "Alle" during an active season, matches start at today or the next matchday with one button `Frühere Spiele (N)` above. Tapping it inserts earlier matches above without shifting what is on screen, Back restores the open state, printing expands everything, and archive seasons start directly at match 1 without the button. Progressive loading keeps the first view well under 1,500 DOM elements.
3. **Dense Spielplan cards.** `Karten` keeps at most `24 px` to the thin divider line and `16 px` below it, and uses a compact court for upcoming and cancelled matches so two full matches are visible at `393 × 851`.
4. **Balanced match page at 1280 px.** Below the 8 (or 6) aligned discipline flights, `Rückspiel` / `Hinspiel` and `Halle` sit under `Kommentare` beside `Tabelle` (moving `Halle` under `Tabelle` for taller threads, or setting very long threads full-width below) so neither column leaves more than `300 px` empty beside the other.
5. **Clean team rows & expanded hall names.** `/teams` shows team mark, name, league, season sparkline and rank — never a next match. Hall abbreviations (`SpH`, `TH`, `a.d.`, `Städt.`, `Gymn.`, `-RS`, `-GS`) are written out everywhere (`expandHallName`).
6. **Meldeliste includes players from other teams.** `roster.fromOtherTeams` renders below the team's own list under "Spieler aus anderen Mannschaften": name, "Rang 6-42" below it, and the win–loss record; youth rosters use "Jungen" and "Mädchen".

## Shared parts (`src/design/`)

| Part | Rule |
| --- | --- |
| `Flight`, `flightPath`, `Shuttle` | Draws any match or discipline state from the side line; never hand-code a court SVG. |
| `MatchCard`, `MatchCourt`, `MatchNames`, `MatchMiddle` | Open match layout for cards and heroes; always uses `describeTie` (`matchView.ts`). |
| `MatchRow`, `MatchRows` | Compact match lines sharing one continuous vertical net line (`hasNet={false}` when all rows are cancelled). |
| `Score`, `WinLoss` | Winning digit heavy, losing digit light; equal-width tabular digits; `– : –` for open/missing results. |
| `TeamMark` | Round plate with club crest (at 70% inside a circle) or BVM team number in its team colour; outlined when cancelled. |
| `Landing`, `NetHead` | Net-line win-share indicator used in league tables and player stats. |
| `Button`, `ButtonLink`, `ButtonAnchor`, `IconButton` | Primary (`main`, ink), secondary (`plain`, white), quiet underlined link, or `44 × 44 px` icon button. |
| `Chips`, `TabLine`, `ScrollRow` | Single-choice chip rows and net-cord tab bars with `aria-pressed` / `aria-selected` and auto-centring scroll. |
| `SelectField`, `TextField`, `Switch` | White bordered inputs (`48 px` tall) with visible or screen-reader labels. |
| `Dialog`, `useDialogA11y` | Bottom sheet on phones, centred modal on desktop; focus trap, Escape and phone Back stack without external libraries. |
| `Loading`, `Empty`, `LoadError`, `Note` | Plain German states (`100dvh` loading height to prevent layout jump; technical errors go only to the console). |
| `Icon` | Small custom 1.8 px round-cap SVG icon set; never import an external icon package. |
| `SectionHead`, `format`, `useNow`, `useIsWide` | Consistent section header, German date/time/hall formatters, midnight/visibility-aware clock, and breakpoint hook. |

## Captain screens (`src/components/captain`, `src/design/captain.css`)

- **PIN dialog (`CaptainPinModal`)**: shared `Dialog` with `44 × 44 px` checkbox hit area, visibility toggle, and numeric or text `inputMode` based on club config.
- **Toolbar (`CaptainToolbar`)**: open band between a `2 px` net line and a thin rule directly on the match page. Status (`Geplant`, `Live`, `Beendet`) is one tap, the single next action is largest, and walkover, backup (`Sicherung speichern` / `Sicherung laden`), reset (`Begegnung zurücksetzen`) and cache clearing (`Zwischenspeicher leeren`) sit under `Weitere Optionen`.
- **Scorer (`CourtScorerDrawer`, `ScorerCourt`, `FullScreen`)**: full-screen on phones, centred modal on desktop. Three tabs: `Zählen`, `Sätze & Wertung`, `Spieler`.
  - In `Zählen`, two white score pads separated by the vertical net line fill the lower half (or left and right of the court in landscape `851 × 393`). Digits are condensed (`75%` width), tabular, identically sized across both pads via a shared probe, about `180 px` high for one digit and `137 px` for two digits on `393 × 851` upright, maximal in landscape, and auto-fit with `8 px` of air on both sides at every width and with fallback fonts.
  - Below the pads sit `56 px` `-1` / `Rückgängig` / `-1` buttons and an always-visible save status (`Speichert automatisch` / `Gespeichert`).
- **Lineup wizard (`LineupWizardModal`)**: `Einzeln` (step strip along the net cord) and `Liste` views, live BLV-NRW rule checks without misleading "regelkonform" wording, lower-team substitutes, custom names, and unsaved-changes confirmation.
- **Opponent link (`OpponentLineupShareModal`, `OpponentLineupPanel`)**: lets the guest team enter only its own player names via `?guestLineup=…`, with quick reuse chips and waiting/active/submitted status notices.

## Match report, signature, feedback and legal (`src/components/report`, `src/design/report.css`)

- **Match report (`MatchReportModal`)**: wide `Dialog` with 4 progress bars (`1. Prüfen`, `2. Heim`, `3. Gast`, `4. PDF`), editable remarks/substitutes/play order/protest disclosures, local-only signatures with delete confirmation, change detection after signing (`Neue Daten übernehmen (Unterschriften löschen)`), and local PDF download/share.
- **Signature screen (`SignatureScreen`, `InkPad`)**: full-screen white pad framed by a `2 px` ink border; automatically turns sideways on upright phones for wide writing room, handles multi-touch palm rejection and stylus priority, and confirms before discarding drawn ink.
- **Feedback & help (`/feedback`)**: uses the word "Feedback" consistently (`Feedback schreiben`, `Bisheriges Feedback`), wraps category and filter chips cleanly on every screen width, and places collapsible plain-German Q&A (`Häufige Fragen`, `#hilfe`) alongside on desktop.
- **Impressum & Datenschutz (`/impressum`, `/datenschutz`)**: quiet `< Zurück zu Live` link above a white reading sheet (`max-width: 65ch`).

## Motion (`src/design/motion.ts`)

Flight curves draw themselves once when scrolled into view (`drawWhenSeen`), and a live score update sends the shuttle once across the net (`flyOnce`), implemented directly with the Web Animations API and CSS transitions. Everything respects `prefers-reduced-motion: reduce`. No external animation (`motion`, `@number-flow/react`, `@formkit/auto-animate`) or icon (`lucide-react`) package is used anywhere in the bundle.

## What not to do

- No card boxes, drop shadows, gradients or decorative rules around content lists.
- No external animation or icon libraries, and no hard-coded colours outside `src/index.css` tokens.
- No programmer jargon in user-facing buttons or headings (use `Kalender` / `In den Kalender`, `Sicherung speichern`, `Zwischenspeicher leeren`, `Speichert automatisch`, `Feedback`).
- No truncated team or player names (`text-overflow: ellipsis` on names is forbidden).
- No yellow (`--live`) for warnings or buttons; use `--warn` for rule hints and caution notes, and `--live` exclusively for live matches.
- No abbreviations like `SpH` or `TH` in hall names, and never show `1:0` for a walkover game.
