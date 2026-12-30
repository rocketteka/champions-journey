"""Convert supplied building images and read printed step numbers for review.
Usage: python3 scripts/prepare-dinosaur-images.py arthropleura
Does not infer or publish missing 3D geometry.
"""
from pathlib import Path
from PIL import Image,ImageDraw
from io import BytesIO
import subprocess,csv,json,re,sys,hashlib
ROOT=Path(__file__).resolve().parents[1]
slug=sys.argv[1]
if not re.fullmatch(r'[a-z0-9-]+',slug):raise ValueError('Invalid model id')
folder=ROOT/'artifacts/dinosaurs'/slug
source=sorted((folder/'source').glob('*'), key=lambda p:(re.sub(r'\d+$','',p.stem),int(re.search(r'(\d+)$',p.stem)[1]) if re.search(r'(\d+)$',p.stem) else 0))
images=[p for p in source if p.suffix.lower() in ('.jpg','.jpeg','.png')]
out=folder/'instructions';out.mkdir(exist_ok=True)
records=[]
for index,path in enumerate(images):
 im=Image.open(path).convert('RGB')
 png=out/(path.stem+'.png')
 im.save(png,optimize=True)
 # The printed step number is large and positioned along the left edge.
 crop=im.crop((0,0,min(180,im.width),im.height));buf=BytesIO();crop.save(buf,format='PNG')
 result=subprocess.run(['tesseract','stdin','stdout','--psm','11','tsv'],input=buf.getvalue(),capture_output=True,check=True)
 candidates=[]
 for row in csv.DictReader(result.stdout.decode().splitlines(),delimiter='\t'):
  txt=row['text'].strip()
  if re.fullmatch(r'\d{1,3}',txt) and float(row['conf'])>=30 and int(row['height'])>=30 and int(row['left'])<100:
   candidates.append({'n':int(txt),'confidence':float(row['conf']),'x':int(row['left']),'y':int(row['top']),'height':int(row['height'])})
 records.append({'sourcePage':index+1,'source':path.name,'image':png.name,'w':im.width,'h':im.height,'numberCandidates':candidates,'sha256':hashlib.sha256(png.read_bytes()).hexdigest()})
(folder/'image-index.json').write_text(json.dumps(records,indent=2)+'\n')
# Review sheets keep page order, printed numbers, and part callouts visible.
for start in range(0,len(images),12):
 sheet=Image.new('RGB',(2400,1128),'#dce5ea');draw=ImageDraw.Draw(sheet)
 for local,path in enumerate(images[start:start+12]):
  im=Image.open(path).convert('RGB');im.thumbnail((600,337))
  x=(local%4)*600;y=(local//4)*376
  sheet.paste(im,(x,y+30));draw.text((x+12,y+8),f'Source page {start+local+1}: {path.stem}',fill='black')
 sheet.save(folder/f'review-{start+1:03d}.jpg',quality=90)
print(f'{slug}: {len(images)} PNGs prepared; printed step candidates saved for review')
