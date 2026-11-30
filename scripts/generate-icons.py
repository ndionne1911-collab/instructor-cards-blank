"""Draw the Instructor Cards home-screen icons."""

from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1] / "public" / "icons"
TEAL = "#134e4a"
CREAM = "#f4efe6"
INK = "#134e4a"


def rounded_card(size: int, margin_ratio: float) -> Image.Image:
    image = Image.new("RGB", (size, size), TEAL)
    draw = ImageDraw.Draw(image)
    margin = int(size * margin_ratio)
    top = int(size * (margin_ratio + 0.04))
    bottom = size - int(size * (margin_ratio + 0.02))
    radius = max(8, int(size * 0.08))
    draw.rounded_rectangle((margin, top, size - margin, bottom), radius=radius, fill=CREAM)

    center_x = size // 2
    center_y = (top + bottom) // 2
    arm = int(size * 0.13)
    thickness = max(4, int(size * 0.05))
    draw.rounded_rectangle(
        (center_x - arm, center_y - thickness // 2, center_x + arm, center_y + thickness // 2),
        radius=thickness // 2,
        fill=INK,
    )
    draw.rounded_rectangle(
        (center_x - thickness // 2, center_y - arm, center_x + thickness // 2, center_y + arm),
        radius=thickness // 2,
        fill=INK,
    )
    return image


def main() -> None:
    ROOT.mkdir(parents=True, exist_ok=True)
    rounded_card(192, 0.16).save(ROOT / "icon-192.png")
    rounded_card(512, 0.16).save(ROOT / "icon-512.png")
    rounded_card(180, 0.16).save(ROOT / "apple-touch-icon.png")
    rounded_card(512, 0.28).save(ROOT / "icon-maskable-512.png")
    rounded_card(32, 0.12).save(ROOT.parent / "favicon.png")


if __name__ == "__main__":
    main()
