"""Plesiosaurus: WeDo 45300 source pages, with reused temporary supports."""
import sys
from pathlib import Path
from math import sin,cos,pi
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from build_support import Model,I,R90,R180,R270,matrix
from flexible_parts import crossed_belt
m=Model('plesiosaurus','Plesiosaurus');add=m.add
# The motor runs along X. The four flippers turn about axes parallel to X.
add(1,3701,27,40,-40,-40,R90)
add(1,87083,72,10,-30,-40)
add(1,4185,43,20,-30,-40,R90)
add(1,'32123a',14,10,-30,-40,R90)
add(1,3702,27,60,-40,0,R90)
for z in (-60,-20):add(1,2780,0,50,-30,z)
add(2,3701,27,40,-40,40,R90)
for z in (20,60):add(2,2780,0,50,-30,z)
add(3,3738,10,50,-8,0,R90)
add(3,'4032a',10,50,-16,0)
for z in (-70,70):add(3,3666,15,100,-16,z)
add(5,21980,71,120,-56,0,R90)
add(5,'4032a',10,120,-64,0)
add(5,4519,71,90,-30,0)
add(5,32269,0,80,-30,0,R90)
add(6,4282,0,100,0,0)
for y in (-16,-8):add(6,'3023b',15,240,y,0,R90)
add(7,3706,0,140,-30,-40)
add(7,32270,0,80,-30,-40,R90)
add(7,59443,71,210,-30,-40,R90)
for z in (-40,40):add(9,'3023b',15,50,0,z,R90)
# Rear pulley carrier and crossed belt.
add(10,3702,27,240,-40,0,R90)
for z in (-10,30):add(10,'3040b',0,240,-64,z,I)
add(10,87083,72,280,-30,40,R180)
add(10,4185,43,260,-30,40,R90)
add(10,'32123a',14,270,-30,40,R90)
add(11,3706,0,260,-30,-40)
add(11,4185,43,260,-30,-40,R90)
add(11,'32123a',14,270,-30,-40,R90)
belt=add(11,85546,14,260,-30,0)
m.geometry(belt,'85546-crossed.dat','Rubber Belt 85546 - fitted crossed between WeDo pulleys',crossed_belt())
# One side wall, completed before the first pair of flippers.
add(14,3701,27,110,-40,70)
add(14,'3062b',46,150,-40,70)
add(15,3710,15,200,-16,70)
add(15,3004,322,210,-40,70)
add(16,3010,322,90,-64,70)
add(17,3003,322,150,-64,60)
add(18,3001,322,210,-64,60)
# Four flippers. Black round glides bridge the two inverted slopes underneath.
# Their temporary turquoise supports reappear on the body later.
temporary=[]
for page,x,side in [(20,280,1),(23,0,1),(32,280,-1),(32,0,-1)]:
    add(page,32001,191,x,-48,side*80,R90)
    add(page,3700,27,x-10,-40,side*40,R90)
    add(page,'32064c',72,x+10,-40,side*40,R90)
    add(page,4287,27,x-10,-40,side*70,R180 if side>0 else I)
    add(page,3665,191,x+10,-40,side*70,R180 if side>0 else I)
    add(page,2654,0,x,-16,side*70)
    if page<32:
        for y in (-40,-16):
            index=add(page,3004,322,x,y,130)
            temporary.append(index)
            m.state(index,page,position=(x,y,130))
            m.state(index,36,visible=False)
