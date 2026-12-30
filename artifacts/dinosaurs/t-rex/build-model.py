"""T-Rex, reconstructed page by page from the supplied WeDo instructions."""
import sys
from pathlib import Path
from math import sqrt,atan2,cos,sin
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from build_support import Model,I,R90,R180,R270,matrix
from geometry_helpers import place,circle
from flexible_parts import fitted_belt
m=Model('t-rex','T-Rex');add=m.add
flip=(1,0,0,0,-1,0,0,0,-1)
for z in (-20,20):add(1,32001,191,0,0,z)
add(2,3001,191,20,-24,0,R90)
for z in (-20,20):add(3,'32064c',72,-20,-24,z,R90)
for side,p in [(-1,4),(1,7)]:
 add(p,3703,27,100,-48,side*30)
 add(p,3702,27,300,-48,side*10)
 add(p,2780,0,240,-38,side*20,R90)
add(10,32059,27,200,-24,0,R270)
for x in (180,220):add(10,3700,27,x,-48,0,R90)
add(10,87083,72,200,-38,0)
add(10,3713,71,200,-38,0,R90)
add(10,32270,0,164,-38,0,R90)
for z in (-30,30):add(12,60479,15,140,-56,z)
add(13,21980,71,220,-104,0,R90)
add(14,32062,4,180,-78,0)
add(14,32269,0,164,-78,0,R90)
add(15,32059,27,0,-56,0,R90)
for z in (-20,20):add(17,3738,10,100,-64,z)
for z in (-30,30):add(18,3895,27,100,-88,z)
add(19,3001,191,-20,-80,0,R90)
for z in (-30,30):add(20,3665,191,-50,-80,z,R90)
add(21,3001,191,-20,-104,0,R90)
add(22,92013,43,-40,-128,0,R180)
add(22,'32064c',72,0,-128,0,R90)
for z in (-10,10):add(23,4286,191,0,-152,z,R90)
add(24,'19071c01',15,80,-136,0,R90)
add(26,44294,71,140,-38,0,R90)
add(26,32198,19,140,-38,0)
for side in (-1,1):
 for x in (100,140):add(27,2780,0,x,-38,side*40,R90)
 add(28,32526,10,100,42,side*50,matrix((1,0,0),(0,0,1),(0,-1,0)))
 add(29,4185,43,140,-38,side*64)
 add(30,4519,71,100,42,side*40,R90)
 add(31,4185,43,100,42,side*64)
 add(31,2815,0,100,42,side*64)
 add(31,3749,19,100+side*20,42,side*76,R90)
 # Equal pulley radii: fitted belt follows the 89.44 LDU centre spacing.
 b=add(33,85546,14,120,2,side*64,matrix((-.4472136,.8944272,0),(-.8944272,-.4472136,0),(0,0,1)))
 m.geometry(b,'t-rex-belt.dat','WeDo 85546 fitted drive belt',fitted_belt(sqrt(8000),26,2))
add(31,32062,4,100,42,0,R90)
for z in (-20,20):add(31,59443,71,100,42,z)
# The upper pin brick and shaped lower link meet at a freely moving knee.
for side,p in [(-1,34),(1,39)]:
 A=(100,-102);C=(100+side*20,42)
 B=min(circle(A,80,C,sqrt(8000)),key=lambda q:q[0])
 u=((A[0]-B[0])/80,(A[1]-B[1])/80,0);v=(-u[1],u[0],0)
 r=matrix(u,v,(0,0,1));o=((A[0]+B[0])/2-10*v[0],(A[1]+B[1])/2-10*v[1],side*70)
 def pp(pg,pt,co,at,rot=I):return place(m,pg,pt,co,o,r,at,rot)
 pp(p,3666,15,(0,24,0));pp(p,3004,322,(0,0,0))
 pp(p,2458,71,(40,0,0),I if side>0 else R180)
 pp(p,2458,71,(-40,0,0),R180 if side>0 else I)
 pp(p,42022,27,(-40,-24,0),R270)
 a=atan2(C[1]-B[1],C[0]-B[0])-atan2(-80,-40)
 r=matrix((cos(a),sin(a),0),(-sin(a),cos(a),0),(0,0,1))
 o=(B[0]+10*sin(a),B[1]-10*cos(a),side*90)
 q=p+2
 pp(q,4287,27,(0,24,0),R90);pp(q,3700,27,(0,0,0))
 pp(q,4287,27,(0,-24,0),R90);pp(q,42022,27,(-40,-48,0),R270)
 pp(q+1,32530,0,(-40,-48,0))
 # Small foot rotates about the lower pin connector.
 foot=I
 F=(C[0]-20*sin(a),C[1]+20*cos(a))
 fo=(F[0]-20,F[1]-10,side*110)
 def fp(pg,pt,co,at,rot=I):return place(m,pg,pt,co,fo,foot,at,rot)
 q=79 if side<0 else 81
 fp(q,3710,15,(0,24,0));fp(q,'3023b',15,(-20,16,0));fp(q,2654,0,(20,24,0))
 fp(q,3701,27,(0,0,0));fp(q,6141,0,(10,-8,0));fp(q,2780,0,(20,10,side*-10),R90)
 fp(q,50950,27,(-40,0,0),R90);fp(q+1,'3040b',27,(-50,-24,0),R90)
