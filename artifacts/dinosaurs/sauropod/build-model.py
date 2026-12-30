"""Sauropod: source-attributed WeDo 45300 reconstruction, X nose to tail, Y down."""
import sys
from pathlib import Path
from math import hypot, sqrt
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from build_support import Model, I, R90, R180, R270, matrix
m=Model('sauropod','Sauropod'); add=m.add

def mv(r,p):return tuple(sum(r[i*3+j]*p[j] for j in range(3)) for i in range(3))
def plus(a,b):return tuple(x+y for x,y in zip(a,b))
def mul(a,b):return tuple(sum(a[i*3+k]*b[k*3+j] for k in range(3)) for i in range(3) for j in range(3))
def place(page,part,col,o,r,p=(0,0,0),q=I):add(page,part,col,*plus(o,mv(r,p)),mul(r,q))
def circle(a,r,b,s):
    dx,dy=b[0]-a[0],b[1]-a[1]; d=hypot(dx,dy)
    q=(r*r-s*s+d*d)/(2*d); h=sqrt(max(0,r*r-q*q))
    return [(a[0]+q*dx/d-t*h*dy/d,a[1]+q*dy/d+t*h*dx/d) for t in (-1,1)]
# Motor, worm gearbox and lower rails (pages 1–10).
add(1,21980,71,120,0,0,R90)
for z in (-10,10):add(1,'32064c',72,120,-24,z)
for side in (-1,1):add(1,3749,19,120,-14,side*20,R270 if side>0 else R90)
add(2,4519,71,80,26,0)
add(2,'32123a',14,95,26,0,R90)
add(3,6588,47,60,8,0)
add(3,'3023b',15,80,48,0,R90)
add(3,4716,71,60,26,0,R90)
add(3,'3648b',72,60,-14,0)
add(3,3706,0,60,-14,0,R90)
add(5,2654,0,80,56,0)
for z in (-30,30):add(6,3895,27,130,-24,z)
add(7,3001,191,120,-48,0)
add(7,3001,191,230,0,0,R90)
for side in (-1,1):
    add(8,2780,0,140,-14,side*40,R90)
    for z in (44,52):add(9,4185,43,60,-14,side*z)
    add(9,18651,0,60,-14-side*20,side*56,R270 if side>0 else R90)
