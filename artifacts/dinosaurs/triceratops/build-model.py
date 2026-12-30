"""Triceratops reconstructed from the 89 supplied construction images."""
import sys
from pathlib import Path
from math import sin,cos,radians
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from build_support import Model,I,R90,R180,R270,matrix
from geometry_helpers import place as transformed,circle
m=Model('triceratops','Triceratops');add=m.add

def place(page,part,col,o,r,p=(0,0,0),q=I):return transformed(m,page,part,col,o,r,p,q)
flip=(1,0,0,0,-1,0,0,0,-1)
for z in (-20,20):add(1,3738,10,80,0,z)
for x in (20,60,100,140):add(2,3003,0,x,-24,0)
add(3,21980,71,40,-80,0,R90)
for z in (-30,30):
 add(5,3895,27,80,-24,z)
 add(5,3004,322,-20,-48,z)
 add(5,'3062b',46,-50,-48,z)
 add(5,3004,322,-20,-72,z)
 add(5,3665,191,-50,-72,z,R90)
 add(5,3710,15,-30,-80,z)
add(8,'3709b',191,180,-32,0,R90)
for y in (-56,-80):add(8,3001,191,180,y,0,R90)
add(10,3706,0,-40,-54,0);add(10,'32123a',14,10,-54,0,R90)
add(11,6588,47,-60,-36,0,flip);add(11,4716,71,-60,-54,0,R90)
add(12,'3648b',72,-60,-14,0);add(12,3706,0,-60,-14,0,R90)
for side in (-1,1):
 for z in (44,52):add(13,4185,43,-60,-14,side*z)
 add(13,2780,0,-60,6,side*64,R90)
# Separate upper chassis.
for side,p in [(-1,16),(1,18)]:
 add(p,3703,27,80,-104,side*30)
 add(p,3700,27,20,-104,side*10)
 add(p,2780,0,20,-94,side*20,R90)
 add(p,4286,191,-30,-128,side*30,R90)
 add(p,32001,191,40,-112,side*20)
 add(28,2780,0,-60,-94,side*40,R90)
add(21,3701,27,140,-128,0,R90)
for z in (-30,30):add(22,42022,27,140,-128,z,R270)
add(23,'3709b',191,140,-136,0,R90)
add(24,3001,322,80,-136,0,R90)
add(25,'32064c',72,40,-136,0,R90)
add(25,92013,43,20,-136,0,R180)
for z in (-30,30):add(26,3010,322,20,-136,z)
add(27,60474,322,40,-144,0)
# Main legs: long L arm from the upper chassis, crank through fourth leg hole.
for side,start in [(-1,31),(1,42)]:
 A=(-60,-94);C=(-60,6)
 D=max(circle(A,80,C,60),key=lambda p:p[0])
 u=((D[0]-A[0])/80,(D[1]-A[1])/80,0);v=(u[1],-u[0],0)
 E=(D[0]+40*v[0],D[1]+40*v[1])
 lr=matrix(v,(0,0,-1),u)
 add(start,32526,10,*A,side*50,lr)
 add(start,2780,0,*D,side*60,R90)
 add(start,3749,19,*E,side*70,R90)
 down=((C[0]-D[0])/60,(C[1]-D[1])/60,0);back=(down[1],-down[0],0)
 rr=matrix(down,back,(0,0,-1));o=(C[0]-10*back[0],C[1]-10*back[1],side*70)
 p=33 if side<0 else 44
 place(p,3702,27,o,rr)
 place(p,3665,191,o,rr,(40,-24,0),R90)
 place(83,42022,27,o,rr,(-40,-24,0),R270)
 F=(C[0]+60*down[0],C[1]+60*down[1])
 add(p,18651,0,*F,side*70,R90)
 for z in (50,90):add(p,32530,0,F[0],F[1]+22,side*z)
 add(p,32001,191,F[0],F[1]+30,side*60,R90)
 add(p+1,'3040b',0,F[0],F[1]+6,side*20)
 # Rear foot's two pin bricks are sixty units apart.
 B=(120,-94);J=max(circle(B,40,E,100),key=lambda p:p[1])
 d=((J[0]-B[0])/40,(J[1]-B[1])/40,0);b=(d[1],-d[0],0)
 rear=matrix(d,b,(0,0,-1));ro=(B[0]+80*d[0]-10*b[0],B[1]+80*d[1]-10*b[1],side*50)
 p=37 if side<0 else 48
 place(p,60479,15,ro,rear,(0,24,0))
 place(p,3001,191,ro,rear,(100,0,0),R90)
 place(p,3701,27,ro,rear,(40,0,0))
 place(p,'3062b',34,ro,rear,(-10,0,0))
 place(p,2458,71,ro,rear,(-80,0,0),I if side>0 else R180)
 place(p,2458,71,ro,rear,(-40,0,0),R180 if side>0 else I)
 place(p,4162,71,ro,rear,(-40,-8,0))
 place(p,'3023b',15,ro,rear,(80,-8,0))
 place(p+1,3743,15,ro,rear,(110,-8,0),R90)
 w=((J[0]-E[0])/100,(J[1]-E[1])/100,0)
 add(p+3,32524,10,E[0]+60*w[0],E[1]+60*w[1],side*70,matrix((w[1],-w[0],0),(0,0,-1),w))
