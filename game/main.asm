; LAST MILE / DMG. Interrupt vectors belong to the PNG container.
SECTION "Courier", WRAM0[$c000]
level: db
px: dw
py: dw
flags: db
seconds: dw
state: db
stars: db
sx: db
sy: db
gx: db
gy: db
keys: db
pressed: db
frame: db
face: db
dx: db
dy: db
speed: db
flash: db
tick: db
checkpoint: dw
savedStars: db
oldX: db
oldY: db
scrollX: db
scrollY: db
song: db
beat: db
effect: db
cars: ds 15
SECTION "Objects", WRAM0[$c100]
objects: ds 160
SECTION "Stripe", WRAM0[$c200]
stripe: ds 100
SECTION "Raster", WRAMX[$d000], BANK[1]
raster: ds 4096

SECTION "CodeEntry", ROM0[$100]
    nop
    jp Boot

SECTION "CodeEngine", ROM0[$150]
Boot:
    di
    ld sp,$cff0
    call Off
    xor a
    ld hl,$c000
    ld bc,$300
    call Fill
    ld hl,DMA
    ld de,$ff80
    ld bc,DMAEnd-DMA
    call Copy
    ld a,$80
    ldh [$ff26],a
    ld a,$77
    ldh [$ff24],a
    ld a,$ff
    ldh [$ff25],a
    xor a
    ldh [$ff10],a
    ld hl,TitleTiles
    ld de,$8000
    ld bc,TitleMap-TitleTiles
    call Copy
    ld hl,TitleMap
    ld de,$9800
    ld bc,576
    call Copy
    call On
.title
    call Wait
    call Input
    ld a,[pressed]
    and $90
    jr z,.title
    call Off
    ld hl,Street
    ld de,$8000
    ld bc,StreetEnd-Street
    call Copy
    ld a,1
    ld [level],a
    ld a,LOW(2400)
    ld [seconds],a
    ld a,HIGH(2400)
    ld [seconds+1],a

Intro:
    ld a,1
    ld [state],a
    ld a,[level]
    ld [$2000],a
    ld hl,$4000
    ld de,px
    ld a,[hli]
    ld [de],a
    ld a,[hli]
    ld [py],a
    ld a,[hli]
    ld [gx],a
    ld a,[hli]
    ld [gy],a
    ld de,raster
.run
    ld a,[hli]
    and a
    jr z,.ready
    ld b,a
    ld a,[hli]
.repeat
    ld [de],a
    inc de
    dec b
    jr nz,.repeat
    jr .run
.ready
    call Clear
    ld hl,$9884
    ld de,Stage
    call DrawText
    ld a,[level]
    add '0'
    ld [hl],a
    ld hl,$9902
    ld de,Makati
    ld a,[level]
    dec a
    jr z,.name
    ld de,Kalayaan
    dec a
    jr z,.name
    ld de,BGC
.name
    call DrawText
    ld hl,$9982
    ld de,Deadline
    call DrawText
    call On
    ld b,60
.card
    push bc
    call Wait
    call Input
    pop bc
    ld a,[pressed]
    and $90
    jr nz,.start
    dec b
    jr nz,.card
.start
    call Off
    xor a
    ; Initial traffic and acceleration must not depend on time spent on menus.
    ld [frame],a
    ld [face],a
    ld [tick],a
    ld [flash],a
    ld hl,cars
    ld bc,15
    call Fill
    ld a,8
    ld [sx],a
    ld [sy],a
    ld hl,$9c00
    ld bc,64
    xor a
    call Fill
    ld hl,$9c21
    ld de,HUD
    call DrawText
    ld a,[level]
    add '0'
    ld [$9c22],a
    ld a,204
    ld [$9c2e],a
    ld hl,$9c01
    ld de,Goal
    ld a,[level]
    cp 3
    jr nz,.label
    ld de,FinalGoal
.label
    call DrawText
    ld a,[py]
    sub 5
    ld c,a
    ld b,11
.init
    push bc
    ld de,stripe
    call Row
    ld a,13
    call Flush
    pop bc
    inc c
    dec b
    jr nz,.init
    ld a,7
    ldh [$ff4b],a
    ld a,128
    ldh [$ff4a],a
    ld a,2
    ld [state],a
    call Scene
    call Display
    ld a,$f3
    ldh [$ff40],a

Play:
    call Input
    ld a,[px]
    ld [oldX],a
    ld a,[py]
    ld [oldY],a
    call Drive
    ld de,stripe
    ld a,[px]
    ld b,a
    ld a,[oldX]
    cp b
    jr z,.vertical
    ld a,b
    jr c,.right
    sub 12
