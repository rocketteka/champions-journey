"""Dino-X walking base, using the selected WeDo 45300 inventory."""
import sys
from pathlib import Path
from math import sqrt
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from build_support import Model,I,R90,R180,R270,matrix
m=Model('dino-x','Dino-X');add=m.add

def mm(a,b):return tuple(sum(a[i*3+k]*b[k*3+j] for k in range(3)) for i in range(3) for j in range(3))
def mv(a,p):return tuple(sum(a[i*3+j]*p[j] for j in range(3)) for i in range(3))
def place(page,part,col,o,r,p=(0,0,0),q=I):
 v=mv(r,p);return add(page,part,col,*(o[i]+v[i] for i in range(3)),mm(r,q))
def circle(a,ra,b,rb):
 dx,dy=b[0]-a[0],b[1]-a[1];d=sqrt(dx*dx+dy*dy)
 x=(ra*ra-rb*rb+d*d)/(2*d);h=sqrt(max(0,ra*ra-x*x))
 c=(a[0]+x*dx/d,a[1]+x*dy/d)
 return [(c[0]+s*h*-dy/d,c[1]+s*h*dx/d) for s in (-1,1)]
add(1,21980,71,60,0,0,R90)
for side in (-1,1):
 add(1,3700,27,60,-24,side*10)
 add(1,2780,0,60,-14,side*20,R90)
add(2,4519,71,20,26,0);add(2,'32123a',14,30,26,0,R90)
# This gearbox has its worm below the twenty-four-tooth wheel.
add(3,6588,47,0,8,0);add(3,4716,71,0,26,0,R90)
add(3,'3648b',72,0,-14,0);add(3,3706,0,0,-14,0,R90)
add(3,'3023b',15,20,48,0,R90)
add(5,2654,0,20,56,0)
for z in (-30,30):add(6,3895,27,80,-24,z)
for side in (-1,1):add(7,2780,0,80,-14,side*40,R90)
for x in (60,100):add(8,3001,322,x,-48,0,R90)
for side in (-1,1):
 for z in (44,52):add(9,4185,43,0,-14,side*z)
 add(9,18651,0,0,-14-side*20,side*64,R270 if side>0 else R90)
for z in (-30,30):
 add(11,3010,322,0,-48,z)
 add(12,3004,322,160,-48,z)
add(13,'19071c01',15,100,-120,0,R90)
for side,start in [(1,15),(-1,25)]:
 A=(80,-14);C=(0,-14-side*20)
 D=max(circle(C,60,A,sqrt(8000)),key=lambda p:p[1])
 dx,dy=A[0]-D[0],A[1]-D[1]
 u=((80*dx-40*dy)/8000,(40*dx+80*dy)/8000)
 v=(u[1],-u[0]); E=(D[0]+80*u[0],D[1]+80*u[1])
 lrot=matrix((v[0],v[1],0),(0,0,-1),(u[0],u[1],0))
 add(start,32526,10,*D,side*50,lrot)
 for pt in (D,E):add(start,2780,0,*pt,side*60,R90)
 down=((D[0]-C[0])/60,(D[1]-C[1])/60,0)
 back=(down[1],-down[0],0)
 leg=matrix(down,back,(0,0,-1))
 o=(D[0]-10*back[0],D[1]-10*back[1],side*70)
 p=start+2
 place(p,3702,27,o,leg)
 place(p,4287,27,o,leg,(70,0,-side*20),I if side>0 else R180)
 place(p,'3709b',191,o,leg,(60,-8,-side*30),R90)
 place(p,3743,15,o,leg,(70,-16,-side*30),R90)
 place(p,2654,0,o,leg,(60,24,-side*10))
 add(start+4,3713,71,*C,side*90)
 # Rear mounting pin and link pin are two studs apart on the same rigid leg.
 B=(180,-14)
 J=min(circle(B,40,E,120),key=lambda pt:pt[1])
 up=((J[0]-B[0])/40,(J[1]-B[1])/40,0)
 back2=(-up[1],up[0],0)
 rear=matrix(up,back2,(0,0,1))
 ro=(B[0]-10*back2[0],B[1]-10*back2[1],side*50)
 p=start+6
 place(p,3666,15,ro,rear,(0,24,0))
 place(p,2458,71,ro,rear,(0,0,0),I if side>0 else R180)
 place(p,2458,71,ro,rear,(40,0,0),R180 if side>0 else I)
 place(p,3701,27,ro,rear,(-60,0,0))
 place(p,3710,15,ro,rear,(-100,24,0))
 place(p,3001,191,ro,rear,(-120,0,side*10),R90)
 place(p,3743,15,ro,rear,(-130,-8,side*10),R90)
 place(p,4162,71,ro,rear,(-20,-8,0))
 w=((J[0]-E[0])/120,(J[1]-E[1])/120,0)
 link=matrix((w[1],-w[0],0),(0,0,-1),w)
 add(start+8,32524,10,(E[0]+J[0])/2,(E[1]+J[1])/2,side*70,link)
m.write()
