"""Build the current website manual using only public synthetic results and plots."""
from pathlib import Path
import json, html, re
from xml.sax.saxutils import escape
from PIL import Image, ImageOps, ImageDraw
import cairosvg
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib import colors
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.enums import TA_CENTER
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, Image as RLImage, PageBreak, KeepTogether
from pypdf import PdfReader
ROOT=Path(__file__).resolve().parent.parent
OUT=ROOT/'dist'
GEN=ROOT/'tests/generated/manual'
data=json.loads((ROOT/'docs/manual.json').read_text(encoding='utf8'))
font=Path('/usr/share/fonts/truetype/wqy/wqy-microhei.ttc')
if not font.exists():
    raise RuntimeError('Install fonts-wqy-microhei before generating the manual.')
pdfmetrics.registerFont(TTFont('Body',str(font),subfontIndex=0))
pdfmetrics.registerFontFamily('Body',normal='Body',bold='Body',italic='Body',boldItalic='Body')
pdfmetrics.registerFont(TTFont('Latin','/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'))
body_chars=pdfmetrics.getFont('Body').face.charWidths
latin_chars=pdfmetrics.getFont('Latin').face.charWidths
def safe_markup(text):
    parts=re.split(r'(<[^>]+>)',text)
    for i in range(0,len(parts),2):
        out=[]
        for ch in parts[i]:
            if ord(ch) not in body_chars and ch not in '\n\r\t':
                if ord(ch) not in latin_chars:
                    raise ValueError(f'No font glyph for {ch!r} U+{ord(ch):04X}')
                out.append('<font name="Latin">'+ch+'</font>')
            else: out.append(ch)
        parts[i]=''.join(out)
    return ''.join(parts)

W=503.28
styles={
 'title':ParagraphStyle('title',fontName='Body',fontSize=23,leading=31,textColor=colors.HexColor('#193d54'),spaceAfter=13,wordWrap='CJK'),
 'h1':ParagraphStyle('h1',fontName='Body',fontSize=17,leading=24,textColor=colors.HexColor('#1b4e69'),spaceAfter=13,wordWrap='CJK'),
 'h2':ParagraphStyle('h2',fontName='Body',fontSize=11.4,leading=18,textColor=colors.HexColor('#1b4e69'),spaceBefore=9,spaceAfter=6,wordWrap='CJK'),
 'body':ParagraphStyle('body',fontName='Body',fontSize=9.8,leading=15.5,textColor=colors.HexColor('#2c4454'),spaceAfter=8,wordWrap='CJK'),
 'formula':ParagraphStyle('formula',fontName='Body',fontSize=10.3,leading=18,textColor=colors.HexColor('#164d6b'),backColor=colors.HexColor('#f0f5f8'),borderPadding=7,spaceBefore=5,spaceAfter=10,wordWrap='CJK'),
 'cell':ParagraphStyle('cell',fontName='Body',fontSize=9,leading=13.8,textColor=colors.HexColor('#2c4454'),wordWrap='CJK'),
 'caption':ParagraphStyle('caption',fontName='Body',fontSize=8.5,leading=13,textColor=colors.HexColor('#607988'),spaceBefore=4,spaceAfter=8,wordWrap='CJK'),
 'subtitle':ParagraphStyle('subtitle',fontName='Body',fontSize=10.5,leading=17,textColor=colors.HexColor('#607988'),spaceAfter=15,wordWrap='CJK')
}
# Render exact SVG chart outputs with the same Chinese font used for the PDF.
for src in GEN.glob('*.svg'):
    cairosvg.svg2png(url=str(src),write_to=str(src.with_suffix('.png')),output_width=1600,output_height=500)
# Identification figure: two lag plots above one full-width BIC plot.
ident=Image.new('RGB',(1600,750),'white')
for name,pos,size in [('single-pcf',(0,0),(800,375)),('single-pacf',(800,0),(800,375)),('single-bic',(0,375),(1600,375))]:
    im=Image.open(GEN/(name+'.png')).convert('RGB').resize(size,Image.Resampling.LANCZOS)
    ident.paste(im,pos)
ident.save(GEN/'single-identification.png')
def para(text,kind='body'):
    return Paragraph(safe_markup(text if kind=='formula' else escape(text)),styles[kind])
def chart(name,caption):
    im=Image.open(GEN/(name+'.png'))
    # Limit tall composite to preserve readable surrounding text.
    height=min(W*im.height/im.width,222)
    return KeepTogether([RLImage(str(GEN/(name+'.png')),width=W,height=height),para(caption,'caption')])
