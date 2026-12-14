# LAST MILE - build brief (read fully before doing anything)

You are building "LAST MILE" for Codex Shipmas Manila (Wed Dec 16, 2026, Taguig, Philippines). It must work perfectly the first time a judge opens the link. Work autonomously to the end. Verify everything with real tools. Never claim something works without a passing test you actually ran.

## WHAT IT IS
One single file that is, at the same time and byte-for-byte identical:
1. a webpage (index.html) that boots a Game Boy emulator and plays the game,
2. a real Game Boy ROM (.gb, DMG, MBC1, 256 KB) that boots in any emulator,
3. a valid PNG (the cartridge label art),
4. a valid ZIP that contains the full source code.
The game: you are a courier carrying this cartridge through REAL Makati and BGC streets (from OpenStreetMap data) to reach Shipmas before 1:00 PM. When you arrive, the page reveals that the cartridge you delivered is the file you have been playing.

Environment: Windows, Git Bash, Node 18+, Python 3.11+. Use Python/Node scripts, not make or shell-specific tricks. Install what you need (RGBDS for Windows from its official GitHub releases; pip: pyboy pillow requests pytest; npm: playwright). If an install fails, try the next official route and note it in the report.

## REPO LAYOUT
- game/        RGBDS assembly source (main.asm, engine, levels, music)
- tools/       osm_fetch.py, map_build.py, label_art.py, pack.py, verify.py, build.py (one command builds everything)
- web/         app source: app.src.html, emu.js (Game Boy emulator), ui.js, map.js, style.css
- data/osm/    raw OSM snapshots (committed, so the build is offline and reproducible)
- tests/       pytest + Playwright tests
- snapshots/m1/  copy of the M1 release
- deploy/      ALWAYS holds the current release: index.html, last-mile.gb, last-mile.png, last-mile.zip (four identical copies of the same bytes), vercel.json
- README.md

Build command: `python tools/build.py` (fails loudly if any check fails).

## EXACT BYTE LAYOUT (do not improvise)
Total file size = exactly 262144 bytes (256 KB) = the ROM size in the header. Nothing after the ROM end.
- 0x00-0x07  PNG signature 89 50 4E 47 0D 0A 1A 0A
- 0x08-0x20  PNG IHDR chunk (length 13). Label art 160x144, 8-bit palette or grayscale.
- 0x21-0x24  length of a private ancillary PNG chunk of type "caRt"
- 0x25-0x28  ASCII "caRt"
- 0x29-0xFF  HTML LOADER (ASCII only, at most 215 bytes, padded with spaces). Exactly:
  `<style>*{color:#0000;background:#0b0d0c}</style><script>fetch('').then(r=>r.text()).then(t=>{document.open();document.write(t.slice(t.indexOf('<!--LAST'+'MILE-->')));document.close()})</script><plaintext hidden>`
  (You may shorten it or add a .catch that writes a one-line "open this from a web server or load it in any Game Boy emulator" note if it fits, but keep the plaintext trick: everything after it is inert hidden text.)
- 0x100-0x14F  Game Boy header: entry "nop / jp $0150", exact Nintendo logo, title "LASTMILE", cart type 0x01 (MBC1), ROM size code 0x03 (256 KB), RAM 0x00, correct header checksum at 0x14D, correct global checksum at 0x14E-0x14F.
- 0x150+     game code (bank 0) and data (banks 1-15).

The caRt chunk data runs from 0x29 to just before the TAIL. The TAIL is reserved at the end of bank 15:
caRt CRC (4) | IDAT chunk(s) with the label image | IEND | ZIP central directory | ZIP EOCD (22 bytes, comment length 0, ending exactly at byte 262144).

ZIP local file entries live inside free ROM ranges inside the caRt data (use the rgblink map file to find free ranges; never overlap code or data). Entries:
- index.html = the full app, STORED (no compression), ASCII only, starts with the marker `<!--LASTMILE-->` then `<!doctype html>`, ends with `<plaintext hidden>` and NO closing body/html tags (so trailing binary is swallowed)
- src/... = all source (deflate), README.md, LICENSE (MIT), ATTRIBUTION.txt (OpenStreetMap)

The loader's marker string must appear only at the start of the app entry. The loader itself splits it ('<!--LAST'+'MILE-->') so it doesn't match itself.

### HARD RULES FOR THE ROM so the overlay is safe
- No SECTION may occupy 0x0000-0x00FF. Those bytes belong to PNG + loader.
- Never use RST instructions. Never enable interrupts: no "ei", no "reti", IME stays 0. Poll LY / STAT for VBlank timing. verify.py must scan the assembled code and the source for ei/reti/rst and fail if found.
- The global checksum is circular with the caRt CRC. Solve it: write the 2 checksum bytes to a fixed target, compute the caRt CRC, then adjust a 4-byte FIXUP area reserved inside the TAIL padding (outside the caRt chunk, inside unreferenced ZIP slack) so the byte sum matches the target. Verify afterwards.
- No byte in 0x00-0x28 may be 0x3C ('<'). If the IHDR CRC produces one, change the label height by 1 px or the palette and retry automatically.

