"""LDraw surface geometry for the kit's flexible rubber belts in their fitted shape."""
from math import sin,cos,acos,pi,sqrt

def crossed_belt(distance=80,radius=26,tube=2):
    a=acos(2*radius/distance);pts=[]
    for i in range(49):
        t=a+(2*pi-2*a)*i/48
        pts.append((0,radius*sin(t),-distance/2+radius*cos(t)))
    start=pts[-1];end=(0,radius*sin(a),distance/2-radius*cos(a))
    for i in range(1,25):
        t=i/24;pts.append((2.5*sin(pi*t),start[1]*(1-t)+end[1]*t,start[2]*(1-t)+end[2]*t))
    for i in range(1,49):
        t=pi-a-(2*pi-2*a)*i/48
        pts.append((0,radius*sin(t),distance/2+radius*cos(t)))
    start=pts[-1];end=pts[0]
    for i in range(1,24):
        t=i/24;pts.append((-2.5*sin(pi*t),start[1]*(1-t)+end[1]*t,start[2]*(1-t)+end[2]*t))
    rings=[]
    for i,p in enumerate(pts):
        prev=pts[i-1];nxt=pts[(i+1)%len(pts)]
        tangent=[nxt[j]-prev[j] for j in range(3)];length=sqrt(sum(v*v for v in tangent));tangent=[v/length for v in tangent]
        normal=[1-tangent[0]*tangent[j] if j==0 else -tangent[0]*tangent[j] for j in range(3)]
        length=sqrt(sum(v*v for v in normal));normal=[v/length for v in normal]
        b=[tangent[1]*normal[2]-tangent[2]*normal[1],tangent[2]*normal[0]-tangent[0]*normal[2],tangent[0]*normal[1]-tangent[1]*normal[0]]
        rings.append([tuple(p[j]+tube*(cos(k*pi/4)*normal[j]+sin(k*pi/4)*b[j]) for j in range(3)) for k in range(8)])
    lines=['0 // WeDo part 85546, elastically fitted over two crossed belt pulleys.','0 BFC NOCERTIFY']
    for i,ring in enumerate(rings):
        other=rings[(i+1)%len(rings)]
        for k in range(8):
            vertices=[ring[k],ring[(k+1)%8],other[(k+1)%8],other[k]]
            lines.append('4 16 '+' '.join(f'{v:.5f}' for p in vertices for v in p))
    return lines

def fitted_belt(distance=80,radius=8,tube=1.6):
    """Open belt in XY, shaft axis Z; real kit belt deformed around two equal shafts."""
    pts=[]
    for i in range(33):
        t=pi/2+pi*i/32;pts.append((-distance/2+radius*cos(t),radius*sin(t),0))
    for i in range(33):
        t=-pi/2+pi*i/32;pts.append((distance/2+radius*cos(t),radius*sin(t),0))
    rings=[]
    for i,p in enumerate(pts):
        prev=pts[i-1];nxt=pts[(i+1)%len(pts)];dx=nxt[0]-prev[0];dy=nxt[1]-prev[1];d=sqrt(dx*dx+dy*dy)
        rings.append([(p[0]-tube*dy/d*cos(k*pi/4),p[1]+tube*dx/d*cos(k*pi/4),tube*sin(k*pi/4)) for k in range(8)])
    lines=['0 BFC NOCERTIFY']
    for i,ring in enumerate(rings):
        other=rings[(i+1)%len(rings)]
        for k in range(8):lines.append('4 16 '+' '.join(f'{v:.5f}' for p in [ring[k],ring[(k+1)%8],other[(k+1)%8],other[k]] for v in p))
    return lines
