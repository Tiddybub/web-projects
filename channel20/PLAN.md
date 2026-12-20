# CHANNEL 20 — Build Plan (Marahastra)

**How we work:** In CHUNKS of a few related tasks. Implement the whole chunk, verify
locally (serve the folder with `python -m http.server 8137`, drive it in the browser,
check console for errors), then tell Timmy "Chunk X done." He uploads to Netlify, tests
live, and names the next chunk. **Never start the next chunk without being told.**
Everything stays in the single `index.html` — no build step, no new files (assets
aside). `marahastra.webp` must remain next to it.

**Chunks:**
- **Chunk A — quick wins:** Task 1 (kill video overlay buttons) + Task 2 (lobby
  rebrand) + Task 3 (default layout).
- **Chunk B — precision:** Task 4 (precise ping point).
- **Chunk C1 — cast engine:** Task 5 architecture + the 10 primitives + Wizard's 5
  abilities working end-to-end (panel, sync, sound, shake).
- **Chunk C2 — full roster:** remaining 12 classes' abilities (pure data + small
  per-class touches).
- **Chunk D — host migration:** Task 6 alone. Riskiest; done near-last on a stable base.
- **Chunk E — Cam's Codex:** Task 7. The party lore book — Cam-only login writes it,
  everyone reads it as a page-turning book window.

**Codebase orientation (read before touching anything):**
- Single-file app: `index.html` (~2400 lines CSS+HTML+JS). PeerJS star topology for DATA
  (host relays; host peer ID = `tvthtr-` + 4-letter code, see `PREFIX`, `createHostPeer`,
  `setupHostConn`, `joinGame`, `connectToHost`, `onHostMsg`). MEDIA (cams/screen) is MESH —
  each peer calls every other peer directly (`callPeerCam`, list of peers sent in `init`).
- `state` = single source of truth on host: `{code, roster, screenOn, yt, effects, tok,
  turn, crop, chat, auras}`. Host mutates + `broadcast()`; clients receive `t:'state'`.
- Roster entries: `{name, char, cls, isDM, dj, hand, seat}` (`seat` 0-6, DM has none).
- Windows: `WINS` map (fractional `[x,y,w,h]`), `winInit/winApply/winReset`, saved under
  localStorage key `tt_win2`.
- Class themes: `CLASS_DEFS` (13 classes, colors/fonts/icons), `ORN` (SVG emblems),
  `buildClassFrameSVG` (dark rough-inked frame), `applySeatTheme`, `renderClassFrame`.
- FX: `#fxCanvas` inside `#fxLayer` covers the STAGE only. Particle engine: `spawn()`,
  `fxParts`, loop in `startFxLoop`. Pings: `addPing`, `fxPings`, `PING_FX` (per-class
  strikes), `PING_STYLE`. Synth audio: `noise()`, `tone()`, `playSound`, all through
  `sbGain()`.
- Chat: `appendChat`, `sendChat`; host also stores last 100 in `state.chat`.

---

## Task 1 — Kill the browser's floating video buttons (PiP / "Translate audio")

Edge overlays hover chips on `<video>` elements. Remove them from every camera frame
and the mirrored screen.

- Add to EVERY `<video>` in the HTML (8 seat videos incl. DM, `#screenVideo`):
  `disablepictureinpicture controlslist="nodownload noremoteplayback noplaybackrate"`.
- Belt-and-suspenders in JS: in `attach()` and `setScreen()`, set
  `v.disablePictureInPicture=true;` and
  `v.setAttribute('controlslist','nodownload noremoteplayback noplaybackrate');`.
- Acceptance: hovering a camera frame in Edge shows no floating PiP/translate chip.

## Task 2 — Lobby rebrand

- `h1`: keep `CHANNEL 20`.
- Subtitle (`.sub`) becomes, on two lines:
  `Welcome to Marahastra` (larger, gold) and
  `A campaign by Wolraf — made for friends.` (dim, smaller).
- Keep: character-name input, class select, Host·Player / Host·DM, code + Join buttons,
  status line. Tidy label wording ("Character name", "Class"). No functional changes.
- Acceptance: lobby shows the new copy; joining/hosting still works.

## Task 3 — New default layout (the "base loadout")

