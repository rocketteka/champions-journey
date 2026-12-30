"""Reconstruct the recovered Dimetrodon instruction images in LDraw units.

X runs from nose to tail. Y points down. Z runs across the body.
Every placement is attributed to its source image number.
"""
from pathlib import Path
import json

ROOT = Path(__file__).resolve().parent
I = (1, 0, 0, 0, 1, 0, 0, 0, 1)
R90 = (0, 0, 1, 0, 1, 0, -1, 0, 0)
R180 = (-1, 0, 0, 0, 1, 0, 0, 0, -1)
parts = []

def add(step, part, color, x, y, z, rotation=I):
    parts.append(dict(step=step, part=str(part), color=color,
                      position=[x,y,z], rotation=list(rotation)))

# 1: two adjacent 2 x 16 black plates.
for z in (-20, 20):
    add(1, 4282, 0, 150, 0, z)
# 2–5: nose plates and cross-members, resolved from subsequent assembled views.
add(2, 32059, 27, 30, -8, 0, R90)
add(2, 64799, 71, 110, -8, 0)
add(3, '3709b', 191, 170, -8, 0, R90)
for x in (70, 150):
    add(4, 3738, 10, x, -16, 0, R90)
add(5, 32059, 27, 10, -16, 0, R90)
# 6–10: supports for the head and its hinge.
for z in (-10,10):
    add(6, 3010, 322, 30, -40, z)
for z in (-40,40):
    add(7, 3001, 322, 50, -40, z)
for z in (-10,10):
    add(8, 3665, 191, -20, -40, z, R90)
add(9, 92013, 43, -10, -64, 0, R180)
for z in (-30,30):
    add(10, 60481, 71, 0, -64, z, R90)

# 12–18: side rails, transverse motor and the two walking cranks.
add(12, 3895, 27, 130, -40, 70)
add(13, 3895, 27, 130, -40, -70)
for x in (190,230):
    add(13, 2780, 0, x, -30, -60, R90)
add(13, 21980, 71, 210, -56, -40)
add(15, 4519, 71, 210, -30, -70, R90)
add(15, 10928, 72, 210, -30, -90)
add(16, 3737, 0, 170, -30, 0, R90)
for z in (-90,90):
    add(16, '3648b', 72, 170, -30, z)
# Crank pins: the two sides are opposite in phase.
add(17, 18651, 0, 180, -20, -90, (0,0,-1,0,1,0,1,0,0))
add(17, 18651, 0, 160, -40, 90, R90)
# 19–22: tail socket and the upper body supports.
add(19, 92013, 43, 270, -24, 0)
for z in (-30,30):
    add(20, 4286, 191, 260, -24, z, (0,0,-1,0,1,0,1,0,0))
add(21, 3743, 15, 260, -32, 0, R90)
for x in (50,130):
    for z in (-60,60):
        add(22, 3001, 191, x, -64, z)
add(23, '19071c01', 15, 90, -112, 0, R90)
# 24 connects the motor cable. 25–30 finish the two mounting rails.
add(25, 4286, 191, 20, -88, -10)
add(25, 4286, 191, 20, -88, 10, R180)
for z in (-50,50):
    add(26, 3700, 27, 30, -88, z)
for z in (-70,70):
    add(27, 2458, 71, 150, -88, z, R180 if z>0 else I)
for z in (-70,70):
    add(28, 3701, 27, 90, -88, z)
for z in (-70,70):
    add(29, 2458, 71, 30, -88, z, R180 if z>0 else I)
for z in (-60,60):
    add(30, 32001, 191, 90, -96, z)

# Rigid transforms keep the walking linkage connected at its pin centres.
from math import hypot, sqrt

def matrix(x, y, z):
    return tuple(v for row in zip(x,y,z) for v in row)
def mv(m,v):
    return tuple(sum(m[3*i+j]*v[j] for j in range(3)) for i in range(3))
def plus(a,b): return tuple(x+y for x,y in zip(a,b))
def scale(a,k): return tuple(x*k for x in a)
def put(step,part,color,origin,rotation=I,offset=(0,0,0)):
    add(step,part,color,*plus(origin,mv(rotation,offset)),rotation)
def circles(a,r,b,s):
    dx,dy=b[0]-a[0],b[1]-a[1]
    d=hypot(dx,dy)
    q=(r*r-s*s+d*d)/(2*d)
    assert abs(q)<=r, 'Linkage cannot connect'
    h=sqrt(r*r-q*q)
    ux,uy=dx/d,dy/d
    return [(a[0]+q*ux-k*h*uy,a[1]+q*uy+k*h*ux) for k in (1,-1)]

