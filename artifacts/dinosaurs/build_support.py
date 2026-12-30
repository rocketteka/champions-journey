"""Shared LDraw writer and WeDo 45300 inventory validation for reconstructed builds."""
from pathlib import Path
from collections import Counter
import json

ROOT = Path(__file__).resolve().parent
I=(1,0,0,0,1,0,0,0,1)
R90=(0,0,1,0,1,0,-1,0,0)
R180=(-1,0,0,0,1,0,0,0,-1)
R270=(0,0,-1,0,1,0,1,0,0)

def matrix(x,y,z):
    return tuple(v for row in zip(x,y,z) for v in row)

class Model:
    def __init__(self,slug,title,additional_quantities=None):
        self.slug=slug
        self.title=title
        self.additional_quantities=additional_quantities or {}
        self.parts=[]
        self.states=[]
        self.custom={}

    def geometry(self,index,name,description,lines):
        self.parts[index]['geometry']=name
        self.custom[name]=[f'0 FILE {name}',f'0 {description}',*lines]

    def add(self,page,part,color,x,y,z,rotation=I):
        self.parts.append(dict(step=page,part=str(part),color=color,
            position=[x,y,z],rotation=list(rotation)))
        return len(self.parts)-1

    def state(self,index,page,position=None,rotation=None,visible=True):
        p=self.parts[index]
        p['instance']=f'build-part-{index:04d}.ldr'
        self.states.append(dict(page=page,id=p['instance'],visible=visible,
            position=list(position if position is not None else p['position']),
            rotation=list(rotation if rotation is not None else p['rotation'])))

    def write(self):
        inventory=json.loads((ROOT/'wedo-45300-inventory.json').read_text())['parts']
        available={(p['part'],p['color']):p['quantity'] for p in inventory}
        for key,extra in self.additional_quantities.items():
            if key not in available or not isinstance(extra,int) or extra<1:raise ValueError('Extras must be existing WeDo part/color combinations')
            available[key]+=extra
        counts=Counter(('57909b' if p['part']=='57909' else p['part'],p['color']) for p in self.parts)
        for key,count in counts.items():
            if key not in available or count>available[key]:
                raise ValueError(f'{self.slug}: outside one WeDo Core Set: {key}: {count}, available {available.get(key,0)}')
        lines=[f'0 {self.title} - WeDo 2.0 reconstruction',f'0 Name: {self.slug}.ldr',
            '0 !CATEGORY Animal','0 // Reconstructed from supplied RoboRISEit instruction images.']
        if self.states or self.custom:lines.insert(0,f'0 FILE {self.slug}.ldr')
        previous=None
        for p in sorted(self.parts,key=lambda p:p['step']):
            if previous!=p['step']:
                if previous is not None:lines.append('0 STEP')
                lines.append(f"0 // Source image {p['step']:02d}")
                previous=p['step']
            values=[p['color'],*p['position'],*p['rotation']]
            ref=p.get('instance',p.get('geometry',f"{p['part']}.dat"))
            lines.append('1 '+' '.join(f'{v:.6f}'.rstrip('0').rstrip('.') if isinstance(v,float) else str(v) for v in values)+f' {ref}')
        for p in self.parts:
            if 'instance' in p:
                ref=p.get('geometry',f"{p['part']}.dat")
                lines.extend([f"0 FILE {p['instance']}",f"0 {p['part']} physical part",f"1 16 0 0 0 1 0 0 0 1 0 0 0 1 {ref}"])
        for custom in self.custom.values():lines.extend(custom)
        folder=ROOT/self.slug;folder.mkdir(parents=True,exist_ok=True)
        if self.states:
            (folder/f'{self.slug}-steps.mpd').write_text('\n'.join(lines)+'\n')
            final={s['id']:s for s in sorted(self.states,key=lambda s:s['page'])}
            removed={key for key,state in final.items() if not state['visible']}
            lines=[line for line in lines if not (line.startswith('1 ') and line.split()[-1] in removed)]
        (folder/f'{self.slug}.ldr').write_text('\n'.join(lines)+'\n')
        (folder/'placements.json').write_text(json.dumps(self.parts,indent=2)+'\n')
        if self.states:(folder/'part-states.json').write_text(json.dumps(self.states,indent=2)+'\n')
        print(f'{self.slug}: {len(self.parts)} parts in {len(set(p["step"] for p in self.parts))} geometry steps, WeDo inventory valid' + (' with declared extras' if self.additional_quantities else ''))
        if self.additional_quantities:(folder/'additional-parts.json').write_text(json.dumps([{'part':p,'color':c,'quantity':n} for (p,c),n in self.additional_quantities.items()],indent=2)+'\n')
