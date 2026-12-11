from pathlib import Path
from PIL import Image, ImageDraw
from pypdf import PdfReader
import subprocess, json, shutil
root=Path(__file__).resolve().parent.parent
out=root/'tests/generated/pdf-pages'
out.mkdir(parents=True,exist_ok=True)
subprocess.run(['pdftoppm','-r','80','-png',str(root/'dist/manual.pdf'),str(out/'page')],check=True,stdout=subprocess.DEVNULL)
paths=sorted(out.glob('page-*.png'))
count=len(PdfReader(root/'dist/manual.pdf').pages)
assert len(paths)==count
thumbs=[]
for p in paths:
    im=Image.open(p).convert('RGB')
    # The PDF font must be embedded; cover ink provides a smoke check on rendering.
    assert im.getextrema()!=((255,255),(255,255),(255,255)),str(p)
    im.thumbnail((330,467))
    canvas=Image.new('RGB',(350,500),'#e8eef2')
    canvas.paste(im,((350-im.width)//2,8))
    ImageDraw.Draw(canvas).text((12,480),p.stem,fill='#345365')
    thumbs.append(canvas)
sheet=Image.new('RGB',(350*3,500*((len(thumbs)+2)//3)),'#e8eef2')
for i,im in enumerate(thumbs):sheet.paste(im,((i%3)*350,(i//3)*500))
sheet.save(root/'docs/manual-preview.png',optimize=True)
shutil.copyfile(root/'tests/generated/manual/results.json',root/'docs/test-results.json')
fonts=subprocess.run(['pdffonts',str(root/'dist/manual.pdf')],check=True,capture_output=True,text=True).stdout
assert 'yes' in fonts and ('WenQuanYi' in fonts or 'MicroHei' in fonts),fonts
print(fonts)
print(f'PASS all {count} PDF pages render; fonts embedded; contact-sheet preview saved.')
