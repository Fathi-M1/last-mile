"""Exercise packed cartridges, not intermediate linker output."""
import hashlib
import base64
import json
import os
from pathlib import Path
import subprocess

from pyboy import PyBoy
import pytest

ROM = Path(os.environ.get("RELEASE", "build/stage")) / "last-mile.gb"


@pytest.fixture
def game(request):
    path = "build/debug.gb" if request.node.name == "test_debug" else str(ROM)
    gb = PyBoy(path, window="null", sound_emulated=True,
               color_palette=(0xffffff, 0xaaaaaa, 0x555555, 0))
    gb.set_emulation_speed(0)
    try:
        gb.tick(300, True)
        assert len(gb.screen.image.getcolors()) == 4 and gb.memory[0xc008] == 0
        yield gb
    finally:
        gb.stop(save=False)


def start(gb):
    gb.button("start", 6)
    gb.tick(110, True)
    assert gb.memory[0xc008] == 2


def test_debug(game):
    start(game)
    for flags in (1, 3, 7):
        game.button("select", 5)
        game.tick(110, True)
        assert game.memory[0xc005] == flags
    assert game.memory[0xc008] == 4
    game.button("start", 5)
    game.tick(20, True)
    assert game.memory[0xc008] == 5


def test_timeout(game):
    start(game)
    m = game.memory
    m[0xc006], m[0xc007] = 15, 14
    game.tick(20)
    assert m[0xc008] == 3
    start(game)
    assert 2400 <= m[0xc006]+m[0xc007]*256 < 2430
    game.button("select", 4)
    game.tick(10)
    assert m[0xc005] == 0
    x = m[0xc001]
    game.button("right", 30)
    game.tick(40)
    assert m[0xc001] > x


def test_drive(game):
    start(game)
    m = game.memory
    for level, grid in enumerate(json.loads(Path("build/maps.json").read_bytes()), 1):
        for x,y in grid["route"][1:]:
            a,b = m[0xc001],m[0xc003]
            key = "right" if x>a else "left" if x<a else "down" if y>b else "up"
            game.button_press(key)
            for _ in range(45):
                game.tick(1, False)
                if (x,y) == (m[0xc001],m[0xc003]) or m[0xc005] == 2**level-1:
                    break
            else:
                pytest.fail(f"stuck at {level} {x},{y}: {m[0xc000:0xc00c]}")
            game.button_release(key)
        game.tick(110, True)
        assert m[0xc005] == 2**level-1
    sec = m[0xc006]+256*m[0xc007]
    print(f"Delivered 12:{sec//60:02}:{sec%60:02}, {m[0xc009]} parols")
    assert sec < 3600 and m[0xc009] == 9 and m[0xc008] == 4


def test_differential(game):
    # Align at the second gameplay update after the final LCD restart.
    game.button("start", 6)
    for _ in range(120):
        game.tick()
        if game.memory[0xc008] == 2 and game.memory[0xc010] == 2:
            break
    else:
        pytest.fail("intro timeout")
    events = {25:1, 55:0, 550:4, 580:0, 900:2, 923:0}
    js = json.loads(subprocess.check_output(["node", "tests/frames.js", str(ROM), json.dumps(events)]))
    keys = {128:"start", 1:"right", 4:"up", 2:"left"}
    held = 0
    mismatches = []
    for frame in range(1, 1201):
        if frame in events:
            if held:
                game.button_release(keys[held])
            held = events[frame]
            if held:
                game.button_press(keys[held])
        game.tick(1, True)
        if str(frame) in js:
            shades = bytes(3-c//85 for c in game.screen.image.convert("L").tobytes())
            digest = hashlib.sha256(shades).hexdigest()
            expected, state, pixels = js[str(frame)]
            print(frame, digest, "match" if digest == expected else expected)
            if digest != expected:
                diff = [(i%160,i//160) for i,(a,b) in enumerate(zip(shades,base64.b64decode(pixels))) if a!=b]
                print("WRAM",game.memory[0xc000:0xc030],state)
                print("differing pixels",len(diff),diff[:5],diff[-5:])
                mismatches.append(frame)
    assert not mismatches
