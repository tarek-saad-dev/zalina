#!/usr/bin/env python3
"""Generate site icons from the emblem in the original transparent logo.

Requires Pillow. Run from the repository root, then update layout metadata and
remove superseded generated icons. Filenames contain the first 12 SHA-256 hex
digits of the PNG bytes; encoder versions can change the resulting filenames.
"""
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from PIL import Image

source = Image.open('public/assets/zalina-logo-full.png').convert('RGBA')
# The original square canvas also contains the wordmark; retain only the
# complete emblem, including its gold frame and bottom ornament.
emblem = source.crop((92, 358, 514, 876))
for kind, size in [('icon', 32), ('apple', 180)]:
    canvas = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    mark = emblem.copy()
    mark.thumbnail((round(size * 0.9), round(size * 0.9)), Image.Resampling.LANCZOS)
    canvas.alpha_composite(mark, ((size - mark.width) // 2, (size - mark.height) // 2))
    output = BytesIO()
    canvas.quantize(colors=128, method=Image.Quantize.FASTOCTREE).save(
        output, format='PNG', optimize=True
    )
    data = output.getvalue()
    digest = sha256(data).hexdigest()
    path = Path(f'public/assets/zalina-{kind}-{size}.{digest[:12]}.png')
    path.write_bytes(data)
    print(f'{path}: {size}x{size}, {len(data)} bytes, sha256 {digest}')
