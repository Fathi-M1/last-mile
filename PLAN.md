# LAST MILE implementation plan

All boundaries below are hexadecimal, exclusive at the right. Variable lengths are computed, not guessed. `build/layout.json` will record the exact numerical offsets on every run.

* 00000..00008 signature; 00008..00021 grayscale IHDR; 00021..00025 big-endian T-29; 00025..00029 caRt. 00029..00100 padded loader.
* 00100..00104 entry, 00104..00134 boot logo, 00134..00144 title/padding, 00144..0014D hardware fields, 0014D..0014E header checksum, 0014E..00150 global checksum.
* 00150..04000 fixed game bank (engine, graphics, music); 04000..A level banks. A = max(04000, end of last linked ROM section). A..S stored index local entry (S=A+40+ASCII length). S..F consecutive deterministic raw-deflate local source entries, each 30+name length+compressed length. F..T unused capacity. Confirm disjointness against rgblink.
* 3FFEA..40000 ZIP end record; D..3FFEA central directory (D=3FFEA-sum(46+name length)); D-4..D unreferenced checksum fixup; D-10..D-4 IEND; T+4..D-10 IDAT (T=D-20-compressed scanline length); T..T+4 caRt CRC. T >= 3C000. If needed change image compression to keep '<' out of prefix. Target global sum chosen before CRC; account for possible sum of CRC and target bytes by testing nearby targets, then distribute residual across four slack bytes.

Execution and proof gates:
1. tools/pack.py + verify.py, tests/test_pack.py: dummy loop ROM, Pillow decode, PNG CRC walk, ZIP roundtrip, checksum and marker invariants, HTML served with Chromium.
2. web/emu.js: SM83, bus, timer, PPU, audio. Node serial output of Blargg cpu_instrs must pass before building the real ROM.
3. tools/osm_fetch.py, map_build.py: cache OSM, project, rasterize, RLE and check connected route and coordinates. game/main.asm and support files: RGBDS map and opcode checks, PyBoy title and movement. web/app.src.html, ui.js, map.js, style.css: test mobile/desktop movement, map trace and overlays. tools/build.py stages releases, verifies before copying deploy and snapshots/m1.
4. M2: full run, penalties, pickups, retry, win and downloads; test debug warp and unmodified playthrough, browser unlocks, framebuffer comparison.
5. M3: sound, tools/label_art.py, file map, presentation, docs and credits. Inspect screenshots. Rebuild clean twice including extracted source, run pytest, Node and Playwright in three engines, verify final deployed hashes. No external publication.

Integration contracts:
* `python tools/map_build.py` produces `build/levels.asm` (included at end of game/main.asm) and `build/maps.json`. ROMX banks 1,2,3 ORG $4000: four bytes spawnX,spawnY,endX,endY then count,value pairs until zero count. Each 64x64 row-major raster unpacks to $D000. 0 plaza/sidewalk, 1 minor road, 2 major road, 3 building, 4 park, 5 water, 6 landmark, 7 lantern, 8 exit. Solid 3/5. Keep routes away from screen edges. JSON array of {name,west,north,dx,dy,start:[x,y],end:[x,y],paths:[svgD per class 0..6],labels:[[x,y,name],...],route:[[x,y],...]}; positive degrees per cell, north decreases with y, SVG coordinates in 0..64. route is shortest path for playtesting.
* Game uses only `Code...` sections for instructions; separate `Data...` sections for binary or text. $C008 state 0 title, 1 intro, 2 playing, 3 late, 4 delivered, 5 credits; $C009 parols. Start enters auto intro, A accelerates, B brakes. DEBUG_WARP via Select. Hold right moves on L1 spawn. 
* `new DMG(Uint8Array)` in web/emu.js, `.frame()` advances LCD, `.mem` 64K, `.pixels` 160x144 unpacked shade indices 0..3, `.keys` active high bits Right Left Up Down A B Select Start, `.audio()` starts audio. Source inlined by build script, `window.gb` available for browser assertions.