for side, start, crank in [(1,31,(160,-40)),(-1,38,(180,-20))]:
    A=(150,-78); F=(30,-78)
    B=max(circles(A,40,crank,60),key=lambda p:p[0])
    u=((A[0]-B[0])/40,(A[1]-B[1])/40,0)
    v=(u[1],-u[0],0)
    D=plus(plus((*B,0),scale(u,80)),scale(v,40))
    G=max(circles(F,40,D[:2],100),key=lambda p:p[1])
    # L beam: the third hole of its long arm rests on the fixed rear peg.
    arm=matrix(v,(0,0,1),u)
    add(start,32526,10,*B,side*90,arm)
    add(start,2780,0,*B,side*100,R90)
    down=((crank[0]-B[0])/60,(crank[1]-B[1])/60,0)
    back=(down[1],-down[0],0)
    rear=matrix(down,back,(0,0,-1))
    origin=plus((*crank,side*110),scale(back,-10))
    add(start+1,3702,27,*origin,rear)
    # Front foot, built from the five pieces shown together on page 34/41.
    down=((G[0]-F[0])/40,(G[1]-F[1])/40,0)
    back=(down[1],-down[0],0)
    foot=matrix(down,back,(0,0,-1))
    origin=plus(plus((*F,side*90),scale(down,20)),scale(back,-10))
    add(start+3,3701,27,*origin,foot)
    put(start+3,3710,15,origin,foot,(20,24,0))
    put(start+3,3743,15,origin,foot,(20,-8,0))
    # Inverted slope's bottom stud bridges the plate; its lip points to the toe.
    slope=matrix((0,0,1),back,scale(down,-1))
    add(start+3,4287,27,*plus(origin,scale(down,50)),slope)
    add(start+3,'3040b',27,*plus(plus(origin,scale(down,90)),scale(back,-24)),matrix((0,0,-1),back,down))
    linkdir=((D[0]-G[0])/100,(D[1]-G[1])/100,0)
    link=matrix((linkdir[1],-linkdir[0],0),(0,0,1),linkdir)
    add(start+5,32524,10,G[0]+60*linkdir[0],G[1]+60*linkdir[1],side*110,link)
    add(start+5,2780,0,*G,side*100,R90)
    # The axle end passes through the short arm; the pin end holds the link.
    add(start+5,3749,19,D[0],D[1],side*100,R90 if side>0 else (0,0,-1,0,1,0,1,0,0))

# 45–53: motion-sensor head, cheek plates, jaw and eyes.
# 57909 is the LDraw name of WeDo/BrickLink 57909b.
add(45,57909,72,-90,-64,0)
add(45,20844,71,-110,-88,0,R180)
for z in (-10,10):
    add(46,44728,15,-90,-96,z,I if z<0 else R180)
for side in (-1,1):
    face=matrix((1,0,0),(0,0,-side),(0,side,0))
    origin=(-70,-76,side*32)
    add(47,'3709b',191,*origin,face)
    fin=matrix((0,1,0),(0,0,-side),(-side,0,0))
    for x in (-60,-40):
        add(47,85984,191,x,-76,side*32,fin)
    add(50,'14769p01',15,-90,-76,side*40,face)
add(48,2654,0,-110,-40,0)
for z in (-10,10): add(48,'3023b',15,-130,-40,z)
add(48,'3023b',15,-140,-48,0,R90)
for z in (-10,10): add(49,93273,322,-90,-88,z,R90)

# 54–56: articulated tail.
add(54,32001,191,390,0,0)
add(54,57909,72,350,-24,0,R180)
add(54,'32064c',72,380,-24,0,R90)
for z in (-10,10): add(54,50950,27,420,-24,z,(0,0,-1,0,1,0,1,0,0))

# 57 is a preview. 58–74: sail built sideways, mounted above the hub.
add(58,'3069b',322,100,-120,0,R90)
fin=matrix((0,0,1),(1,0,0),(0,1,0))
plate=matrix((0,1,0),(1,0,0),(0,0,-1))
add(60,42022,27,138,-160,0,fin)
add(60,87087,15,138,-130,0,fin)
add(60,3710,15,162,-160,0,plate)
add(61,3666,15,130,-180,0,plate)
add(62,'3023b',15,120,-120,0,R90)
add(62,32530,0,120,-128,0,R90)
add(63,42022,27,106,-180,0,fin)
# Second support: its extra plate provides the spacing between the two feet.
add(65,3666,15,98,-180,0,plate)
add(65,'3023b',15,90,-140,0,plate)
add(65,'3023b',15,80,-120,0,R90)
add(65,32530,0,80,-128,0,R90)
add(65,42022,27,74,-180,0,fin)
add(67,3710,15,66,-200,0,plate)
add(68,42022,27,42,-160,0,fin)
add(69,42022,43,18,-140,0,fin)
# Rear triangular edge, five studs tall.
add(71,3700,27,170,-140,0,plate)
add(71,'3040b',27,194,-130,0,matrix((0,0,-1),(1,0,0),(0,-1,0)))
add(71,4287,27,170,-170,0,fin)
add(71,4287,27,194,-150,0,fin)

def write():
    from collections import Counter
    inventory = json.loads((ROOT.parent/'wedo-45300-inventory.json').read_text())['parts']
    available = {(p['part'],p['color']):p['quantity'] for p in inventory}
    counts = Counter(('57909b' if p['part']=='57909' else p['part'],p['color']) for p in parts)
    for key, count in counts.items():
        assert key in available, f'Part/color outside WeDo palette: {key}'
        assert count <= available[key], f'Quantity exceeds WeDo set: {key}: {count} > {available[key]}'
    lines = ['0 Dimetrodon - WeDo 2.0 reconstruction',
             '0 Name: dimetrodon.ldr',
             '0 !CATEGORY Animal',
             '0 // Source: RoboRISEit WeDo2 Dimetrodon, cached lesson 468',
             '0 // 74 source pages, 73 numbered steps; flexible cable routing is shown in 2D.']
    previous = None
    for p in sorted(parts, key=lambda p: p['step']):
        if p['step'] != previous:
            if previous is not None: lines.append('0 STEP')
            lines.append(f"0 // Source image {p['step']:02d}")
            previous = p['step']
        values = [p['color'], *p['position'], *p['rotation']]
        lines.append('1 ' + ' '.join(str(v) for v in values) + f" {p['part']}.dat")
    (ROOT/'dimetrodon.ldr').write_text('\n'.join(lines)+'\n')
    (ROOT/'placements.json').write_text(json.dumps(parts, indent=2)+'\n')
    print(f'Wrote {len(parts)} parts through source image {previous}.')

if __name__ == '__main__': write()