.right
    add 6
    ld b,a
    ld a,[py]
    sub 5
    ld c,a
    REPT 11
        call Queue
        inc c
    ENDR
.vertical
    ld a,[py]
    ld c,a
    ld a,[oldY]
    cp c
    jr z,.check
    ld a,c
    jr c,.down
    sub 10
.down
    add 5
    ld c,a
    call Row
.check
    call Position
    call Tile
    cp 7
    jr nz,.clock
    ld [hl],$81
    call Queue
    ld hl,stars
    inc [hl]
    ld bc,-10
    call AddTime
    ld a,8
    ld [flash],a
    call Chime
.clock
    push de
    ld hl,tick
    inc [hl]
    ld a,[hl]
    cp 5
    jr c,.draw
    ld [hl],0
    ld bc,1
    call AddTime
.draw
    call Scene
    call Wait
    pop de
    ld a,e
    rrca
    rrca
    call Flush
    call Display
    ld a,[seconds]
    sub LOW(3600)
    ld a,[seconds+1]
    sbc HIGH(3600)
    jp nc,Late
IF DEF(DEBUG_WARP)
    ld a,[pressed]
    bit 6,a
    jr z,.normal
    ld a,[gx]
    ld [px],a
    ld a,[gy]
    ld [py],a
.normal
ENDC
    call Position
    call Tile
    cp 8
    jp nz,Play
Arrived:
    call Fanfare
    call Off
    ld hl,flags
    sla [hl]
    inc [hl]
    ld a,[level]
    cp 3
    jr z,Delivered
    inc a
    ld [level],a
    ld a,[seconds]
    ld [checkpoint],a
    ld a,[seconds+1]
    ld [checkpoint+1],a
    ld a,[stars]
    ld [savedStars],a
    jp Intro

Late:
    call Off
    ld a,3
    ld [state],a
    call Clear
    ld hl,$98c8
    ld de,Missed
    call DrawText
    ld hl,$9943
    ld de,Retry
    call DrawText
    call Confirm
    ; A near-deadline checkpoint must still leave time for a clean retry.
    ; Roll back to at most 12:46 for L2 or 12:52 for L3.
    ld a,[checkpoint]
    ld l,a
    ld a,[checkpoint+1]
    ld h,a
    ld a,[level]
    dec a
    ld bc,2400
    jr z,.cap
    dec a
    ld bc,2760
    jr z,.compare
    ld bc,3120
.compare
    ld a,l
    sub c
    ld a,h
    sbc b
    jr nc,.cap
    ld b,h
    ld c,l
.cap
    ld a,c
    ld [seconds],a
    ld a,b
    ld [seconds+1],a
    ld a,[savedStars]
    ld [stars],a
    jp Intro

Delivered:
    ld a,4
    ld [state],a
    call Clear
    ld hl,$9886
    ld de,Shipmas
    call DrawText
    ld hl,$98e5
    ld de,Win
    call DrawText
    ld hl,$9926
    ld de,TimeText
    call DrawText
    ld hl,$9929
    call Time
    ld hl,$99a3
    ld de,Continue
    call DrawText
    call Confirm
    ld a,5
    ld [state],a
    call Clear
    ld hl,$9885
    ld de,GameName
    call DrawText
    ld hl,$9901
    ld de,Credits
    call DrawText
    ld hl,$9921
    ld de,License
    call DrawText
    ld hl,$99a3
    ld de,Restart
    call DrawText
    call Confirm
    jp Boot

Confirm:
    call On
.loop
    call Wait
    call Input
    ld a,[pressed]
    and $90
    jr z,.loop
    jp Off

Clear:
    ld hl,$9800
    ld bc,576
    xor a
Fill:
    ld d,a
.loop
    ld a,d
    ld [hli],a
    dec bc
    ld a,b
    or c
    jr nz,.loop
    ret
Copy:
    ld a,[hli]
    ld [de],a
    inc de
    dec bc
    ld a,b
    or c
    jr nz,Copy
    ret
DrawText:
    ld a,[de]
    and a
    ret z
    ld [hli],a
    inc de
    jr DrawText
Wait:
    ldh a,[$ff44]
    cp 144
    jr nc,Wait
.next
    ldh a,[$ff44]
    cp 144
    jr c,.next
    ret
Off:
    ldh a,[$ff40]
    bit 7,a
    ret z
    call Wait
    xor a
    ldh [$ff40],a
    ret
