; Prepare wrapped 2x2 tile writes while the LCD is busy.
Row:
    ld a,[px]
    sub 6
    ld b,a
    REPT 13
        call Queue
        inc b
    ENDR
    ret
Queue:
    call PaintedTile
    bit 7,a
    jr z,.plain
    ld a,20 ; illuminated breadcrumb at tile 208
    jr .normal
.plain
    cp 6
    jr nz,.normal
    ld a,[level]
    dec a
    ld a,6
    jr z,.normal
    ld a,[level]
    add 7
.normal
    add a
    add a
    add 128
    ld h,a
    ld a,b
    and 15
    add a
    ld l,a
    ld a,c
    rrca
    rrca
    and $c0
    or l
    ld [de],a
    inc e
    ld a,c
    rrca
    rrca
    and 3
    or $98
    ld [de],a
    inc e
    ld a,h
    ld [de],a
    inc e
    inc a
    ld [de],a
    inc e
    ret

; IME stays off. Borrow SP to read 4 bytes per metatile in six cycles.
Flush:
    and a
    ret z
    ld d,a
    ld [$c268],sp
    ld sp,stripe
.loop
    pop hl
    pop bc
    ld [hl],c
    inc l
    ld [hl],b
    ld a,l
    add 31
    ld l,a
    ld a,b
    inc a
    ld [hli],a
    inc a
    ld [hl],a
    dec d
    jr nz,.loop
    ld a,[$c268]
    ld l,a
    ld a,[$c269]
    ld h,a
    ld sp,hl
    ret

DMA:
    ld a,HIGH(objects)
    ldh [$ff46],a
    ld a,40
.wait
    dec a
    jr nz,.wait
    ret
DMAEnd:

Display:
    ld a,[scrollX]
    ldh [$ff43],a
    ld a,[scrollY]
    ldh [$ff42],a
    ld a,[$c270]
    ld [$9c28],a
    ld a,[$c271]
    ld [$9c29],a
    ld a,[$c273]
    ld [$9c2b],a
    ld a,[$c274]
    ld [$9c2c],a
    ld a,[$c275]
    ld [$9c31],a
    ld a,[$c276]
    ld [$9c32],a
    ld a,[$c277]
    ld [$9c05],a
    ld hl,flash
    ld a,[hl]
    and a
    ld a,$e4
    jr z,.pal
    dec [hl]
    bit 1,[hl]
    jr z,.pal
    ld a,$90
.pal
    ldh [$ff47],a
    jp $ff80

Time:
    ld a,[seconds]
    ld c,a
    ld a,[seconds+1]
    ld b,a
    ld d,0
.minute
    ld a,c
    sub 60
    ld e,a
    ld a,b
    sbc 0
    jr c,.done
    ld b,a
    ld c,e
    inc d
    jr .minute
.done
    ld a,d
Digits:
    ld b,'0'-1
.tens
    inc b
    sub 10
    jr nc,.tens
    add '0'+10
    ld [hl],b
    inc hl
    ld [hli],a
    ret

Scene:
    ld hl,$c270
    call Time
    inc hl
    ld a,c
    call Digits
    ld a,[stars]
    call Digits
    ld a,[px]
    swap a
    and $f0
    ld hl,sx
    add [hl]
    sub 80
    ld [scrollX],a
    ld a,[py]
    swap a
    and $f0
    ld hl,sy
    add [hl]
    sub 64
    ld [scrollY],a
    ld a,[face]
    add a
    add a
    add 172
    ld de,objects
    ld bc,$5048
    call Sprite
    call Traffic
    call Position
    ld a,[gx]
    sub b
    ld e,0
    jr nc,.east
    inc e
    cpl
    inc a
.east
    ld b,a
    ld a,[gy]
    sub c
    ld d,3
    jr nc,.south
    dec d
    cpl
    inc a
.south
    ld c,a
    add a
    cp b
    jr c,.arrow
    ld a,b
    add a
    cp c
    jr nc,.diag
    ld e,d
    jr .arrow
.diag
    sla e
    ld a,d
    add e
    add 2
    ld e,a
.arrow
    ld a,e
    add 196
    ld [$c277],a
    ret

; Four consecutive 8x8 patterns, BC = OAM X/Y.
Sprite:
    ld h,a
    REPT 2
        ld a,c
        ld [de],a
        inc e
        ld a,b
        ld [de],a
        inc e
        ld a,h
        ld [de],a
        inc e
        inc h
        xor a
        ld [de],a
        inc e
        ld a,c
        ld [de],a
        inc e
        ld a,b
        add 8
        ld [de],a
        inc e
        ld a,h
        ld [de],a
        inc e
        inc h
        xor a
        ld [de],a
        inc e
        ld a,c
        add 8
        ld c,a
    ENDR
    ret

; One horizontal lane per car, reverse at the end of the road.
Traffic:
    ld a,[level]
    add 2
    ld hl,cars
.next
    push af
    push hl
    push de
    ld e,a
    ld a,[hli]
    ld b,a
    ld a,[hli]
    ld c,a
    ld a,[hl]
    ld d,a
    and a
    jr z,.spawn
    ld a,[px]
    sub b
    add 6
    cp 13
    jr nc,.spawn
    ld a,[py]
    sub c
    add 4
    cp 9
    jr nc,.spawn
    inc d
    bit 4,d
    jr z,.store
    res 4,d
    inc b
    bit 7,d
    jr z,.road
    dec b
    dec b
.road
    call Tile
    dec a
    cp 2
    jr c,.store
    dec b
    bit 7,d
    jr z,.reverse
    inc b
    inc b
.reverse
    ld a,d
    xor $80
    ld d,a
    jr .store
.spawn
    ld a,[frame]
    add e
    and 7
    sub 4
    ld hl,py
    add [hl]
    ld c,a
    ld a,[frame]
    rrca
    rrca
    rrca
    xor e
    and 1
    ld d,$40
    ld a,[px]
    jr z,.west
    ld d,$c0
    add 10
.west
    sub 5
    ld b,a
    call Tile
    dec a
    cp 2
    jr c,.store
    ld d,0
.store
    ld a,d
    pop de
    pop hl
    ld [hl],b
    inc hl
    ld [hl],c
    inc hl
    ld [hli],a
    push hl
    and a
    jr z,.hidden
    ld h,a
    and 15
    bit 7,h
    jr z,.offset
    xor 15
.offset
    swap b
    ld l,a
    ld a,b
    and $f0
    add l
    ld b,a
    ld a,[scrollX]
    ld l,a
    ld a,b
    sub l
    ld b,a
    ld a,c
    swap a
    and $f0
    add 16
    ld c,a
    ld a,[scrollY]
    ld l,a
    ld a,c
    sub l
    ld c,a
    sub 72-11
    cp 23
    jr nc,.draw
    ld a,b
    sub 80-11
    cp 23
    jr nc,.draw
    ld a,[flash]
    and a
    jr nz,.draw
    ld a,55
    ld [flash],a
    push bc
    ld bc,15
    call AddTime
    call Crash
    pop bc
.draw
    ld a,188
    bit 7,h
    jr z,.emit
    add 4
    jr .emit
.hidden
    ld bc,0
    ld a,188
.emit
    call Sprite
    pop hl
    pop af
    dec a
    jp nz,.next
    ret
