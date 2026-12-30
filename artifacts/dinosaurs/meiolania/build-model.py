"""Meiolania: page-by-page reconstruction from the supplied WeDo turtle instructions."""
import sys
from pathlib import Path
from math import sin,cos,radians
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from build_support import Model,I,R90,R180,R270,matrix
from geometry_helpers import place as transformed,circle
from flexible_parts import fitted_belt
m=Model('meiolania','Meiolania');add=m.add

def place(page,part,col,o,r,p=(0,0,0),q=I):return transformed(m,page,part,col,o,r,p,q)
for x,r in [(40,R90),(120,R270)]:add(1,32059,27,x,0,0,r)
for side,p in [(-1,2),(1,3)]:
 add(p,3738,10,80,-8,side*40)
 add(p,4162,71,80,-16,side*30)
 add(p,3702,27,80,-32,side*50)
 add(p,2780,0,20,-22,side*60,R90)
 add(4,3700,27,20,-56,side*50)
# Sliding head: plate/rack guides inside the two lower rails.
add(6,64799,71,-20,-16,0)
add(6,'3709b',191,-80,-16,0)
add(6,3176,71,-100,-8,0,R90)
for side in (-1,1):
 add(7,32001,191,-10,-24,side*30)
 add(8,3743,15,-10,-32,side*20,R90)
 add(8,6141,0,40,-32,side*20)
add(9,3710,15,-60,-32,0,R90)
add(10,20844,71,-90,-40,0,R180)
for side in (-1,1):
 add(11,44728,15,-90,-48,side*10,I if side<0 else R180)
 add(12,93273,322,-100,-48,side*10,R90)
 eye=matrix((1,0,0),(0,0,-side),(0,side,0))
 add(13,'14769p01',15,-90,-28,side*32,eye)
# Transverse motor, 8/24 reduction and twin elastic transmission.
add(17,21980,71,180,-72,-20)
add(17,3895,27,120,-56,-50)
for x in (160,200):add(17,2780,0,x,-46,-40,R90)
add(18,4519,71,180,-46,-60,R90)
add(18,10928,72,180,-46,-72)
add(19,87083,72,60,-46,-20,R90)
add(19,10928,72,60,-46,-12)
for z in (-35,-25):add(19,'32123a',14,60,-46,z)
add(20,3737,0,140,-46,0,R90)
add(20,'3648b',72,140,-46,-72)
for z in (-35,-25):add(20,'32123a',14,140,-46,z)
for z in (-35,-25):
 idx=add(21,85544,4,100,-46,z)
 m.geometry(idx,'85544-meiolania.dat','WeDo medium belt fitted to eighty-LDU shaft spacing',fitted_belt())
add(23,3895,27,120,-56,50)
add(23,87083,72,60,-46,20,R270)
add(23,3713,71,60,-46,30)
add(23,10928,72,60,-46,12)
add(25,'3648b',72,140,-46,72)
for z in (-50,50):add(29,60479,15,120,-64,z)
for x in (40,120):
 for z in (-40,40):add(30,3001,191,x,-88,z)
add(30,'19071c01',15,80,-136,0,R90)
add(34,60474,322,80,8,0)
# Four linked feet. Pin axes are common to all parts of each side mechanism.
for side,start in [(-1,36),(1,46)]:
 C=(140,-46+side*20)
 angle=radians(45)
 u=(sin(angle),cos(angle),0);v=(cos(angle),-sin(angle),0)
 D=(C[0]-40*v[0],C[1]-40*v[1]);E=(D[0]+80*u[0],D[1]+80*u[1])
 # Native L short end (40,0,80) at crank C; long end at E.
 lr=matrix(v,(0,0,-1),tuple(-a for a in u))
 add(start,32526,10,*E,side*90,lr)
 add(start,18651,0,*C,side*84,R270 if side>0 else R90)
 add(start+1,3713,71,*C,side*110)
 # Grey rear foot has two mounting pins sixty units apart on the long arm.
 rear=matrix(u,v,(0,0,-1))
 ro=(D[0]+60*u[0]-10*v[0],D[1]+60*u[1]-10*v[1],side*70)
 p=start+3
 for y in (24,-8):place(p,3666,15,ro,rear,(0,y,0))
 for x in (-40,20):place(p,2458,71,ro,rear,(x,0,0),I if side<0 else R180)
 place(p,'3062b',46,ro,rear,(-10,0,0))
 place(p,3665,191,ro,rear,(60,0,0),R90)
 place(p,'32064c',72,ro,rear,(40,-32,0))
 place(p,85984,191,ro,rear,(40,-32,0))
 # Front foot pivots around the first hole of the lower rail.
 A=(20,-22);H=min(circle(A,40,D,100),key=lambda q:q[1])
 down=((A[0]-H[0])/40,(A[1]-H[1])/40,0);back=(down[1],-down[0],0)
 fr=matrix(down,back,(0,0,-1))
 fo=((A[0]+H[0])/2-10*back[0],(A[1]+H[1])/2-10*back[1],side*70)
 p=start+6
 place(p,3701,27,fo,fr)
 place(p,3710,15,fo,fr,(20,24,0))
 place(p,4287,27,fo,fr,(80,0,0),R90)
 place(p,3743,15,fo,fr,(10,-8,0),R90)
 place(p,'32064c',72,fo,fr,(60,-24,0))
 place(p,85984,191,fo,fr,(60,-24,0))
 w=((D[0]-H[0])/100,(D[1]-H[1])/100,0)
 link=matrix((w[1],-w[0],0),(0,0,-1),w)
 # Tan axle occupies the penultimate hole, leaving the seventh hole free.
 add(start+8,32524,10,H[0]+60*w[0],H[1]+60*w[1],side*90,link)
 add(start+8,2780,0,*H,side*80,R90)
 add(start+8,3749,19,*D,side*90,R90)
# Shell after source overview page 56.
for side in (-1,1):
 add(57,4287,27,20,-80,side*50,I if side>0 else R180)
 add(58,3665,191,10,-88,side*50,R180 if side>0 else I)
# Front crosspiece with its two side studs and pin-mounted four-hole rails.
add(60,'3709b',191,10,-88,0,R90)
add(60,3004,322,20,-112,0,R90)
for side in (-1,1):
 add(60,87087,15,0,-112,side*10,R90)
 add(60,3700,27,10,-112,side*30)
 add(60,2780,0,10,-102,side*40,R90)
 add(61,3701,27,10,-112,side*50)
add(60,3710,15,20,-120,0,R90)
for side in (-1,1):
 add(63,3010,322,140,-112,side*50)
 add(64,42022,27,100,-136,side*50,R270)
 add(65,42022,27,60,-136,side*50,R90)
 add(66,4286,191,10,-112,side*50,R180 if side>0 else I)
 add(68,32001,191,100,-96,side*80)
 add(68,3003,322,100,-120,side*80)
 for x in (60,140):add(68,3004,322,x,-120,side*80,R90)
 for x,r in [(60,R90),(140,R270)]:add(68,'3040b',27,x,-120,side*90,r)
 add(68,'3069b',322,100,-128,side*80)
 add(70,4286,191,40,-96,side*90,R90)
 add(71,50950,27,0,-120,side*10,R90)
add(72,60474,322,200,-24,0)
add(72,3004,322,210,-48,0)
add(74,4727,10,80,-144,0)
for z in (-20,20):add(74,15535,72,120,-144,z)
m.write()
