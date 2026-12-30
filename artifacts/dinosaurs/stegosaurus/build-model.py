"""Stegosaurus, reconstructed from the authorized WeDo Dinosaur World pages."""
import sys
from pathlib import Path
from math import sqrt,sin,cos,pi
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from build_support import Model,I,R90,R180,R270,matrix
m=Model('stegosaurus','Stegosaurus');add=m.add

def mm(a,b):return tuple(sum(a[i*3+k]*b[k*3+j] for k in range(3)) for i in range(3) for j in range(3))
def mv(a,p):return tuple(sum(a[i*3+j]*p[j] for j in range(3)) for i in range(3))
def place(page,part,color,o,r,p=(0,0,0),q=I):
 v=mv(r,p);return add(page,part,color,*(o[i]+v[i] for i in range(3)),mm(r,q))
def circle(a,ra,b,rb):
 dx,dy=b[0]-a[0],b[1]-a[1];d=sqrt(dx*dx+dy*dy)
 x=(ra*ra-rb*rb+d*d)/(2*d);h=sqrt(max(0,ra*ra-x*x))
 c=(a[0]+x*dx/d,a[1]+x*dy/d)
 return [(c[0]+s*h*-dy/d,c[1]+s*h*dx/d) for s in (-1,1)]
# Lower chassis: the labels in page 2 specify twelve-hole-length bricks.
add(1,32059,27,160,24,0,R270);add(1,3001,191,160,0,0)
for z in (-30,30):add(2,3895,27,80,0,z)
add(4,32059,27,80,24,0,R90)
for x in (60,100):add(4,3003,0,x,0,0)
add(6,3001,322,180,-24,0,R90)
add(7,57909,72,180,-48,0)
for z in (-40,40):add(7,3003,322,180,-48,z)
add(8,32001,191,180,-56,0,R90)
add(9,21980,71,60,-56,0,R90)
add(10,3706,0,0,-30,0);add(10,'32123a',14,30,-30,0,R90)
# Two front walls are assembled twice on source page 12.
for z in (-30,30):
 for x in (-20,20):add(12,3004,322,x,-24,z)
 add(12,3010,322,0,-48,z)
 for x in (-20,20):add(12,'3023b',15,x,-56,z)
add(14,6588,47,0,-12,0,(1,0,0,0,-1,0,0,0,-1));add(14,4716,71,0,-30,0,R90)
add(15,'3648b',72,0,10,0);add(15,3706,0,0,10,0,R90)
for side in (-1,1):
 for z in (44,52):add(16,4185,43,0,10,side*z)
 add(16,2780,0,side*20,10,side*60,R90)
# Hub platform. Its body rests on the long white plates; side extensions
# support the back slopes and the leg mounting bricks at the same level.
for z in (-30,30):
 add(19,60479,15,80,-64,z)
 add(19,60481,71,180,-112,z,R270)
add(19,'19071c01',15,80,-136,0,R90)
add(20,32001,191,20,-64,0)
add(20,57909,72,-20,-88,0,R180)
for z in (-50,50):
 add(22,3666,15,140,-64,z)
 add(22,3701,27,120,-88,z)
 add(22,'32064c',72,140,-112,z)
 add(22,60481,71,180,-112,z,R270)
 add(24,42022,27,80,-136,z,R270)
for side in (-1,1):
 add(25,3004,322,-20,-88,side*30)
 add(26,2458,71,-20,-112,side*30,R180 if side>0 else I)
