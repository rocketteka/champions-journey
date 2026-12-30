"""Make the 2D/3D lesson timeline from reviewed source pages and placements.
Usage: python3 scripts/prepare-build-lesson.py <slug> <Russian title> [skipped overview pages]
"""
import json,sys
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
slug,title=sys.argv[1:3]; skipped={int(n) for n in sys.argv[3:]}
folder=ROOT/'artifacts/dinosaurs'/slug
images=json.loads((folder/'image-index.json').read_text())
parts=json.loads((folder/'placements.json').read_text())
geometry=sorted({p['step'] for p in parts})
events=json.loads((folder/'part-states.json').read_text()) if (folder/'part-states.json').exists() else []
assert all(p not in skipped for p in geometry),'Cannot skip a page with new geometry'
timeline=[];steps=[]
for im in images:
 page=im['sourcePage']
 if page in skipped:continue
 g=sum(p<=page for p in geometry)-1
 assert g>=0
 frame={'n':len(steps)+1,'sourcePage':page,'modelStep':g,'addsParts':page in geometry}
 states={}
 for event in sorted(events,key=lambda e:e['page']):
  if event['page']<=page:states[event['id']]={k:v for k,v in event.items() if k!='page'}
 if states:frame['partStates']=list(states.values())
 if not frame['addsParts']:frame['hint']='Сверь сборку с изображением перед следующим шагом.'
 if any(e['page']==page for e in events):frame['hint']='Повтори перемещение деталей, показанное на изображении.'
 timeline.append(frame)
 steps.append({**frame,'image':{'src':im['image'],'src2x':im['image'],'w':im['w'],'h':im['h']},'parts':[]})
lesson={'id':slug,'title':title,'course':'Мир динозавров','summary':'LEGO Education WeDo 2.0 · набор 45300-1','tabs':[{'id':'build','title':'Собираем','kind':'build','steps':steps}]}
extras=folder/'additional-parts.json'
if extras.exists():
 lesson['additionalParts']=json.loads(extras.read_text())
 if slug=='pteranodon':lesson['summary']+=' · дополнительно: 1 красная ось 2L'
(folder/'timeline.json').write_text(json.dumps(timeline,ensure_ascii=False,indent=2)+'\n')
out=ROOT/'public/lessons'/slug;out.mkdir(parents=True,exist_ok=True)
(out/'lesson.json').write_text(json.dumps(lesson,ensure_ascii=False,indent=2)+'\n')
print(f'{slug}: {len(steps)} canonical frames, {len(geometry)} geometry steps')