# Hinged jaw and head on the body fork.
add(44,60474,322,-240,-104,0)
add(44,92013,43,-200,-128,0)
for z in (-30,30):add(44,3743,15,-230,-112,z)
for z in (-10,10):add(45,'3023b',15,-250,-112,z)
add(46,15535,72,-230,-120,0)
add(47,17114,0,-120,-128,0)
add(47,3941,43,-120,-104,0)
add(47,'4032a',10,-120,-136,0)
for x in (-180,-140,-100):add(50,'3709b',191,x,-168,0,R90)
add(51,32001,191,-140,-176,0)
add(52,'4032a',10,-120,-184,0)
for z in (-30,30):
 add(53,4286,191,-140,-200,z,R90)
 add(54,3004,322,-170,-192,z)
 add(55,3710,15,-220,-160,z)
 add(57,3010,322,-220,-192,z)
 add(59,3665,191,-120,-160,z,R90)
add(55,60474,322,-240,-168,0)
add(55,'3023b',15,-260,-160,0,R90)
for z in (-20,20):add(58,6141,0,-240,-152,z,flip)
add(60,87083,72,-120,-168,0,matrix((0,-1,0),(1,0,0),(0,0,1)))
add(64,20844,71,-230,-216,0,R90)
add(65,'3709b',191,-140,-208,0,R90)
for side in (-1,1):
 add(66,44728,15,-140,-216,side*30,I if side<0 else R180)
 add(67,'14769p01',15,-140,-196,side*52,matrix((1,0,0),(0,0,-side),(0,side,0)))
# Decorative overview 71 is not a construction step.
for z in (-10,10):add(72,3666,15,-160,-224,z)
add(73,'3023b',15,-220,-232,0,R90)
for z in (-30,-10,10,30):add(74,85984,191,-160,-232,z)
for z in (-30,30):add(75,93273,322,-170,-224,z,R90)
for side in (-1,1):
 add(76,3706,0,-20,-14,0,R90) if side<0 else None
 add(76,32013,15,-20,-14,side*64,matrix((0,0,1),(-1,0,0),(0,-1,0)))
 add(76,32062,4,-20,16,side*64,matrix((0,1,0),(1,0,0),(0,0,-1)))
 add(76,32192,27,-20,56,side*64,matrix((0,0,1),(1,0,0),(0,1,0)))
# Tail tip attaches to the rear axle and socket pair.
add(84,32001,191,420,-48,0)
for x in (410,450):add(84,'3040b',0,x,-72,0,R270)
add(84,92013,43,300,-48,0)
add(84,57909,72,380,-48,0,R180)
add(84,'32064c',72,410,-72,0,R90)
add(84,3001,322,320,-72,0)
add(85,3003,322,300,-48,0)
for z in (-30,30):
 add(87,3701,27,180,-112,z)
 add(88,'3040b',27,210,-136,z,R270)
 add(89,42022,43,160,-136,z,R270)
# Upper jaw rests on the central ball brick, with clearance over the racks.
for part in m.parts:
 if 50 <= part['step'] <= 67 or 72 <= part['step'] <= 75:part['position'][1]+=32
m.write()