# Head: hub and frill, tilted around the neck's ball connection.
a=radians(-35);hr=matrix((cos(a),sin(a),0),(-sin(a),cos(a),0),(0,0,1));origin=(-20,-126,0)
def hp(page,part,col,x,y,z=0,r=I):return place(page,part,col,origin,hr,(x+20,y+126,z),r)
hp(59,'3709b',191,-80,-112)
hp(59,57909,72,-60,-136)
for z in (-20,0,20):hp(60,'32064c',72,-60,-160,z)
hp(60,4519,71,-60,-150,0,R90)
hp(55,'19071c01',15,-80,-232,0,R90)
hp(54,92013,43,-80,-256,0,R180)
hp(54,32062,4,-132,-246)
hp(54,32474,191,-120,-246,0,matrix((0,0,1),(-1,0,0),(0,-1,0)))
# Nose horn uses the 135-degree connector and two red 2L axles.
hp(54,32192,27,-166,-246,0,matrix((0,0,1),(0,1,0),(-1,0,0)))
hp(54,32062,4,-194.284271,-274.284271,0,matrix((-.70710678,-.70710678,0),(.70710678,-.70710678,0),(0,0,1)))
for side in (-1,1):
 hp(56,32059,27,-40,-240,side*40,I if side<0 else R180)
 hp(57,87087,15,-110,-264,side*30,I if side<0 else R180)
 hp(58,'14769p01',15,-110,-254,side*48,matrix((1,0,0),(0,0,-side),(0,side,0)))
# Tail sensor mounted through the remaining ball and socket.
add(66,92013,43,180,-104,0)
add(66,57909,72,260,-104,0,R180)
add(66,20841,71,260,-128,0,R270)
add(69,93273,322,60,-144,0)
# Source 71 is the unnumbered final-decoration overview.
for z in (-10,10):hp(72,'3023b',15,-130,-160,z)
hp(73,44728,15,-130,-152,0,R90)
hp(73,44728,15,-130,-144,0,matrix((0,0,1),(0,-1,0),(1,0,0)))
# Mouth plaque mounted on the front-facing lower bracket.
mouth=matrix((0,-1,0),(1,0,0),(0,0,1))
hp(74,'3709b',191,-152,-144,0,mouth)
for z in (-10,10):hp(74,50950,27,-176,-144,z,mouth)
hp(74,85984,191,-152,-114,0,mouth)
hp(75,64799,71,-40,-248)
hp(76,3176,71,-30,-256,0,R270)
hp(77,'3069b',322,-70,-248,0,R90)
for z in (-10,10):hp(78,'3023b',15,-80,-256,z)
hp(79,93273,322,-80,-256)
hp(79,'3069b',322,-110,-256,0,R90)
for x in (-80,0):
 for z in (-60,60):hp(80,6141,0,x,-248,z)
for side in (-1,1):
 hp(81,'4032a',10,-50,-248,side*30)
 hp(81,32016,322,-50,-278,side*30,matrix((0,0,1),(1,0,0),(0,-1,0)))
 hp(81,32062,4,-65.307337,-314.955181,side*30,matrix((-.38268343,-.92387953,0),(.92387953,-.38268343,0),(0,0,1)))
 hp(82,85984,191,-120,-272,side*30,R90)
 # Side covers fixed to the moving rear foot, below its top chassis pin.
 add(84,4287,27,180,-104,side*30,R270)
 add(85,4287,27,280,-104,side*10,R90)
 add(86,'3040b',27,280,-128,side*10,R90)
 add(87,3710,15,260,-136,side*10)
m.write()
