"""Rigid transforms and planar pin-link geometry shared by the source reconstructions."""
from math import sqrt
from build_support import I,matrix

def mm(a,b):return tuple(sum(a[i*3+k]*b[k*3+j] for k in range(3)) for i in range(3) for j in range(3))
def mv(a,p):return tuple(sum(a[i*3+j]*p[j] for j in range(3)) for i in range(3))
def place(model,page,part,col,o,r,p=(0,0,0),q=I):
 v=mv(r,p);return model.add(page,part,col,*(o[i]+v[i] for i in range(3)),mm(r,q))
def circle(a,ra,b,rb):
 dx,dy=b[0]-a[0],b[1]-a[1];d=sqrt(dx*dx+dy*dy)
 if not abs(ra-rb)-1e-6<=d<=ra+rb+1e-6:raise ValueError('Pin linkage cannot close')
 x=(ra*ra-rb*rb+d*d)/(2*d);h=sqrt(max(0,ra*ra-x*x))
 c=(a[0]+x*dx/d,a[1]+x*dy/d)
 return [(c[0]+s*h*-dy/d,c[1]+s*h*dx/d) for s in (-1,1)]
