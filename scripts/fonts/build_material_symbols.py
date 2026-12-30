"""Build the icon font the app ships from the full Material Symbols font.

The full variable font is 4 MB. The app draws every icon at the regular weight
and grade and varies only the fill (a pinned column) and the optical size
(which browsers set from the icon's size), so the weight and grade axes are
fixed. All icons stay, because administrators choose them freely.

    npm pack @fontsource-variable/material-symbols-outlined@6.0.0   # and unpack it
    pip install fonttools brotli
    python scripts/fonts/build_material_symbols.py \
        package/files/material-symbols-outlined-icons-full-normal.woff2
"""

import sys
from pathlib import Path

from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

OUT = (
    Path(__file__).resolve().parents[2]
    / "frontend/src/assets/fonts/material-symbols-outlined.woff2"
)

if __name__ == "__main__":
    font = instancer.instantiateVariableFont(TTFont(sys.argv[1]), {"wght": 400, "GRAD": 0})
    font.flavor = "woff2"
    font.save(OUT)
    print(f"{OUT.name}: {OUT.stat().st_size:,} bytes")