def make_table(info):
    rows=[[para(str(x),'cell') for x in info['headers']]]
    rows += [[para(str(x),'cell') for x in row] for row in info['rows']]
    t=Table(rows,colWidths=[W*f for f in info['widths']],repeatRows=1,hAlign='LEFT')
    t.setStyle(TableStyle([
      ('BACKGROUND',(0,0),(-1,0),colors.HexColor('#eaf2f6')),
      ('ROWBACKGROUNDS',(0,1),(-1,-1),[colors.white,colors.HexColor('#f8fafb')]),
      ('GRID',(0,0),(-1,-1),.4,colors.HexColor('#d7e1e7')),
      ('VALIGN',(0,0),(-1,-1),'TOP'),
      ('LEFTPADDING',(0,0),(-1,-1),7),('RIGHTPADDING',(0,0),(-1,-1),7),
      ('TOPPADDING',(0,0),(-1,-1),7),('BOTTOMPADDING',(0,0),(-1,-1),7)]))
    return [t,Spacer(1,8)]
story=[]
for n,page in enumerate(data['pages']):
    if n: story.append(PageBreak())
    story.append(para(page['title'],'title' if n==0 else 'h1'))
    if page.get('subtitle'): story.append(para(page['subtitle'],'subtitle'))
    for b in page['blocks']:
        if 'p' in b: story.append(para(b['p']))
        elif 'h2' in b: story.append(para(b['h2'],'h2'))
        elif 'formula' in b: story.append(para(b['formula'],'formula'))
        elif 'table' in b: story.extend(make_table(b['table']))
        elif 'figure' in b: story.append(chart(b['figure'],b['caption']))
def furniture(canvas,doc):
    canvas.saveState()
    canvas.setFont('Body',8)
    canvas.setFillColor(colors.HexColor('#708795'))
    canvas.drawString(46,813,'变形监测程序使用说明')
    canvas.drawRightString(549,813,'网页版 · '+data['date'])
    canvas.setStrokeColor(colors.HexColor('#d7e1e7'))
    canvas.line(46,803,549,803)
    canvas.drawString(46,28,'操作、原理与模拟数据测试')
    canvas.drawRightString(549,28,str(doc.page))
    canvas.restoreState()
doc=SimpleDocTemplate(str(OUT/'manual.pdf'),pagesize=(595.28,841.89),leftMargin=46,rightMargin=46,topMargin=49,bottomMargin=48,
 title=data['title'],author='Deformation Lab',subject='Current website manual and synthetic data verification')
doc.build(story,onFirstPage=furniture,onLaterPages=furniture)
reader=PdfReader(OUT/'manual.pdf')
assert len(reader.pages)==len(data['pages']),f'Unexpected page overflow: {len(reader.pages)} instead of {len(data["pages"])}'
texts=[p.extract_text() or '' for p in reader.pages]
for page,text in enumerate(texts,1):
    if '\x00' in text: print('Invalid glyph context',page,repr(text[max(0,text.index('\x00')-30):text.index('\x00')+30]))
assert all(len(t)>80 and '\x00' not in t for t in texts),'Blank or invalid PDF text'
full='\n'.join(texts)
for forbidden in ['原程序复核','旧版','旧算法','全数据分析','EX2_11','EX1_']:
    assert forbidden not in full,forbidden
for term in ['PCF','PACF','BIC','RMSE','0.115781','0.110311','HTTR','固定起点']:
    assert term in full,term
# Keep an editable current manual beside the builder.
md=['# '+data['title'],'',data['date'],'']
for page in data['pages']:
    md += ['## '+page['title'],'']
    for b in page['blocks']:
        if 'p' in b: md += [b['p'],'']
        elif 'h2' in b: md += ['### '+b['h2'],'']
        elif 'formula' in b: md += [b['formula'],'']
        elif 'table' in b:
            tb=b['table'];md += ['| '+' | '.join(tb['headers'])+' |','| '+' | '.join(['---']*len(tb['headers']))+' |']
            md += ['| '+' | '.join(row)+' |' for row in tb['rows']];md += ['']
        elif 'figure' in b: md += [b['caption'],'']
(ROOT/'docs/manual.md').write_text('\n'.join(md),encoding='utf8')
print(f'PASS manual.pdf: {len(reader.pages)} pages, {len(full)} text characters, {(OUT/"manual.pdf").stat().st_size} bytes')