## MAP PIPELINE (real OpenStreetMap)
- osm_fetch.py: geocode "Ayala Triangle Gardens, Makati" and "Bonifacio High Street, Taguig" via Nominatim (1 req/s, real User-Agent). Pull roads (highway=*), building footprints, parks/green areas and named landmarks via the Overpass API for:
  - L1 Makati CBD around Ayala Triangle (about 1.2 km box),
  - L2 the crossing from Makati into BGC (choose the clean continuous corridor the data supports, e.g. Kalayaan Avenue or McKinley Road, and print which one you used),
  - L3 BGC around Bonifacio High Street (about 1.2 km box).
  Save the raw JSON in data/osm/. The build never hits the network after this.
- map_build.py: project to meters, rasterize to 16x16-px metatiles (2x2 GB tiles), at most 128x128 metatiles per level. Classes: major road, minor road, sidewalk/plaza, building, park, water, landmark. RLE-compress per level. Emit level data .asm plus a JSON transform per level (metatile x,y to lat/lon) for the web map.
- Landmarks as recognizable small sprites at their real positions: Ayala Triangle (L1), a High Street promenade marker (L3), plus any named landmark in the data you can render clearly.
- The finish is a "SHIPMAS" marker at a configurable lat/lon (default: the north end of Bonifacio High Street). The real venue address is NOT confirmed, so never label it as the exact venue.
- Attribution "(c) OpenStreetMap contributors, ODbL" in the game credits, About, and ATTRIBUTION.txt.

## GAME DESIGN (RGBDS assembly)
- DMG 4-shade green palette. 60 fps. Smooth 8-way scrolling over the large map, streaming rows/columns into the 32x32 BG map during VBlank.
- Player: courier on a scooter, 4 directions with turning sprites. Roads fast, sidewalks slow, buildings solid.
- Clock: in-game time starts at 12:40 PM. L1 + L2 + L3 must finish before 1:00 PM. Hitting traffic costs 15 seconds. Parol (Filipino star lantern) pickups give +10 seconds. Running late shows a "LATE" screen and you retry the level.
- Traffic: cars that follow road tiles, simple lane logic, density per level.
- Screens: title (LAST MILE + Game Boy-style cartridge art), level intro card with the district name, HUD (clock, level, parols), win screen "DELIVERED 12:5x PM", credits.
- Fixed WRAM contract the web page reads (document it in README):
  $C000 level (1-3), $C001-$C002 player metatile X (little endian), $C003-$C004 player metatile Y, $C005 flags (bit0 L1 done, bit1 L2 done, bit2 L3 done/delivered), $C006-$C007 clock seconds.
- Debug-only build flag DEBUG_WARP (excluded from release) that lets tests jump to each level end.
- Music (M3): an original or public-domain Christmas melody on square channels 1-2 plus noise drums; SFX for pickup, crash, level clear.

## EMULATOR (web/emu.js, written by you)
DMG only: full SM83 CPU incl. CB opcodes and correct cycle timing, timer/DIV, PPU (BG, window, sprites, priorities, STAT/LY), joypad, MBC1, APU channels 1, 2 and 4 via WebAudio (audio starts only after a user tap). Renders to a canvas at integer scale.
Validate against Blargg's cpu_instrs test ROMs (download from a public test-ROM repo into tests/roms; don't commit them if the license is unclear). Differential-test against PyBoy: same ROM, same scripted inputs, compare framebuffer hashes at frames 60/300/1200.
If the emulator still fails cpu_instrs by M2, keep fixing. Don't ship one that fails.

## THE WEB APP (inside the file)
Restrained and calm, no hype copy:
- The game screen with an on-screen D-pad + A/B/Start for touch (multi-touch), keyboard arrows/Z/X/Enter.
- Next to it on desktop, below on mobile: the REAL map of the current level drawn as SVG from the same OSM snapshot (embedded, quantized coordinates; no external tile servers, no network calls at all except fetching itself). The player's route traces live on it each frame from the WRAM contract.
- "Open this file as" row: four buttons that download the SAME bytes as last-mile.html / .gb / .png / .zip. Each unlocks as you clear a level (L1 PNG, L2 ZIP, L3 GB; HTML always available). Plus a skip toggle so a judge can unlock all instantly.
- A sha256 of the running file (crypto.subtle), identical for all four formats.
- "File map": a horizontal bar of the actual byte layout (PNG header, loader, GB header, code, map data, app, source zip, tail) with real offsets and sizes computed at runtime by parsing the file. Hover/tap shows its range.
- Win reveal: when L3 completes, the map zooms to the full route and the line "You delivered the file you're playing." appears, plus the four formats.
- About and Privacy overlays: what it is, how the polyglot works in plain words, built with Codex, OSM attribution, MIT license; Privacy: no cookies, no analytics, no tracking, nothing leaves the device.
Design rules: dark neutral background, DMG greens as the only accent, no purple, no Instrument Serif, no Geist (system font stack + system monospace). No fake or hardcoded stats; every number shown is computed from the real file. rem units. Works from 360 px phones to desktop. ASCII only in the app source (escape anything else).