add(26,3003,0,-20,-112,0)
add(27,3710,15,-10,-120,0,R90)
# Four-bar walking mechanism. The two pulley pins are opposite in phase.
for side,start in [(1,32),(-1,43)]:
 A=(-20,-102);C=(side*20,10)
 D=max(circle(A,80,C,60),key=lambda p:p[0])
 down=((C[0]-D[0])/60,(C[1]-D[1])/60,0)
 back=(down[1],-down[0],0)
 leg=matrix(down,back,(0,0,-1))
 # L beam corner is on the chassis pin; its long end carries the leg.
 u=((D[0]-A[0])/80,(D[1]-A[1])/80,0)
 lrot=matrix((-u[1],u[0],0),(0,0,-1),(-u[0],-u[1],0))
 add(start,32526,10,*D,side*50,lrot)
 add(start,18651,0,*D,side*64,R270 if side>0 else R90)
 o=(C[0]-10*back[0],C[1]-10*back[1],side*70)
 page=start+2
 place(page,3702,27,o,leg)
 place(page,42022,27,o,leg,(-40,-24,0),R270)
 place(page,4519,71,o,leg,(60,10,0),R90)
 place(page,'32064c',72,o,leg,(60,0,-side*20))
 place(page,45590,0,o,leg,(60,10,side*20))
 place(page,2654,0,o,leg,(60,-8,-side*20))
 place(page+1,85984,191,o,leg,(70,-8,-side*20),R90)
 # Rear leg's upper pin and the connecting beam determine its angle.
 B=(120,-78)
 E=max(circle(B,60,D,120),key=lambda p:p[1])
 up=((B[0]-E[0])/60,(B[1]-E[1])/60,0)
 rearBack=(-up[1],up[0],0)
 rear=matrix(up,rearBack,(0,0,1))
 ro=(E[0]-10*rearBack[0],E[1]-10*rearBack[1],side*70)
 page=start+6
 place(page,3701,27,ro,rear)
 place(page,2458,71,ro,rear,(60,0,0),I if side>0 else R180)
 place(page,3710,15,ro,rear,(40,24,0))
 place(page,3666,15,ro,rear,(-20,32,0))
 place(page,3700,27,ro,rear,(-60,8,0))
 add(page,2780,0,*E,side*80,R90)
 place(page+1,3001,191,ro,rear,(-100,8,side*10),R90)
 place(page+1,3743,15,ro,rear,(-110,0,side*10),R90)
 place(page+1,4162,71,ro,rear,(0,-8,0))
 w=((E[0]-D[0])/120,(E[1]-D[1])/120,0)
 link=matrix((w[1],-w[0],0),(0,0,-1),w)
 add(start+9,32524,10,(D[0]+E[0])/2,(D[1]+E[1])/2,side*90,link)
# Sensor head, attached through the front ball joint.
add(54,'3709b',191,-120,-56,0)
add(54,32001,191,-140,-64,0)
add(54,92013,43,-100,-88,0)
add(54,3176,71,-200,-56,0,R90)
for z in (-10,10):add(54,6141,0,-210,-64,z)
add(55,20844,71,-200,-80,0,R180)
for side in (-1,1):
 add(55,44728,15,-200,-88,side*10,I if side<0 else R180)
 face=matrix((1,0,0),(0,0,-side),(0,side,0))
 add(55,'14769p01',15,-200,-68,side*32,face)
for x in (-210,-190):add(55,93273,322,x,-88,0)
# Tail root and its articulated extension. Source page 64 is an overview.
add(59,3001,191,300,-24,0)
add(59,92013,43,260,-48,0,R180)
add(59,92013,43,300,-48,0)
add(59,'3709b',191,280,-56,0)
add(60,'3709b',191,300,-64,0)
add(60,17114,0,380,-48,0)
add(60,92013,43,460,-48,0,R180)
add(65,3700,27,460,-72,0,R90)
for z in (-10,10):add(65,50950,27,460,-96,z,R270)
add(65,'3023b',15,460,-48,0,R90)
add(65,2780,0,470,-62,0)
add(66,2654,0,460,-40,0)
# Tail fork: standard fixed-angle axle connectors, using their native geometry.
add(68,32192,27,490,-62,0,R90)
for side in (-1,1):
 add(68,32062,4,510,-62,side*20,R90)
 add(68,32016,322,520,-62,side*40,R90)
 add(68,32062,4,550,-62,side*50)
# Back plates. Each left/right wedge is built from standard inverse + slope
# parts with the studs turned outward into a Technic mounting hole.
def spine(page,x,y,pairs,mount=32530):
 add(page,mount,27 if mount==3700 else 0,x,y,0)
 hinge=y+(10 if mount==3700 else -22)
 for side,pair in zip((-1,1),pairs):
  angle=(12 if side<0 else -62)*pi/180
  c,s=cos(angle),sin(angle)
  rot=matrix((-side*c,side*s,0),(0,0,side),(s,c,0))
  front,back=pair
  p=page+(1 if page==83 and side>0 else 0)
  place(p,front[0],front[1],(x,hinge,side*10),rot)
  if back:place(p,back[0],back[1],(x,hinge,side*10),rot,(0,24,0))
large=((4286,191),(4287,27));small=(('3040b',27),(3665,191))
spine(72,100,-160,[large,large],3700)
spine(76,300,-72,[large,small])
spine(80,380,-56,[(('3040b',27),None),small])
spine(83,-10,-128,[(('3040b',27),(4287,27)),((4286,191),(3665,191))])
for z in (-10,10):add(86,85984,191,-100,-88,z,R90)
m.write()