Target layout (fractions of the table, `WINS.*.d`):
- All 8 camera windows in one row across the very top, DM included (order:
  seat0..seat2, DM, seat3..seat6 is fine). Each ≈ `w:0.121, h:0.180, y:0.008` (current
  defaults are already close — verify against the screenshot proportions: host cam
  ≈ 16.5% wide, 19% high; slightly enlarge if needed). Seats stay hidden until occupied
  (already the case — don't break it).
- Left column, under the top row: an intentional EMPTY GAP first (reserved for future
  widgets, roughly y 0.22–0.58), then **chat** at ≈ `[0.004, 0.60, 0.165, 0.17]`, then
  **music** at ≈ `[0.004, 0.78, 0.165, 0.21]`.
- **Stage** fills the rest: ≈ `[0.243, 0.225, 0.752, 0.765]`.
- Chat is OPEN by default: in `enterTable()`, remove `hidden` from `#chatWin` and set
  `#btnChat` to `act` (respect a saved preference if the user closed it — store
  `tt_chatopen`, default true).
- Bump the layout storage key `'win2'` → `'win3'` (in `winInit`, `winSave`, `winReset`)
  so everyone inherits the new defaults once; old saved layouts are abandoned.
- Soundboard window (DM-only) default spot: bottom of the left gap is fine
  (≈ `[0.004, 0.40, 0.165, 0.19]`) — DM can move it.
- Acceptance: fresh browser (or cleared storage) lands in exactly this arrangement;
  chat visible; dragging/resizing/reset (↺) still works.

## Task 4 — Precise ping point

Keep the class strike, but make the exact point unmistakable:
- Draw a precision reticle at the EXACT pixel, layered under the class art:
  1. Two hairline crosshair lines (full stage width/height through the point), class
     color, fading in the first 0.5s.
  2. Four corner brackets that converge from ~40px out onto the point in ~0.25s and sit
     there, subtly pulsing, for the full 3s.
  3. A 2-3px solid dot at the point, full 3 seconds, plus one slow 1px expanding ring.
- Scale the class strike art/particles down ~40% so it decorates rather than swallows
  the point. Impact stays centered exactly on the point.
- Applies to all classes and the no-class gold ping.
- Acceptance: Ctrl-click a map pixel → you can state exactly which pixel was meant even
  after the flashy part ends.

## Task 5 — Class abilities: cast from your camera at the DM

The showpiece. Each class gets 5 clickable abilities; the animation launches FROM the
caster's camera frame and travels to its target (usually the DM's camera frame),
synced for everyone.

**Architecture**
- New full-table overlay: `<canvas id="castCanvas">` in a `<div id="castLayer">`
  positioned `absolute; inset:0` INSIDE `#table`, `z-index:55` (above windows, below
  `#cropOvl`(60)/`#hpPop`-style popups/`#toast`), `pointer-events:none`. Sized to
  `#table` with dpr scaling; own rAF loop that runs only while casts are active.
- Geometry each frame: source = caster's seat element rect, target = DM seat rect
  (fallback: stage center; if caster IS the DM, target = stage center), converted to
  table-local coords via `getBoundingClientRect()` minus table rect. Rects are live so
  moving windows mid-flight still tracks.
- Message: caster sends `{t:'cast', k:<abilityKey>}`. HOST validates: sender's roster
  `cls` owns that key (see table below) + per-player cooldown 2.0s (host-side map
  pid→last cast time). Relays `{t:'cast', k, pid}` to all (and plays locally). Client
  receiving plays the animation with pid's seat as source. Caster plays optimistically.
- Impact feedback on the target frame: add CSS `.seat.hitshake { animation: hitshake
  0.4s }` (small translate/rotate keyframes) applied on impact + a canvas burst at the
  frame center. Remove class on animationend.
- Sound per primitive via existing `noise()`/`tone()` helpers — short, layered, quiet
  (≤0.5 gain). Reuse feel from `SB_DEFS`/dice clack code.
- UI: new window `ab` in `WINS` (default ≈ `[0.004, 0.225, 0.165, 0.17]` — the reserved
  left gap). Title "⚔ Abilities". Shows YOUR class's 5 buttons (icon + name, class-color
  dot); hidden entirely if you have no class. Buttons grey out during your cooldown
  (simple timer). Built on `enterTable()` and when roster changes your cls.

**Effect primitives (build these once, ~10 param-driven functions)**
1. `bolt` — glowing projectile w/ particle trail, slight sine wobble → impact burst.
2. `lob` — arcing projectile (gravity) → big explosion + shockwave (fireball).
3. `beam` — instant thick beam flash source→target, 0.4s, with core+glow (lightning,
   eldritch, guiding bolt).