# Upper body, constructed separately before mounting on page 20.
for z in (-30,30):add(12,3703,27,130,-48,z)
for x in (-10,270):add(12,'3709b',191,x,-24,0,R90)
add(13,92013,43,-10,-48,0,R180)
add(13,92013,43,270,-48,0)
for z in (-20,20):add(14,3738,10,210,-56,z)
add(15,32059,27,10,-56,0,R90)
add(15,32059,27,90,-56,0,R270)
for z in (-30,30):add(16,'3040b',27,40,-80,z,R90)
add(17,3001,322,70,-80,0,R90)
add(18,3710,15,80,-88,0,R90)
for z in (-30,30):add(18,50950,27,90,-88,z,R90)
add(19,'19071c01',15,190,-128,0,R270)
add(22,93273,322,170,-128,0)
# Both four-bar mechanisms. Their pivot centres determine the displayed pose.
for side,start in [(1,23),(-1,34)]:
    C=(60,-14-side*20); F=(140,-14)
    D=max(circle(C,60,F,sqrt(8000)),key=lambda p:p[1])
    dx,dy=F[0]-D[0],F[1]-D[1]
    u=((80*dx-40*dy)/8000,(40*dx+80*dy)/8000)
    v=(-u[1],u[0]); E=(D[0]+80*u[0],D[1]+80*u[1])
    r=matrix((-v[0],-v[1],0),(0,0,-1),(u[0],u[1],0))
    add(start,32526,10,*D,side*50,r)
    for p in (D,E):add(start,2780,0,*p,side*60,R90)
    # Front leg, assembled on pages 25–26 / 36–37.
    down=((D[0]-C[0])/60,(D[1]-C[1])/60,0)
    back=(down[1],-down[0],0)
    leg=matrix(down,back,(0,0,-1))
    o=(D[0]-10*back[0],D[1]-10*back[1],side*70)
    p=start+2
    place(p,3702,27,o,leg)
    place(p,42022,27,o,leg,(-60,-24,0),R270)
    place(p,4287,27,o,leg,(70,0,-side*20),I if side>0 else R180)
    place(p,'3709b',191,o,leg,(60,-8,-side*30),R90)
    place(p,3743,15,o,leg,(70,-16,-side*30),R90)
    place(p+1,4287,27,o,leg,(-70,24,0),R270)
    place(p+1,2654,0,o,leg,(60,24,-side*10))
    add(start+5,3713,71,*C,side*90)
    # Rear leg: two opposed studded pins, joined to the upper body and link.
    A=(240,-38)
    B=min(circle(A,40,E,120),key=lambda p:p[1])
    up=((B[0]-A[0])/40,(B[1]-A[1])/40,0)
    back=(-up[1],up[0],0)
    rear=matrix(up,back,(0,0,1))
    o=(A[0]-10*back[0],A[1]-10*back[1],side*50)
    p=start+7
    place(p,3666,15,o,rear,(0,24,0))
    place(p,2458,71,o,rear,(0,0,0),I if side>0 else R180)
    place(p,2458,71,o,rear,(40,0,0),R180 if side>0 else I)
    place(p,3701,27,o,rear,(-60,0,0))
    place(p,3710,15,o,rear,(-100,24,0))
    place(p,3001,191,o,rear,(-120,0,side*10),R90)
    place(p,42022,27,o,rear,(0,-24,0),R90)
    place(p,4286,191,o,rear,(50,-24,0),R90)
    place(p+1,3743,15,o,rear,(-130,-8,side*10),R90)
    w=((B[0]-E[0])/120,(B[1]-E[1])/120,0)
    link=matrix((w[1],-w[0],0),(0,0,-1),w)
    add(p+2,32524,10,E[0]+60*w[0],E[1]+60*w[1],side*70,link)
# Neck and sensor head, built on pages 45–52, mounted on page 53.
add(45,32001,191,-130,-24,0)
add(45,57909,72,-90,-48,0)
add(45,3003,0,-130,-48,0)
add(46,57909,72,-170,-48,0,R180)
add(46,92013,43,-250,-48,0)
for x in (-110,-150):add(47,15535,72,x,-56,0)
add(48,20844,71,-270,-72,0,R180)
add(49,3176,71,-270,-32,0,R90)
add(49,'4032a',10,-270,-40,0)
add(49,'3023b',15,-260,-24,0,R90)
add(50,2654,0,-280,-24,0)
for side in (-1,1):
    add(51,44728,15,-270,-80,side*10,I if side<0 else R180)
    face=matrix((1,0,0),(0,0,-side),(0,side,0))
    add(52,'14769p01',15,-270,-60,side*32,face)
add(55,93273,322,10,-56,0)
# Page 57 is an unnumbered overview. Tail and final reinforcement.
add(58,32001,191,470,-24,0)
for z in (-10,10):add(58,4286,191,480,-48,z,R270)
add(58,3004,322,460,-48,0,R90)
add(58,92013,43,430,-48,0,R180)
add(58,17114,0,350,-48,0)
for z in (-30,30):
    add(61,3701,27,90,-80,z)
    add(61,3700,27,110,-104,z)
    add(61,'3040b',27,80,-104,z,R90)
for x,page in [(-10,63),(270,64)]:
    for z in (-30,30):add(page,3665,191,x,0,z,R90 if x<0 else R270)
for z in (-30,-10,10,30):
    add(65,60481,71,260,-104,z,R270)
# The small plant is part of the final source instruction.
add(67,'4032a',10,-170,96,210)
add(67,4727,10,-170,72,210)
for x in (-180,-160):add(67,15279,10,x,64,210)
m.write()
