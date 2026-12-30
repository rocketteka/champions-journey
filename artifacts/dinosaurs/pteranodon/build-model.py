"""Pteranodon and fish, including the removed/reused underside slope."""
import sys
from pathlib import Path
from math import sin,cos,atan2,sqrt,radians,pi
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from build_support import Model,I,R90,R180,R270,matrix
from geometry_helpers import place,circle,mv,mm
m=Model('pteranodon','Pteranodon',additional_quantities={('32062',4):1});add=m.add
flip=(1,0,0,0,-1,0,0,0,-1)
add(1,32059,27,0,0,0,R90)
for z in (-20,20):add(1,2458,71,-20,-24,z,R90)
add(2,32001,191,80,0,0,R90)
for z in (-50,50):add(2,3701,27,40,-24,z)
for z in (-40,0,40):add(3,3001,191,60,-24,z)
add(4,32059,27,0,-32,0,R90);add(4,64799,71,80,-32,0)
add(5,3666,15,40,8,0,R90)
for z in (-50,50):
 add(6,3710,15,40,16,z)
 add(7,3701,27,40,40,z,flip)
for side,p in [(-1,8),(1,10)]:
 add(p,3706,0,40,30,side*60,R90)
 add(p,3713,71,40,30,side*30)
add(9,59443,71,40,30,0)
add(12,3895,27,0,-56,0,R90)
for z in (-20,20):add(12,2458,71,20,-56,z,R90)
add(13,'3709b',191,20,-64,0,R90)
for side in (-1,1):
 add(14,4519,71,0,-46,side*100)
 for x in (-24,-32):add(14,4185,43,x,-46,side*100,R90)
 add(14,18651,0,-42,-66,side*100)
 add(16,32198,19,16,-46,side*100,R90)
 add(16,'32123a',14,24,-46,side*100,R90)
add(19,3001,322,80,-56,0,R90)
for side,p in [(-1,21),(1,23)]:
 add(p,3702,27,40,-56,side*30)
 add(p,3700,27,-20,-56,side*50)
 add(p,87083,72,-20,-46,side*40,R270 if side>0 else R90)
 add(p,32270,0,-20,-46,side*72)
add(22,59443,71,-20,-46,0)
for z in (-20,20):add(24,3738,10,80,-64,z)
add(25,21980,71,-20,-112,-40)
add(26,32062,4,-20,-86,-72,R90)
add(26,32269,0,-20,-86,-72)
# Wing triangles close at the body pin and pulley crank.
wing_frames={}
for side,p in [(-1,31),(1,38)]:
 A=(-14,20);C=(-66,100)
 D=min(circle(A,120,C,sqrt(8000)),key=lambda q:q[0])
 w=(C[0]-D[0],C[1]-D[1]);a=atan2(w[1],w[0])-atan2(40,80)
 u=(0,-sin(a),side*cos(a));v=(0,cos(a),side*sin(a))
 Dc=(-60,D[0],side*D[1]);o=tuple(Dc[i]+140*u[i]-10*v[i] for i in range(3))
 r=matrix(u,v,(-side,0,0));wing_frames[side]=(o,r)
 def wp(pg,pt,co,at,rot=I):return place(m,pg,pt,co,o,r,at,rot)
 wp(p,3703,27,(0,0,0))
 W=(D[0]-A[0],D[1]-A[1]);link=(0,W[0]/120,side*W[1]/120)
 add(p,32524,10,-40,A[0]+W[0]/2,side*(A[1]+W[1]/2),matrix((0,-link[2],link[1]),(1,0,0),link))
 wp(p,2780,0,(-140,10,-10),R90)
 add(p+1,32526,10,-40,C[0],side*C[1],matrix(tuple(-x for x in u),(side,0,0),tuple(-x for x in v)))
 for off in (-120,-100):wp(p+1,2780,0,(off,10,-10),R90)
 wp(p+2,32001,191,(100,-8,0))
 # Wingtip socket and curved translucent tip.
 q=68 if side<0 else 71
 wp(q,57909,72,(140,-32,0))
 wp(q,92013,43,(220,-32,0),R180)
 wp(q,42022,43,(220,-56,0),R270)
 wp(q,'3069b',322,(220,-64,0),R90)
 wp(q,2654,0,(140,0,0))
 q=70 if side<0 else 73
 wp(q,'3709b',191,(100,-16,20))
 wp(q,85984,191,(100,-16,20))
 # Two angled claws share a pin; their straight ends fit adjacent wing holes.
 q=74 if side<0 else 75
 for x,part,co,angle in [(0,32016,322,22.5),(20,32192,27,45)]:
  t=radians(-angle);cr=matrix((1,0,0),(0,cos(t),sin(t)),(0,-sin(t),cos(t)))
  wp(q,part,co,(x,10,-40),cr)
  wp(q,3749,19,(x,10,-10),R90)
  ap=mv(cr,(0,0,-40));axis=mv(cr,(0,0,-1))
  wp(q,32062,4,(x+ap[0],10+ap[1],-40+ap[2]),matrix(axis,(1,0,0),(0,axis[2],-axis[1])))
 wp(q,2780,0,(10,10,-40))
