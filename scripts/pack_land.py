"""Lighten Natural Earth 1:50m public-domain land for local canvas display."""
from pathlib import Path
import json
import sys

def turn(p,a,b):
    dx,dy=b[0]-a[0],b[1]-a[1]
    d=dx*dx+dy*dy
    f=max(0,min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/d)) if d else 0
    return (p[0]-a[0]-f*dx)**2+(p[1]-a[1]-f*dy)**2

def line(points,tolerance):
    keep=[0,len(points)-1]
    stack=[(0,len(points)-1)]
    while stack:
        l,r=stack.pop()
        if r<=l+1: continue
        a,b=points[l],points[r]
        d,i=max((turn(points[i],a,b),i) for i in range(l+1,r))
        if d>tolerance*tolerance:
            keep.append(i)
            stack.extend(((l,i),(i,r)))
    return [points[i] for i in sorted(keep)]

def ring(points):
    slim=line(points,.18)
    if len(slim)<4:
        slim=points
    return [[round(x,3),round(y,3)] for x,y in slim]

def useful(poly):
    flat=poly[0]
    x,y=zip(*flat)
    return (max(x)-min(x))*(max(y)-min(y))>=.025

def main():
    src=json.loads(Path(sys.argv[1]).read_text())
    output=[]
    for f in src['features']:
        g=f.get('geometry')
        if not g: continue
        polys=g['coordinates'] if g['type']=='MultiPolygon' else [g['coordinates']]
        slim=[[ring(r) for r in p if len(r)>=4] for p in polys if p and useful(p)]
        if slim:
            output.append({'type':'Feature','properties':{},'geometry':{'type':'MultiPolygon','coordinates':slim}})
    Path(sys.argv[2]).write_text(json.dumps({'type':'FeatureCollection','features':output},separators=(',',':')))
if __name__=='__main__': main()
