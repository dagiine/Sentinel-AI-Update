"""
QR Code SVG generator for SENTINEL AI.
Uses `qrcode` when available, with a self-contained ISO 18004 pure-Python
fallback (Byte mode, ECC Level L, Versions 1-6) so QR codes render crisply
and offline without leaking pairing URLs to third-party web APIs.
"""

from __future__ import annotations

import html
from typing import List


# GF(256) tables for Reed-Solomon ECC (polynomial 0x11D)
_GF_EXP = [0] * 512
_GF_LOG = [0] * 256
_x = 1
for _i in range(255):
    _GF_EXP[_i] = _x
    _GF_LOG[_x] = _i
    _x <<= 1
    if _x & 0x100:
        _x ^= 0x11D
for _i in range(255, 512):
    _GF_EXP[_i] = _GF_EXP[_i - 255]

# Version configs for ECC Level L: (version, total_data_bytes, ecc_bytes_per_block, alignment_centers)
_VERSION_SPECS_L = [
    (1, 19, 7, []),
    (2, 34, 10, [6, 18]),
    (3, 55, 15, [6, 22]),
    (4, 80, 20, [6, 26]),
    (5, 108, 26, [6, 30]),
    (6, 136, 18, [6, 34]),  # 2 blocks of 68 data + 18 ecc each
]


def _gf_mul(a: int, b: int) -> int:
    if a == 0 or b == 0:
        return 0
    return _GF_EXP[_GF_LOG[a] + _GF_LOG[b]]


def _rs_generator(degree: int) -> List[int]:
    poly = [1]
    for i in range(degree):
        next_poly = [0] * (len(poly) + 1)
        factor = _GF_EXP[i]
        for j, coeff in enumerate(poly):
            next_poly[j] ^= coeff
            next_poly[j + 1] ^= _gf_mul(coeff, factor)
        poly = next_poly
    return poly


def _rs_encode(data: List[int], ecc_count: int) -> List[int]:
    gen = _rs_generator(ecc_count)
    res = list(data) + [0] * ecc_count
    for i in range(len(data)):
        coef = res[i]
        if coef != 0:
            for j in range(1, len(gen)):
                res[i + j] ^= _gf_mul(gen[j], coef)
    return res[len(data) :]


def _encode_bits_and_codewords(payload: bytes) -> tuple[int, List[int]]:
    length = len(payload)
    # 4-bit mode (0100 byte) + 8-bit char count (versions 1..9) + payload bits + 4-bit terminator
    needed_bytes = 2 + length
    chosen = None
    for ver, data_cap, ecc_per_block, align in _VERSION_SPECS_L:
        if needed_bytes <= data_cap:
            chosen = (ver, data_cap, ecc_per_block, align)
            break
    if chosen is None:
        raise ValueError("QR payload too long for pure-Python v1-v6 encoder")

    ver, data_cap, ecc_per_block, _ = chosen
    bits: List[int] = [0, 1, 0, 0]  # Byte mode
    for b in range(7, -1, -1):
        bits.append((length >> b) & 1)
    for byte in payload:
        for b in range(7, -1, -1):
            bits.append((byte >> b) & 1)

    max_bits = data_cap * 8
    term_len = min(4, max_bits - len(bits))
    bits.extend([0] * term_len)
    while len(bits) % 8 != 0:
        bits.append(0)

    codewords: List[int] = []
    for i in range(0, len(bits), 8):
        val = 0
        for j in range(8):
            val = (val << 1) | bits[i + j]
        codewords.append(val)

    pad_bytes = [0xEC, 0x11]
    pad_idx = 0
    while len(codewords) < data_cap:
        codewords.append(pad_bytes[pad_idx % 2])
        pad_idx += 1

    if ver == 6:
        b1 = codewords[:68]
        b2 = codewords[68:]
        e1 = _rs_encode(b1, ecc_per_block)
        e2 = _rs_encode(b2, ecc_per_block)
        final = []
        for i in range(68):
            final.append(b1[i])
            final.append(b2[i])
        for i in range(ecc_per_block):
            final.append(e1[i])
            final.append(e2[i])
    else:
        ecc = _rs_encode(codewords, ecc_per_block)
        final = codewords + ecc

    return ver, final


