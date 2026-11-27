---
name: BEAST Night Console
colors:
  background: "#0A0B10"
  surface: "#12141C"
  surface-raised: "#1A1D28"
  outline: "#2A2E3D"
  on-surface: "#E8EAF2"
  on-surface-dim: "#8B91A7"
  primary: "#B6FF3B"
  drums: "#FF2E9A"
  bass: "#B6FF3B"
  synth: "#22E4FF"
  sample: "#FFB020"
  fx: "#9B6BFF"
  ai: "#FFFFFF"
  warning: "#FFB020"
  danger: "#FF3B4E"
typography:
  display:
    fontFamily: "Space Grotesk"
    fontSize: 28px
    fontWeight: 700
  label:
    fontFamily: "JetBrains Mono"
    fontSize: 13px
    fontWeight: 600
  body:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 400
  code:
    fontFamily: "JetBrains Mono"
    fontSize: 15px
    fontWeight: 400
rounded:
  sm: 8px
  md: 14px
  pad: 18px
---

# Design System: BEAST Night Console

## 1. Overview

A performance instrument for an iPad in landscape, used in a dark club or party. The mood is "techno hardware meets code editor": near-black surfaces, neon accents, glowing active elements, monospace labels. It must be readable at arm's length in dim light, operable with sweaty fingers, and never look like a settings app.

Density is medium-high on the Play screen (many pads) and medium on the others. Every interactive element is big and obvious. Nothing important is hidden behind a long press. Decoration never competes with the pads.

Target canvas: iPad Air 11-inch landscape, 1180 x 820 pt. Must scale cleanly to 13-inch (1366 x 1024 pt). Landscape only.

## 2. Colors

Dark theme only. No light mode.