# Neck support and skull.
add(44,'3709b',191,-40,-32,0)
for z in (-10,10):add(44,3004,322,-20,-56,z,R90)
add(44,92013,43,-60,-56,0,R180)
add(44,3001,322,-40,-80,0)
for z in (-10,10):add(45,50950,27,-40,-104,z,R270)
add(47,17114,0,-140,-56,0)
add(47,92013,43,-220,-56,0)
add(47,60474,322,-240,-32,0)
for z in (-10,10):add(47,3743,15,-270,-40,z)
add(48,2654,0,-260,-24,0)
for z in (-30,30):add(49,85984,191,-240,-32,z,R90)
for z in (-10,10):add(50,42022,27,-210,-80,z,R90)
for side in (-1,1):
 add(51,44728,15,-210,-88,side*10,I if side<0 else R180)
 add(52,18674,15,-210,-96,side*10)
 add(56,'14769p01',15,-210,-68,side*32,matrix((1,0,0),(0,0,-side),(0,side,0)))
add(53,'3040b',27,-200,-120,0,R90)
add(53,4287,27,-180,-120,0,R90)
add(54,42022,27,-160,-144,0,R90)
reused=add(55,4287,27,-240,-24,0,R90)
add(59,'19071c01',15,80,-136,0,R270)
for z in (-10,10):add(59,3666,15,80,-144,z)
for x in (50,70):add(61,93273,322,x,-144,0)
for side in (-1,1):
 add(62,4185,43,40,30,side*90)
 add(62,2815,0,40,30,side*90)
 add(63,18746,191,40,72,side*90,R90)
 add(63,32530,0,40,52,side*90)
 add(63,'3040b',0,40,48,side*60)
 add(65,55982,15,40,30,side*116)
# Quarter-turn drive belts run between the perpendicular gear and wheel axes.
def tube(points,radius=1.5):
 rings=[]
 for i,p in enumerate(points):
  d=tuple(points[(i+1)%len(points)][j]-points[i-1][j] for j in range(3));n=sqrt(sum(x*x for x in d));d=tuple(x/n for x in d)
  seed=(1,0,0) if abs(d[0])<.9 else (0,0,1)
  a=(d[1]*seed[2]-d[2]*seed[1],d[2]*seed[0]-d[0]*seed[2],d[0]*seed[1]-d[1]*seed[0]);n=sqrt(sum(x*x for x in a));a=tuple(x/n for x in a)
  b=(d[1]*a[2]-d[2]*a[1],d[2]*a[0]-d[0]*a[2],d[0]*a[1]-d[1]*a[0])
  rings.append([tuple(p[j]+radius*(cos(k*pi/4)*a[j]+sin(k*pi/4)*b[j]) for j in range(3)) for k in range(8)])
 lines=['0 BFC NOCERTIFY']
 for i,ring in enumerate(rings):
  for k in range(8):
   q=[ring[k],ring[(k+1)%8],rings[(i+1)%len(rings)][(k+1)%8],rings[(i+1)%len(rings)][k]]
   lines.append('4 16 '+' '.join(f'{x:.5f}' for pt in q for x in pt))
 return lines
for side in (-1,1):
 pts=[]
 for i in range(33):
  t=-pi/2+pi*i/32;pts.append((24,-46-10*cos(t),side*100+10*sin(t)))
 for i in range(33):
  t=pi/2-pi*i/32;pts.append((40+22*sin(t),30+22*cos(t),side*108))
 b=add(78,85544,4,0,0,0);m.geometry(b,f'pteranodon-belt-{side}.dat','WeDo 85544 fitted quarter-turn belt',tube(pts))
for x in (30,50):
 for z in (-10,10):add(76,3665,191,x,16,z,R90)
# The underside slope is removed to attach the motion sensor, then reused in the fish.
m.state(reused,55)
m.state(reused,84,visible=False)
add(85,20844,71,-240,-16,0,R90)
# Fish beside the completed flying robot.
f=(260,86,360)
def fp(pg,pt,co,at,r=I):return place(m,pg,pt,co,f,I,at,r)
fp(88,3710,15,(20,0,0));fp(88,60481,71,(40,-48,0),R270)
fp(89,4287,27,(40,8,0),R90)
m.state(reused,89,position=(f[0],f[1]+8,f[2]),rotation=R90)
# Final LDraw stores the relocated physical slope; the timeline restores its earlier pose.
m.parts[reused]['position']=[f[0],f[1]+8,f[2]]
fp(90,3666,15,(-20,0,0))
for z in (-10,10):fp(91,4286,191,(-30,24,z),R90)
fp(92,4287,27,(-80,8,0),R90)
fp(93,42022,27,(-40,-24,0),R270)
fp(93,87087,15,(-70,-24,0))
for x in (-60,-80):fp(94,'3040b',27,(x,-48,0),R90)
fp(95,'98138p07',15,(-70,-14,-18),matrix((1,0,0),(0,0,1),(0,-1,0)))
m.write()