4. `volley` — N small staggered homing darts (magic missile, multishot).
5. `slash` — no travel; 2-3 clawed slash strokes drawn ACROSS the target frame + sparks.
6. `drop` — object falls from above the table onto the target frame (smite sword,
   hammer, moonbeam column) + radiant burst.
7. `fog` — smoke particles flood the STAGE (reuse stage fx engine `spawn()` on
   `#fxCanvas`) for ~6s (rogue smoke bomb, Hadar).
8. `self` — glow/rune flash on the CASTER's own frame (rage, shield, second wind).
9. `notes` — stream of music glyphs source→target (bard).
10. `ring` — expanding shockwave centered on the caster frame or stage center
    (thunderwave, war cry).

**Ability table (13 classes × 5 — key: name / primitive / target / color notes)**
- Wizard: Fireball/lob→DM (orange, big boom) · Magic Missile/volley×3→DM (violet) ·
  Lightning Bolt/beam→DM (blue-white) · Shield/self (blue rune) · Silvery Barbs/volley×2
  →DM (silver darts, per Timmy).
- Sorcerer: Chaos Bolt/bolt hue-shifting→DM · Fireball/lob→DM · Chromatic Orb/bolt
  (rainbow)→DM · Twinned Bolt/volley×2→DM · Wild Surge/ring self (random color).
- Warlock: Eldritch Blast/beam×3 staggered→DM (purple) · Hex/slash sigil brand on DM
  (purple glyph lingers 2s) · Hunger of Hadar/fog (black-violet) · Armor of Shadows/self ·
  Void Scream/ring (dark).
- Cleric: Guiding Bolt/beam→DM (gold) · Sacred Flame/drop→DM (radiant column) ·
  Healing Word/self (green sparkle rise) · Spirit Guardians/ring self (gold) ·
  Turn Undead/ring→outward radiant wave.
- Paladin: Divine Smite/drop→DM (giant radiant sword, per Timmy) · Hammer of
  Justice/drop→DM · Lay on Hands/self (gold) · Aura of Protection/ring self ·
  Righteous Slash/slash→DM (gold).
- Fighter: Sword Slash/slash→DM (steel) · Action Surge/slash×3 rapid→DM · Shield
  Bash/bolt blunt→DM + strong shake · Crossbow Shot/bolt (arrow sprite)→DM · Second
  Wind/self (silver).
- Barbarian: Reckless Swipe/slash→DM (red claw marks, per Timmy) · Rage/self (red flame
  + own frame shakes) · Axe Throw/bolt spinning-axe→DM · Ground Slam/ring stage-center ·
  War Cry/ring from own frame + tiny global shake.
- Monk: Flurry of Blows/volley×4 fist impacts→DM · Ki Blast/bolt (white-orange)→DM ·
  Stunning Strike/bolt→DM + stars orbit DM frame 1.5s · Step of the Wind/dash streak
  own-frame→stage-center · Patient Defense/self.
- Rogue: Sneak Attack/bolt dagger from OFF-SCREEN edge→DM (not from own frame — sneaky)
  · Smoke Bomb/fog grey (per Timmy) · Poison Blade/slash→DM (green drip) · Pickpocket/
  bolt REVERSED: gold coins fly DM→rogue frame · Vanish/self (own frame fades to 0.15
  alpha for 2s, everyone sees).
- Ranger: Arrow Shot/bolt arrow→DM · Multishot/volley×3 arrows→DM · Hail of Thorns/lob
  →DM (green burst) · Hunter's Mark/slash reticle brand on DM (lingers 2s) · Companion/
  wolf-silhouette dash own-frame→DM.
- Druid: Thorn Whip/beam vine (curved, green)→DM · Moonbeam/drop→DM (silver column) ·
  Entangle/ring stage-center (vines) · Insect Swarm/volley×8 tiny→DM · Healing
  Spirit/self (leaves).
- Bard: Vicious Mockery/notes→DM + comic "!?" burst · Thunder Riff/ring (power chord
  sound) · Charm/notes hearts→DM · Countercharm/self · Encore/notes to ALL player
  frames (small).
- Artificer: Force Ballista/bolt→DM · Tinker's Grenade/lob→DM · Flame Turret/beam
  short bursts×2→DM · Shield Generator/self (hex-grid dome) · Wrench Throw/bolt
  spinning→DM.

