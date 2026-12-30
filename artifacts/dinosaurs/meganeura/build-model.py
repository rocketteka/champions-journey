"""Meganeura: four geared wings, temporary supports and replaceable sensor face."""
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from build_support import Model,I,R90,R180,R270,matrix
from geometry_helpers import place
m=Model('meganeura','Meganeura');add=m.add
flip=(1,0,0,0,-1,0,0,0,-1)
temporary=[]
# Rear wings, fixed in the level alignment shown on source page 28.
for side in (-1,1):
 r=R90 if side<0 else R270
 add(1,3895,27,80,-104,side*200,r)
 add(1,'32064c',72,80,-104,side*60,r)
 add(1,3666,15,80,-80,side*100,r)
 add(1,4162,71,80,-112,side*120,r)
 temporary.append(add(2,3004,322,80,-80,side*300,r))
add(3,3702,27,60,-104,0,R90)
add(3,2458,71,40,-104,0,R270)
for side,p in [(-1,3),(1,4)]:
 add(p,87083,72,60,-94,side*60)
 add(p,32198,19,40,-94,side*60,R90)
 add(5,3713,71,100,-94,side*60,R90)
# The central transmission and long top spine.
add(7,3738,10,20,-72,0)
for z in (-10,10):add(7,3710,15,0,-64,z)
for x in (0,40):add(8,2654,0,x,-56,0)
add(9,4282,0,160,-80,0)
add(9,'3069b',322,-40,-80,0,R90)
add(10,2458,71,-20,-104,0,R90)
for z in (-10,10):add(10,3700,27,0,-104,z)
add(11,44294,71,0,-94,0,R90)
for z in (-60,60):add(11,32270,0,0,-94,z)
# Front wings; left wing temporarily moves away on page 42 for access.
front_left=[]
for side,p in [(-1,16),(1,22)]:
 start=len(m.parts);r=R90 if side<0 else R270
 add(p,3703,27,-80,-96,side*140,r)
 add(p,'32064c',72,-60,-96,side*60,r)
 add(p,'3709b',191,-70,-104,side*80,r)
 add(p,2780,0,-100,-86,side*20)
 add(p if side>0 else 17,2654,0,-70,-72,side*80)
 temporary.append(add(23 if side>0 else 18,3004,322,-80,-72,side*280,r))
 if side<0:front_left.extend(range(start,len(m.parts)-1))
add(19,3702,27,-40,-96,0,R90)
for z in (-50,50):add(19,4287,27,-40,-72,z,R90)
for side,p in [(-1,20),(1,24)]:
 add(p,3706,0,-60,-86,side*60)
 add(p,4185,43,-24,-86,side*60,R90)
 add(p,32269,0,-8,-86,side*60,R90)
for z in (-10,10):add(29,3666,15,10,-112,z)
add(30,32530,0,-40,-120,0,R90)
add(30,2780,0,-60,-130,0)
# Motor, three-brick support column and hub.
add(33,4282,0,120,0,0)
add(33,21980,71,-20,-56,0,R90)
add(33,4519,71,-64,-30,0)
add(33,2780,0,-60,-10,0)
add(34,'3709b',191,-20,-56,0,R90)
add(34,'3709b',191,140,-8,0)
for y in (-32,-56,-80):add(35,3003,0,120,y,0)
for side in (-1,1):
 add(36,32059,27,240,-8,side*40,I if side<0 else R180)
 add(36,85984,191,240,-8,side*70,R90)
add(37,'19071c01',15,260,-80,0,R90)
# Four supports are removed and then reused in the head and lower legs.
for index in temporary:
 m.state(index,m.parts[index]['step']);m.state(index,41,visible=False)
for index in front_left:
 m.state(index,m.parts[index]['step'])
 p=m.parts[index]['position'];m.state(index,42,position=(p[0]-140,p[1],p[2]))
 m.state(index,45)
# Vertical tie: upper and lower pins are separated by five 20-LDU intervals.
add(43,32524,10,-60,-70,0,matrix((0,0,1),(1,0,0),(0,1,0)))
for x in (-76,-84):add(44,4185,43,x,-30,0,R90)
for z in (-60,60):add(46,3713,71,-100,-86,z,R90)
# Crank arm joins the front-wing pin and a pulley hole.
add(47,32526,10,-104,-10,20,matrix((0,0,-1),(1,0,0),(0,-1,0)))
add(47,'32123a',14,-112,-90,-60,R90)
add(47,2780,0,-100,-10,20)
add(47,2780,0,-100,-90,0)
# Broad two-wheel eye assembly under the motor platform.
for z in (-10,10):
 add(50,60479,15,-20,8,z)
 add(50,3701,27,-100,-16,z)
 add(51,3701,27,-100,-40,z)