def _build_qr_matrix(text: str) -> List[List[bool]]:
    payload = text.encode("utf-8")
    ver, codewords = _encode_bits_and_codewords(payload)
    size = 17 + 4 * ver
    grid: List[List[int | None]] = [[None] * size for _ in range(size)]
    reserved: List[List[bool]] = [[False] * size for _ in range(size)]

    def set_mod(r: int, c: int, val: int, is_res: bool = True) -> None:
        if 0 <= r < size and 0 <= c < size:
            grid[r][c] = val
            if is_res:
                reserved[r][c] = True

    def place_finder(r0: int, c0: int) -> None:
        for dr in range(-1, 8):
            for dc in range(-1, 8):
                r, c = r0 + dr, c0 + dc
                if not (0 <= r < size and 0 <= c < size):
                    continue
                if dr in (-1, 7) or dc in (-1, 7):
                    set_mod(r, c, 0)
                elif dr in (0, 6) or dc in (0, 6) or (2 <= dr <= 4 and 2 <= dc <= 4):
                    set_mod(r, c, 1)
                else:
                    set_mod(r, c, 0)

    place_finder(0, 0)
    place_finder(0, size - 7)
    place_finder(size - 7, 0)

    # Alignment patterns
    align_centers = next(a for v, _, _, a in _VERSION_SPECS_L if v == ver)
    for r0 in align_centers:
        for c0 in align_centers:
            if reserved[r0][c0]:
                continue
            for dr in range(-2, 3):
                for dc in range(-2, 3):
                    val = 1 if (abs(dr) == 2 or abs(dc) == 2 or (dr == 0 and dc == 0)) else 0
                    set_mod(r0 + dr, c0 + dc, val)

    # Timing patterns
    for i in range(8, size - 8):
        bit = 1 if i % 2 == 0 else 0
        if not reserved[6][i]:
            set_mod(6, i, bit)
        if not reserved[i][6]:
            set_mod(i, 6, bit)

    # Dark module & format info placeholders
    set_mod(4 * ver + 9, 8, 1)
    for i in range(9):
        if i != 6:
            reserved[8][i] = True
            reserved[i][8] = True
    for i in range(8):
        reserved[8][size - 1 - i] = True
        reserved[size - 1 - i][8] = True

    # Place data bits in zig-zag columns
    all_bits: List[int] = []
    for cw in codewords:
        for b in range(7, -1, -1):
            all_bits.append((cw >> b) & 1)

    bit_idx = 0
    col = size - 1
    upward = True
    while col > 0:
        if col == 6:
            col -= 1
        rows = range(size - 1, -1, -1) if upward else range(size)
        for r in rows:
            for dc in (0, -1):
                c = col + dc
                if not reserved[r][c]:
                    bit = all_bits[bit_idx] if bit_idx < len(all_bits) else 0
                    bit_idx += 1
                    grid[r][c] = bit
        upward = not upward
        col -= 2

    def mask_cond(mask_id: int, r: int, c: int) -> bool:
        if mask_id == 0:
            return (r + c) % 2 == 0
        if mask_id == 1:
            return r % 2 == 0
        if mask_id == 2:
            return c % 3 == 0
        if mask_id == 3:
            return (r + c) % 3 == 0
        if mask_id == 4:
            return ((r // 2) + (c // 3)) % 2 == 0
        if mask_id == 5:
            return ((r * c) % 2 + (r * c) % 3) == 0
        if mask_id == 6:
            return (((r * c) % 2) + ((r * c) % 3)) % 2 == 0
        return (((r + c) % 2) + ((r * c) % 3)) % 2 == 0

    def apply_format(mat: List[List[int]], mask_id: int) -> None:
        # ECC L (01) + 3-bit mask_id -> 15-bit BCH format string masked with 0x5412
        data5 = (0b01 << 3) | mask_id
        rem = data5 << 10
        gen = 0b10100110111
        for shift in range(14, 9, -1):
            if (rem >> shift) & 1:
                rem ^= gen << (shift - 10)
        fmt = ((data5 << 10) | rem) ^ 0x5412

        for i in range(6):
            mat[8][i] = (fmt >> (14 - i)) & 1
            mat[size - 1 - i][8] = (fmt >> i) & 1
        mat[8][7] = (fmt >> 8) & 1
        mat[8][8] = (fmt >> 7) & 1
        mat[7][8] = (fmt >> 6) & 1
        for i in range(6):
            mat[5 - i][8] = (fmt >> (5 - i)) & 1
        for i in range(8):
            mat[8][size - 8 + i] = (fmt >> (7 - i)) & 1

    def penalty(mat: List[List[int]]) -> int:
        score = 0
        for r in range(size):
            run = 1
            for c in range(1, size):
                if mat[r][c] == mat[r][c - 1]:
                    run += 1
                    if run == 5:
                        score += 3
                    elif run > 5:
                        score += 1
                else:
                    run = 1
        for c in range(size):
            run = 1
            for r in range(1, size):
                if mat[r][c] == mat[r - 1][c]:
                    run += 1
                    if run == 5:
                        score += 3
                    elif run > 5:
                        score += 1
                else:
                    run = 1
        for r in range(size - 1):
            for c in range(size - 1):
                s = mat[r][c] + mat[r][c + 1] + mat[r + 1][c] + mat[r + 1][c + 1]
                if s in (0, 4):
                    score += 3
        return score

    best_mat: List[List[int]] = []
    best_score = 10**9
    for mid in range(8):
        cand = [
            [
                (grid[r][c] or 0) ^ (1 if (not reserved[r][c] and mask_cond(mid, r, c)) else 0)
                for c in range(size)
            ]
            for r in range(size)
        ]
        apply_format(cand, mid)
        sc = penalty(cand)
        if sc < best_score:
            best_score = sc
            best_mat = cand

    return [[bool(cell) for cell in row] for row in best_mat]


def generate_qr_svg(data: str, box_size: int = 6, border: int = 3) -> str:
    """
    Generate a clean inline SVG QR code for `data`.
    Uses `qrcode` package when installed, otherwise falls back to the
    built-in pure-Python QR encoder.
    """
    try:
        import qrcode  # type: ignore

        qr = qrcode.QRCode(
            version=None,
            error_correction=qrcode.constants.ERROR_CORRECT_L,
            box_size=1,
            border=0,
        )
        qr.add_data(data)
        qr.make(fit=True)
        matrix = qr.get_matrix()
    except Exception:
        matrix = _build_qr_matrix(data)

    n = len(matrix)
    total = (n + border * 2) * box_size
    rects: List[str] = []
    for r, row in enumerate(matrix):
        for c, on in enumerate(row):
            if on:
                x = (c + border) * box_size
                y = (r + border) * box_size
                rects.append(f'<rect x="{x}" y="{y}" width="{box_size}" height="{box_size}" />')

    body = "".join(rects)
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {total} {total}" '
        f'width="196" height="196" role="img" aria-label="{html.escape("Холболтын QR код")}" '
        f'style="display:block; margin:0 auto; background:#FFFFFF; border:1px solid #E1E6EC; border-radius:6px;">'
        f'<rect width="100%" height="100%" fill="#FFFFFF" />'
        f'<g fill="#1E3A5F">{body}</g>'
        f"</svg>"
    )