Implement primitives first, verify with 2-3 abilities, then fill the whole table (it's
data). Keep each cast ≤2.5s. Cap simultaneous casts at ~6 (drop oldest).
- Acceptance: two browser windows (host + joiner w/ class); clicking each of your 5
  abilities plays the same animation in both windows, from the right frame to the DM,
  with sound + frame shake; cooldown enforced; no console errors; map pings still work.

## Task 6 — Host migration ("the room survives the back button")

Goal: host drop ≠ dead table. Data topology rebuilds around a successor; media mesh
already survives peer-to-peer.

- **Join order:** add `j` (monotonic counter) to every roster entry on the host
  (`state.jseq`). Successor rule everyone can compute identically: lowest `j` among
  remaining non-host members (players before DM tie-break not needed — pure lowest j).
- **Detect:** clients currently do `hostConn.on('close') → alert + reload`. Replace:
  if we were in-table, enter `migrate()` instead. Also treat repeated send failures/
  `peer-unavailable` the same way.
- **Migrate (successor):** destroy old peer object; `new Peer(PREFIX+code)` — the ID
  frees when the old host's socket dies; retry on `unavailable-id` every 1.5s for up to
  ~20s. On open: `me.isHost=true`, keep local `state` as authoritative (every client
  already mirrors roster/chat/tok/effects/yt; `tokImgs` are already relayed to all),
  re-init `conns={}`, wait for reconnects, `broadcast()` on each hello. Toast + chat
  line: `👑 <name> now holds the table`.
- **Migrate (everyone else):** show status toast "Host dropped — reconnecting…", loop
  `connectToHost` against the SAME code every 1.5s (up to ~25s) with hello extended:
  `{t:'hello', rejoin:true, name, cls, wantSeat:<my old seat>, wantDM:<was I DM>}`.
  Hello handler honors `wantSeat` if free so seats/frames stay stable; keeps DM role
  if unclaimed. On success, re-`init` flows as a normal join; keep existing media calls
  alive (do NOT re-call peers whose streams still exist in `remoteStreams`).
- **Media:** streams are mesh and usually survive; after reconnect, for any roster pid
  missing from `remoteStreams`, call them (`callPeerCam`).
- **Fast path:** in host's `beforeunload`, best-effort send `{t:'newhost',
  pid:<successor>}` so migration starts instantly instead of waiting for socket death.
- **Manual pass + pass-back:** host sees a small 👑 button on seat hover (like the DJ
  🎧 button) → `{t:'newhost', pid}` to all, then host destroys its peer after 400ms;
  chosen pid claims the code-ID; everyone reconnects (same machinery). When the ORIGINAL
  host rejoins later (match by exact `name`), toast the current host: "Wolraf is back —
  crown them again?" (just a toast hint; the 👑 hover button does the actual pass-back).
- **State loss tolerance:** if the successor's state is seconds stale, that's fine —
  it's a party tool. Chat/tokens/effects carry over from the successor's mirror.
- Acceptance: 3 browser windows (host + 2). Kill the host tab → within ~15s the other
  two are reconnected to a new host, roster/chat/frames intact, banner names the new
  host; killed player rejoins with same name and can be handed the crown via 👑; repeat
  a second migration and it still works.

---

## Task 7 — Cam's Codex (Chunk E)

The party's lore book. One player (Cam) is the keeper: only he can write in it; everyone
can open and read it at any time. It must FEEL like a book, not another dark panel.

**Cam login (lobby)**
- Add a third role row in the lobby under the Join buttons: a single button
  `Join · Cam 📖` (and for completeness `Host · Cam` is NOT needed — Cam joins like a
  player but flagged; if Cam wants to host, a small checkbox is overkill — instead: the
  Cam button joins as a normal player WITH the cam flag using the code field, and if the
  code field is empty and no table exists he's told to get a code like anyone else).
- Hover tooltip on the button (use `title=` AND a styled hover popup for visibility):
  **"If you are not Cam and you click this, you will be hexed."**
- Wire: hello gains `wantCam:true`. Host grants `isCam:true` in the roster entry only if
  no current member already has it (like the DM-seat rule). If a Cam already exists, the
  joiner comes in as a normal player AND gets hexed: play a purple curse burst on their
  camera frame (reuse cast primitives, e.g. `self` glow in #a06bff + toast
  "🔮 You have been hexed."). This is the whole security model — it's a friends table.
- Cam is also a normal player in every other way (seat, class, frame, abilities).
- His nameplate/frame gets a small 📖 marker next to the class icon (like DJ's 🎧).

**Codex data + sync (no backend — P2P + localStorage)**
- Content model: ONE plain-text string with `---` on its own line as a manual page
  break. Rendering splits into pages; two pages per open spread.
  `state.codex = { text:'', rev:0, ts:0 }`.
- Persistence: EVERY client caches the latest codex to localStorage (`tt_codex`) on
  every update. Host seeds `state.codex` from its own cache at table creation. When Cam
  joins, if his cached `rev` > table's `rev`, he pushes his (Cam's copy wins ties) — so
  the book survives even when a different person hosts night to night.
- Edit message: Cam sends `{t:'codex', text, rev}` (rev = old rev + 1). Host validates
  sender has `isCam`, clamps text to ~40,000 chars, updates `state.codex`, relays to
  all. Include `codex` in the `init` payload for late joiners (it's inside `state`
  already — just confirm nothing strips it).
- Autosave while Cam types: debounce ~1.5s after last keystroke, then send. Also a
  visible "Saved ✓ / Saving…" hint so Cam trusts it.

**The book window (`#codexWin`)**
- New window in `WINS` (`codex`), default ≈ `[0.60, 0.62, 0.20, 0.35]` (near chat),
  hidden by default. New 📖 button in `#ovlTR` toggles it (same pattern as 💬 chat,
  remember open state in `tt_codexopen`).
