"""从 public/icons/icon-512.png 生成 Poempulse 的小尺寸图标，依赖 Pillow。"""

from pathlib import Path

from PIL import Image


PUBLIC = Path(__file__).resolve().parents[1] / "public"
ICONS = PUBLIC / "icons"


def main() -> None:
    with Image.open(ICONS / "icon-512.png") as master:
        for size in (64, 180, 192):
            target = PUBLIC / "favicon.png" if size == 64 else ICONS / f"icon-{size}.png"
            master.resize((size, size), Image.Resampling.LANCZOS).save(target, optimize=True)


if __name__ == "__main__":
    main()