## DEPLOY FOLDER
deploy/ gets index.html + last-mile.gb + last-mile.png + last-mile.zip (identical bytes) and vercel.json with header X-Content-Type-Options: nosniff for all paths. Static only. No secrets anywhere, no .env.

## VERIFY.PY + TESTS (all must pass before each milestone)
1. Size == 262144. sha256 identical for all four copies. Two clean builds give identical sha256 (reproducible).
2. PNG: walk every chunk, check every CRC, then Pillow open + load, 160x(144+-1).
3. ZIP: Python zipfile testzip() is None, expected entries present, EOCD ends at the last byte, the extracted source runs build.py and reproduces the same sha256.
4. GB: logo bytes exact, header and global checksums correct, cart type 0x01, ROM size code 0x03. PyBoy headless: boots, title screen non-blank at frame 300, scripted input moves the player (WRAM X/Y changes), DEBUG_WARP build completes L1-L3 and sets the flags.
5. Byte invariants: loader at 0x29, no 0x3C in 0x00-0x28, no code/data section in 0x00-0xFF (from the map file), no ei/reti/rst, app entry ASCII-only, marker appears exactly once outside the loader.
6. Browser (Playwright, served by `python -m http.server` from deploy/): Chromium, Firefox, WebKit, desktop + iPhone 13 viewport. Asserts: zero console errors, no visible garbage text, game canvas non-blank and changing, keyboard and touch both move the player, route trace grows, sha256 matches Python's, file map offsets match pack.py's layout, four downloads work, About and Privacy open.
7. Emulator: Blargg cpu_instrs pass; differential frames match PyBoy.

## MILESTONES (check the clock; M1 is urgent)
- M1 (aim within ~90 minutes, this secures the seat): polyglot pipeline complete with all 4 formats passing verify.py, emulator running the ROM, title screen + L1 Makati drivable on real OSM streets with HUD clock, map panel with live trace, About/Privacy. Copy to deploy/ AND snapshots/m1/. Then print a big banner "M1 READY - DEPLOY deploy/ NOW" with the sha256 and keep going without waiting.
- M2: L2 + L3, traffic, parols, late/win screens, format unlocks, win reveal, polished touch controls, full test suite green. Update deploy/.
- M3: music + SFX, label art polish, file map, transitions, cross-browser + mobile pass, reproducibility, README (how it works, how to verify each format yourself, WRAM contract). Final deploy/ update.
Never leave deploy/ broken: only copy a release into it after verify.py passes.

## RULES
- Don't git commit or push; Fathi does that. Don't create secrets or .env files. Never touch anything outside this project folder.
- If a requirement truly can't be met, choose the closest working alternative, keep every check green, and explain it in the report. Don't silently drop it.
- Keep a running PROGRESS.md (milestone, what passes, what's next) so a fresh session can resume.


## ONE-SHOT + BUDGET RULES (credits are limited; this may be the only Astra run)
- This is a single long autonomous run. Never stop to ask, summarize mid-way, or wait for confirmation. Only stop when M3 is done or you are truly blocked.
- Spend tokens on building, not reading: don't re-read large files you already wrote, don't dump huge logs into context (tail/grep them), keep test output short (pytest -q, Playwright reporter "line").
- Install Chromium only for Playwright during M1/M2; add Firefox + WebKit in M3.
- Hardest, highest-risk parts first, in this order: pack.py byte layout + verify.py, then the emulator core passing cpu_instrs, then the ROM + L1, then the web app. These are the parts a weaker model would struggle to finish.
- PROGRESS.md is the handoff file. After every meaningful step, update it with: current milestone, what passes (with the command), what fails, the exact next 3 steps, and any decisions/gotchas (e.g. which offsets, which OSM corridor, emulator bugs fixed). Assume a different model may resume from PROGRESS.md alone with no chat history.

## END REPORT (required, exactly these headings)
DONE / NOT DONE / CHANGED FILES / TESTS (command + real pass/fail output summary) / MEASURED NUMBERS (file size, size of each layout region, free bytes left, emulator fps, cpu_instrs result, sha256) / HOW TO RUN LOCALLY / HOW TO DEPLOY (deploy/ folder) / WHICH OSM CORRIDOR USED FOR L2 / RISKS + what to test by hand on iPhone and Android.
