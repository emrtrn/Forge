"""Create full-resolution comparison pairs from independent V1 and V2 renders."""
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont

HERE=Path(__file__).resolve().parent
OUT=HERE/"renders"
TITLES={"three-quarter":"Ön ¾","side":"Tam yan","front":"Ön","rear":"Arka",
        "hood-fender":"Kaput ve çamurluk","cab-glass":"Kabin camı","wheel":"Ön tekerlek","cargo":"Kasa tahtaları"}
def face(size,bold=False):
    for path in (Path("C:/Windows/Fonts")/("segoeuib.ttf" if bold else "segoeui.ttf"),
                 Path("/usr/share/fonts/truetype/dejavu")/("DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf")):
        if path.exists():
            return ImageFont.truetype(str(path),size)
    return ImageFont.load_default(size=size)

def main():
    for name,title in TITLES.items():
        old=Image.open(OUT/f"V1_{name}.png").convert("RGB")
        new=Image.open(OUT/f"V2_{name}.png").convert("RGB")
        assert old.size==new.size==(1280,832)
        w,h=new.size
        proof=Image.new("RGB",(2*w+6,h+85),(27,35,39))
        draw=ImageDraw.Draw(proof)
        for x,label in ((0,"Doruk K-180"),(w+6,"Doruk K-180 V2")):
            draw.text((x+28,18),label,font=face(35,True),fill=(242,244,241))
            draw.text((x+w-26,39),title,font=face(23),fill=(181,202,210),anchor="rm")
        proof.paste(old,(0,85))
        proof.paste(new,(w+6,85))
        proof.save(OUT/f"compare_{name}.png")
if __name__=="__main__":
    main()