On:
    xor a
    ldh [$ff42],a
    ldh [$ff43],a
    ld a,$e4
    ldh [$ff47],a
    ld a,$d0
    ldh [$ff48],a
    ld a,$91
    ldh [$ff40],a
    ret
Input:
    ld hl,frame
    inc [hl]
    ld a,$20
    call Poll
    ld b,a
    ld a,$10
    call Poll
    swap a
    or b
    ld b,a
    ld a,[keys]
    cpl
    and b
    ld [pressed],a
    ld a,b
    ld [keys],a
    ld a,$30
    ldh [$ff00],a
    jp Music
Poll:
    ldh [$ff00],a
    REPT 4
        ldh a,[$ff00]
    ENDR
    cpl
    and 15
    ret

Position:
    ld a,[px]
    ld b,a
    ld a,[py]
    ld c,a
    ret
Tile:
    call PaintedTile
    and $7f
    ret
PaintedTile:
    ld a,b
    or c
    cp 64
    jr nc,.wall
    ld a,c
    rrca
    rrca
    ld h,a
    and $c0
    or b
    ld l,a
    ld a,h
    and 15
    or $d0
    ld h,a
    ld a,[hl]
    ret
.wall
    ld a,3
    ret
AddTime:
    ld hl,seconds
    ld a,[hl]
    add c
    ld [hli],a
    ld a,[hl]
    adc b
    ld [hl],a
    ret

Drive:
    call Position
    call Tile
    dec a
    cp 2
    ld a,1
    jr nc,.slow
    ld a,[keys]
    bit 4,a
    ld a,2
    jr nz,.set
    ld a,[frame]
    and 1
    inc a
    jr .set
.slow
    ld a,[keys]
    bit 4,a
    ld a,1
    jr nz,.set
    ld a,[frame]
    and 1
.set
    ld b,a
    ld a,[keys]
    bit 5,a
    jr z,.go
    ld a,[frame]
    and 3
    ret nz
    ld b,1
.go
    ld a,b
    and a
    ret z
    ld [speed],a
    ld a,[keys]
    ld e,a
    and 3
    jr z,.y
    dec a
    and 1
    ld [face],a
    ld a,[speed]
    bit 1,e
    jr z,.xstep
    cpl
    inc a
.xstep
    ld hl,sx
    add [hl]
    push de
    ld d,a
    call Position
    ld a,d
    cp 16
    jr c,.xok
    inc b
    bit 7,d
    jr z,.xtest
    dec b
    dec b
.xtest
    call Tile
    cp 3
    jr z,.xdone
    cp 5
    jr z,.xdone
.xok
    ld a,b
    ld [px],a
    ld a,d
    and 15
    ld [sx],a
.xdone
    pop de
.y
    ld a,e
    and 12
    ret z
    ld a,2
    bit 3,e
    jr z,.up
    inc a
.up
    ld [face],a
    ld a,[speed]
    bit 2,e
    jr z,.ystep
    cpl
    inc a
.ystep
    ld hl,sy
    add [hl]
    ld d,a
    call Position
    ld a,d
    cp 16
    jr c,.yok
    inc c
    bit 7,d
    jr z,.ytest
    dec c
    dec c
.ytest
    call Tile
    cp 3
    ret z
    cp 5
    ret z
.yok
    ld a,c
    ld [py],a
    ld a,d
    and 15
    ld [sy],a
    ret

INCLUDE "game/video.asm"
INCLUDE "game/music.asm"

SECTION "DataArt", ROM0[$1100]
TitleTiles: INCBIN "build/title.2bpp"
TitleMap: INCBIN "build/title.bin"
Street: INCBIN "build/street.2bpp"
StreetEnd:
Stage: db "DELIVERY  ",0
Makati: db "  MAKATI / AYALA",0
Kalayaan: db "KALAYAAN OVERPASS",0
BGC: db " BGC / HIGH ST",0
Deadline: db "SHIPMAS BY 1 PM",0
HUD: db "L0  12:00:00    00",0
Goal: db "NEXT  FLAG",0
FinalGoal: db "NEXT  SHIPMAS",0
Missed: db "LATE",0
Retry: db "START TO RETRY",0
Shipmas: db "SHIPMAS",0
Win: db "DELIVERED!",0
TimeText: db "12:00 PM",0
Continue: db "START  CREDITS",0
GameName: db "LAST MILE",0
Credits: db "(c) OpenStreetMap",0
License: db "contributors, ODbL",0
Restart: db "START  REPLAY",0
INCLUDE "build/levels.asm"
