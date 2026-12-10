from pathlib import Path
import urllib.request, json, tarfile, io, hashlib, base64
root=Path(__file__).resolve().parents[1]
def get(url):return urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'Mozilla/5.0'}),timeout=60).read()
vendor=root/'dist'/'vendor';vendor.mkdir(parents=True,exist_ok=True)
info={'version':'6.1.0'}
for name,dest in [('dist/echarts.min.js','echarts.min.js'),('LICENSE','echarts-LICENSE.txt'),('NOTICE','echarts-NOTICE.txt')]:
    url='https://cdn.jsdelivr.net/npm/echarts@'+info['version']+'/'+name
    (vendor/dest).write_bytes(get(url))
base='https://cdn.sheetjs.com/xlsx-0.20.3/package/'
for name,dest in [('dist/xlsx.full.min.js','xlsx.full.min.js'),('LICENSE','sheetjs-LICENSE.txt')]:
    (vendor/dest).write_bytes(get(base+name))
for name,dest in [('dist/jszip.min.js','jszip.min.js'),('LICENSE.markdown','jszip-LICENSE.txt')]:
    (vendor/dest).write_bytes(get('https://cdn.jsdelivr.net/npm/jszip@3.10.1/'+name))
record={'echarts':info['version'],'sheetjs':'0.20.3','jszip':'3.10.1','files':{p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in vendor.iterdir() if p.is_file()}}
(root/'VENDOR.json').write_text(json.dumps(record,indent=2),encoding='utf-8')
print('Vendored ECharts '+info['version']+' and SheetJS 0.20.3 with local licenses.')
