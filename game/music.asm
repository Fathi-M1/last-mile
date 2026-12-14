; Public-domain Jingle Bells, alternating bass and sleigh-bell noise.
Music:
    ld hl,effect
    ld a,[hl]
    and a
    jr z,.play
    dec [hl]
    ret
.play
    ld hl,beat
    ld a,[hl]
    and a
    jr z,.note
    dec [hl]
    ret
.note
    ld [hl],12
    ld hl,song
    ld a,[hl]
    inc a
    and 63
    ld [hl],a
    dec a
    and 63
    ld c,a
    ld b,0
    ld hl,Melody
    add hl,bc
    ld a,[hl]
    and a
    jr z,.bass
    ld d,a
    ld a,$40
    ldh [$ff11],a
    ld a,$62
    ldh [$ff12],a
    ld a,d
    ldh [$ff13],a
    ld a,$87
    ldh [$ff14],a
.bass
    bit 0,c
    ret nz
    ld hl,Bass
    srl c
    add hl,bc
    ld a,$80
    ldh [$ff16],a
    ld a,$42
    ldh [$ff17],a
    ld a,[hl]
    ldh [$ff18],a
    ld a,$86
    ldh [$ff19],a
    ld a,$21
    ldh [$ff21],a
    ld a,$15
    ldh [$ff22],a
    ld a,$80
    ldh [$ff23],a
    ret
Crash:
    ld a,10
    ld [effect],a
    ld a,$b2
    ldh [$ff21],a
    ld a,$54
    ldh [$ff22],a
    ld a,$80
    ldh [$ff23],a
    ret
Chime:
    ld a,8
    ld [effect],a
    ld a,$b1
    ldh [$ff17],a
    ld a,$c0
    ldh [$ff18],a
    ld a,$87
    ldh [$ff19],a
    ret
Fanfare:
    call Chime
    ld a,18
    ld [effect],a
    ld a,$94
    ldh [$ff12],a
    ld a,$ac
    ldh [$ff13],a
    ld a,$87
    ldh [$ff14],a
    ret

SECTION "DataScore", ROM0[$1000]
Melody:
    db 57,57,57,0,57,57,57,0,57,89,6,33,57,0,0,0
    db 68,68,68,68,68,57,57,57,57,33,33,57,33,0,89,0
    db 57,57,57,0,57,57,57,0,57,89,6,33,57,0,0,0
    db 68,68,68,68,68,57,57,57,89,89,68,33,6,0,0,0
Bass:
    REPT 2
        db 11,178,11,178,11,178,11,178,137,11,11,178,178,66,178,66
    ENDR