- STYLED AS A BOOK, deliberately unlike the other cells:
  - Closed state: a leather-bound cover fills the window — deep brown/oxblood
    `linear-gradient` leather, embossed double border, gold-leaf title
    **"Cam's Codex"** centered in an engraved serif (Georgia small-caps), small gold
    clasp detail. Clicking the cover opens it.
  - Open state: a two-page parchment spread — warm parchment background (#e8dcc0 range,
    subtle radial shading toward the gutter), a center gutter shadow, dark-brown ink
    text (Georgia, ~0.8rem, 1.5 line-height), page numbers bottom-outside corners.
  - Page turn: ◀ ▶ arrow buttons at the bottom corners (and click the outer margin of
    either page). Animate with a quick CSS 3D half-flip (`rotateY` on a page div,
    ~350ms, `transform-origin` at the gutter) — if that fights the window system, a
    clean crossfade+slide is acceptable. Keyboard ← → also turn pages while the window
    is focused/hovered.
  - A small ✕/cover button returns to the cover; resizing the window reflows pages.
- Reading is identical for everyone and read-only.

**Cam's edit mode**
- Only when `roster[me.id].isCam`: an "✍ Edit" toggle on the open book (top corner).
  Edit mode swaps the right-hand page (or the whole spread on small sizes) for a
  parchment-styled `<textarea>` holding the RAW text (with `---` breaks visible),
  monospace-free — keep the parchment look (same font, transparent textarea over the
  page). Hint line: "--- on its own line starts a new page."
  Typing autosaves (debounced) and re-renders his left page live.
- Everyone else sees updates live: on receiving `{t:'codex'}`, re-render; if a reader is
  mid-book, keep their current page index clamped to the new page count.

**Acceptance**
- Two windows: join one as Cam (tooltip shows; second Cam attempt in a third window
  gets denied + hexed). Cam writes multi-page text with `---` breaks → other window
  sees the book update live; page turns work by arrows, margin clicks, and ←/→;
  cover→spread→cover flows; close/reopen the site → codex text survives (localStorage)
  and reseeds a fresh table; non-Cam users see no edit control anywhere; console clean.

---

## Recommended order
1 → 2 → 3 → 4 → 5 (abilities) → 6 (migration last; it touches core networking, so
everything else should be stable and testable first). Timmy picks each next task —
do not chain automatically.

## Per-task done checklist
- Serve locally (`python -m http.server 8137`), host a table (stub `getUserMedia` if
  needed), exercise the feature, `read_console_messages` clean.
- Multi-client features (5, 6): open TWO browser windows/tabs and verify sync both ways.
- Kill the test server afterwards (verify port 8137 actually freed — earlier sessions
  left one running: kill by the LISTENING pid, then re-check).
- Report "Task N done" + what was verified + anything to eyeball on the live site.