# Second front output shaft and belt, fitted after checking the first flippers.
add(24,44294,71,50,-30,40)
add(24,4185,43,20,-30,40,R90)
add(24,'32123a',14,10,-30,40,R90)
add(25,32270,0,80,-30,40,R90)
belt=add(29,85546,14,20,-30,0)
m.geometry(belt,'85546-crossed.dat','Rubber Belt 85546 - fitted crossed between WeDo pulleys',crossed_belt())
# Opposite wall and the three centre supports.
add(37,3701,27,110,-40,-70)
add(37,'3062b',46,150,-40,-70)
add(38,3710,15,200,-16,-70)
add(38,3004,322,210,-40,-70)
for z in (-40,0,40):add(39,3003,0,50,-64,z)
add(40,3010,322,90,-64,-70)
add(41,3003,322,150,-64,-60)
add(42,3001,322,210,-64,-60)
add(43,3743,15,230,-72,0,R90)
add(44,3001,191,-10,-24,0)
add(45,92013,43,10,-48,0,R180)
# Raised upper frame, constructed separately on pages 48–54.
for z in (-10,10):add(48,3710,15,10,-56,z)
add(48,60474,322,10,-64,0)
for x in (20,60):add(48,3001,191,x,-88,0,R90)
# The two turquoise supports sit beside one another across the front.
for index,z in zip(temporary[:2],(-20,20)):
    p=m.parts[index];p['position']=[-10,-88,z];p['rotation']=list(R90)
    m.state(index,48)
add(49,32059,27,20,-96,0,R90)
for z in (-50,50):add(50,3703,27,180,-88,z)
add(52,60474,322,310,-64,0)
for z in (-10,10):add(52,4286,191,340,-88,z,R270)
add(52,3001,191,300,-88,0,R90)
add(52,32059,27,320,-96,0,R270)
# Hub and the separate motion sensor on the upper front platform.
add(56,'19071c01',15,180,-136,0,R90)
add(58,20844,71,10,-120,0,R180)
# Articulated neck: rigid modules are rotated around actual socket centres.
def mv(r,p):return tuple(sum(r[i*3+j]*p[j] for j in range(3)) for i in range(3))
def mm(a,b):return tuple(sum(a[i*3+k]*b[k*3+j] for k in range(3)) for i in range(3) for j in range(3))
def neck(page,part,col,p,q=I):add(page,part,col,*p,q)
add(61,'3709b',191,-90,-24,0)
add(61,57909,72,-70,-48,0)
add(61,57909,72,-110,-48,0,R180)
add(62,'3709b',191,-90,-56,0)
# Middle module tilts upwards 20 degrees, while the head stays approximately level.
a=20*pi/180;rot=(cos(a),-sin(a),0,sin(a),cos(a),0,0,0,1)
pivot=(-150,-38,0)
def angled(page,part,col,p,q=I):
    delta=(p[0]+170,p[1]+22,p[2]);v=mv(rot,delta)
    add(page,part,col,pivot[0]+v[0],pivot[1]+v[1],v[2],mm(rot,q))
angled(63,92013,43,(-210,-32,0))
angled(63,92013,43,(-250,-32,0),R180)
for y in (-8,-40):angled(63,'3709b',191,(-230,y,0))
headJoint=mv(rot,(-120,0,0)); headX=pivot[0]+headJoint[0]-40;headY=pivot[1]+headJoint[1]-10
add(64,17114,0,headX,headY,0)
add(64,92013,43,headX-80,headY,0)
for side in (-1,1):
    add(64,87087,15,headX-70,headY-24,side*10,I if side<0 else R180)
    add(64,50950,27,headX-110,headY-24,side*10,R90)
    face=matrix((1,0,0),(0,0,-side),(0,side,0))
    add(64,'98138p07',15,headX-70,headY-14,side*28,face)
add(64,3176,71,headX-90,headY+24,0,R90)
# Final upper ribs and tip slopes. Page 68 is an unnumbered overview.
for z in (-50,50):add(69,3666,15,180,-120,z)
for x in (40,320):
    for z in (-50,50):add(70,'3040b',27,x,-120,z,R90 if x<100 else R270)
for z in (-50,50):
    add(71,42022,27,140,-144,z,R90)
    add(71,42022,27,220,-144,z,R270)
for x in (150,190):add(72,93273,322,x,-136,0)
for x in (0,280):
    for z in (-130,130):add(73,85984,191,x,-48,z,I if z<0 else R180)
# The third temporary brick is reused in the small tail-end glide.
p=m.parts[temporary[2]];p['position']=[330,-40,0];p['rotation']=list(R90)
m.state(temporary[2],74)
for z in (-10,10):add(74,4286,191,330,-16,z,R270)
add(74,2654,0,340,8,0)
m.write()