- **Background (#0A0B10):** the whole app canvas.
- **Surface (#12141C):** panels, rails, cards.
- **Surface Raised (#1A1D28):** idle pads, inputs, editor background, pressed states of panels.
- **Outline (#2A2E3D):** 1 pt borders and dividers.
- **On Surface (#E8EAF2):** primary text and icons.
- **On Surface Dim (#8B91A7):** secondary text, inactive icons, inactive labels.
- **Primary / Acid Lime (#B6FF3B):** the brand accent. Active tab, primary buttons, play state, selected items. Also the BASS group color.
- **Group colors (each pad belongs to one group, and the group color is its identity everywhere: pad, mixer strip, meter, code tag):**
  - Drums: Hot Magenta (#FF2E9A)
  - Bass: Acid Lime (#B6FF3B)
  - Synth / Music: Electric Cyan (#22E4FF)
  - Sample / Vocal: Amber (#FFB020)
  - FX: Ultraviolet (#9B6BFF)
  - AI: White (#FFFFFF), always shown with a soft animated gradient so it reads as "alive"
- **Danger (#FF3B4E):** only for the PANIC button, destructive confirmations, clipping.
- **Warning (#FFB020):** server offline, model loading, low storage.

Rule: never use two group colors on one element. Never use a group color for plain UI chrome.

## 3. Typography

- **Space Grotesk 700, 28 px:** screen titles, big numbers (BPM).
- **Inter 400, 16 px:** body text, descriptions, buttons.
- **JetBrains Mono 600, 13 px, UPPERCASE with +4% letter spacing:** pad labels, channel names, tab labels, status chips, section headers.
- **JetBrains Mono 400, 15 px:** all code, the pattern grid, the BPM and bar counters in the transport bar.

Minimum text size anywhere is 12 px. Pad labels are 13 px, maximum 10 characters, truncated with an ellipsis.

## 4. Layout

- 8 pt spacing grid. Screen edge padding 16 pt. Gap between pads 8 pt.
- **Navigation is a vertical rail on the left, 88 pt wide**, with six large icon+label tabs stacked: PLAY, CODE, LIBRARY, MIXER, AI, SET. It is reachable by the left thumb while the right hand plays pads.
- **Transport bar on top, 64 pt high, visible on every screen:** tap-tempo BPM (large), bar:beat counter, 4 beat dots that pulse on the beat, master volume mini fader, CPU/model status chip, and the PANIC button at the far right (always the same place, 56 x 56 pt, Danger color).
- Minimum touch target 56 x 56 pt. Pads are at least 88 x 88 pt.
- Content area is everything right of the rail and below the transport bar.
- No scrolling on the Play and Mixer screens. Other screens may scroll vertically inside panels only, never the whole page.

## 5. Elevation & Depth

Flat and dark. Depth comes from glow, not drop shadows.

- Active elements get an outer glow in their own color (0 0 24 px at 45% opacity) plus a brighter 1 pt inner border.
- Panels are separated by 1 pt Outline borders, not shadows.
- Modals and the AI proposal tray use Surface Raised with a 60% black scrim behind.

## 6. Shapes

- Pads: 18 px corner radius, square aspect.
- Panels and cards: 14 px.
- Buttons, chips, inputs: 8 px. Chips can be fully pill-shaped.
- Knobs are circles with a 270 degree arc; faders are slim rounded rectangles with a large 44 pt thumb.

## 7. Components

**Pad.** Square. Shows label (top left, mono), a small mode glyph (loop / one-shot / toggle / hold) top right, and a thin progress bar along the bottom edge that fills over its loop length.
States:
- Idle: Surface Raised fill, 1 pt Outline border, label in On Surface Dim, group-colored 3 pt dot in the corner.
- Pressed: group color at 35% fill, scale 0.97 for 80 ms.
- Queued (waiting for the next bar): border blinks in group color at beat rate, fill stays idle.
- Playing: solid group color fill at 90%, dark text (#0A0B10), outer glow, bottom progress bar visible.
- Locked: small padlock icon, AI cannot change it.
- AI-touched: small white spark badge, cleared when the player taps it.
- Empty slot: dashed outline, plus icon, opens the Code tab on tap.

**Group header.** Sits above each pad column: group name in mono, group color underline, tiny level meter, and a mute toggle.

**Scene button.** Small rounded rectangle at the end of each pad row with a play triangle. Launches the whole row. Lime when active.

**Tab (rail item).** 88 x 88 pt, icon 28 pt, label below. Active: Lime icon and label, 4 pt Lime bar on the left edge, Surface fill.

**Knob / Fader.** Value shown in mono next to it while touched. Double tap resets. Thumb is large. Active arc in the group color, or Lime for master.

**Code editor.** Surface Raised background, JetBrains Mono 15 px, line numbers in On Surface Dim, syntax colors: functions Cyan, strings Amber, numbers Magenta, comments On Surface Dim. A status chip under it: green "OK, 12 events per cycle" or red with the error line. A "RUN" button in Lime and a "REVERT" ghost button.

**Pattern preview strip.** 2 cycles of events drawn as small rounded rectangles on a timeline, colored by group, under the code editor.

**Track card (Library).** Title, artist, BPM and key chips, mini waveform with sections colored, "READY" or "ANALYZING 40%" chip.

**AI proposal card.** White-gradient border. Shows target pad, a before/after code diff (removed lines in Danger tint, added lines in Lime tint), and three buttons: ACCEPT, REJECT, LOCK PAD.

**Status chip.** Pill, mono 12 px, dot + text. Colors: Lime ok, Warning amber, Danger red, dim grey off.

**PANIC button.** Danger fill, white "PANIC" mono label. One tap: fades out everything over 1 bar and starts the safe loop. No confirmation.

## 8. Motion

- Beat-synced pulse on the 4 transport dots and on queued pad borders.
- Transitions 120 ms ease-out. Tab change is an instant cross-fade, no sliding.
- Pad press feedback must appear within one frame.
- A "reduce motion" setting turns off the AI gradient animation and the glows' pulsing.

## 9. Do's and Don'ts

Do:
- Use group colors consistently across Play, Mixer, Code and Library.
- Keep PANIC and the transport bar in the exact same place on every screen.
- Use large numbers for BPM and bar counter, readable from 2 meters.
- Show the current state of every pad (idle, queued, playing, locked, AI-touched) at a glance.

Don't:
- Don't use light backgrounds, gradients on chrome, or drop shadows.
- Don't use more than one Lime element per panel except for the active pads.
- Don't hide primary actions in menus or behind long presses.
- Don't use thin fonts or text smaller than 12 px.
- Don't use stock photos or illustrations. Icons are simple 2 px line icons.
- Don't use red anywhere except PANIC, destructive actions and clipping.