for x in (-120,-80):add(50,2780,0,x,-6,0,R90)
add(52,3003,322,-80,-64,0)
def reuse(index,page,pos,rot=I):
 m.state(index,page,position=pos,rotation=rot)
 m.parts[index]['position']=list(pos);m.parts[index]['rotation']=list(rot)
reuse(temporary[0],52,(-80,-88,0),R90)
for z in (-10,10):
 add(53,87087,15,-110,-64,z,R90)
 add(53,93273,322,-100,-64,z,R90)
add(54,44294,71,-100,-30,0,R90)
for side in (-1,1):
 add(54,10928,72,-100,-30,side*28)
 face=matrix((1,0,0),(0,0,-side),(0,side,0))
 add(55,3941,43,-100,-30,side*54,face)
 add(55,60474,322,-100,-30,side*62,face)
 add(55,56891,0,-100,-30,side*50)
 add(57,'14769p01',15,-100,-30,side*70,face)
for x in (100,140):add(61,3710,15,x,16,0,R90)
# Removable mouth, subsequently replaced by the motion sensor.
mouth=[]
face=matrix((0,0,1),(1,0,0),(0,1,0))
mouth.append(add(63,44728,15,-128,-54,0,face))
mouth.append(add(63,85984,191,-128,-34,0,face))
for z in (-10,10):mouth.append(add(63,50950,27,-152,-44,z,face))
for i in mouth:m.state(i,63);m.state(i,96,visible=False)
for x,z in [(-80,-260),(-80,260),(80,-280),(80,280)]:
 add(65,32001,191,x,-112 if x>0 else -104,z,R90)
add(65,4287,27,-140,8,0,R90)
for z in (-10,10):
 add(68,'3040b',27,40,-136,z,R270)
 add(68,6141,0,50,-144,z)
 add(69,42022,27,-20,-136,z,R90)
for x in (-20,40):
 for z in (-30,30):add(70,4286,191,x,-136,z,I if z<0 else R180)
# Six lower limbs, attached below the chassis.
# Model the subassembly upside down, as installed on page 78.
o=(20,24,0);r=flip
def lp(pg,pt,co,at,q=I):return place(m,pg,pt,co,o,r,at,q)
lp(72,3738,10,(0,0,0))
for side in (-1,1):lp(72,57909,72,(40,-24,side*10),R90 if side<0 else R270)
for i,p,at in [(temporary[1],72,(60,-24,0)),(temporary[2],73,(0,-24,0)),(temporary[3],74,(-60,-24,0))]:
 pos=(o[0]+at[0],o[1]-at[1],-at[2]);reuse(i,p,pos,flip)
for z in (-10,10):lp(73,42022,43,(0,-24,z),R270)
lp(74,17114,0,(-40,-24,0),R90)
for x in (-40,40):
 for side in (-1,1):
  lp(75,92013,43,(x,-24,side*80),R90 if side>0 else R270)
  lp(76,'3023b',15,(x,-32,side*80),R90)
for z in (-10,10):lp(76,'3023b',15,(60,-32,z))
# Rear abdomen, attached to the underside of the hub.
add(80,64799,71,340,0,0)
for z in (-20,20):add(80,3001,191,360,-24,z)
for x in (330,350):add(81,3010,322,x,-48,0,R90)
for z in (-20,20):add(82,3001,322,400,-48,z)
for z in (-30,-10,10,30):add(83,3665,191,410,-24,z,R270)
add(84,3001,191,360,-72,0,R90)
add(85,3176,71,410,-56,0,R270)
add(85,85984,191,410,-56,0,R270)
for z in (-30,30):add(86,42022,27,350,-72,z,R270)
for z in (-30,30):add(89,4162,71,280,-80,z)
add(92,20841,71,140,-104,0,R90)
add(97,20844,71,-144,-54,0,face)
for index,p in enumerate(m.parts):
 if index not in temporary and (16<=p['step']<=24 or (p['step']==65 and p['position'][0]==-80)):p['position'][1]-=8
for e in m.states:
 index=int(e['id'].split('-')[-1].split('.')[0])
 if 16<=m.parts[index]['step']<=24 and e['page']<52:e['position'][1]-=8
m.write()
