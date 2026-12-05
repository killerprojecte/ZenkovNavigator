"""Bake a compact navigation graph from a local FBX extraction and reference POI metadata.

Mesh coordinates are (-world.x, world.y * 1.5, world.z). Grid cells preserve
multiple walkable heights. Special links are separate, auditable records.
"""
import gzip, json, math, sys, collections
from pathlib import Path
from itertools import product

src, output = map(Path, sys.argv[1:3])
read=lambda n:json.loads((src/n).read_text())
STEP=1.6
transit=json.loads(Path(__file__).with_name("transit.json").read_text())

def crosses(a,b,line):
    # User-confirmed blocked crossings. Include a node touching the barrier
    # so that a grid vertex on the line cannot bridge it in two hops.
    c,d=line
    def side(p,q,r):return (q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0])
    a,b=(a[1],a[3]),(b[1],b[3])
    if any(max(p[k],q[k])<min(u[k],v[k]) for k in (0,1) for p,q,u,v in [(a,b,c,d),(c,d,a,b)]):return False
    return side(a,b,c)*side(a,b,d)<=0 and side(c,d,a)*side(c,d,b)<=0
def blocked(i,j):
    a,b=nodes[i],nodes[j]
    return any(a[0]==cut['floor'] and all(cut['height'][0]<=n[2]<=cut['height'][1] for n in (a,b)) and crosses(a,b,cut['line']) for cut in transit.get('walkCuts',[]))

nodes, lookup, edges = [], {}, []
def add(f,x,y,z):
    i=len(nodes); nodes.append([f, round(x,2), round(y,2), round(z,2)]); return i
for f in (1,2,3):
    mesh=read(f'0{f}.json')
    pos=mesh['positions']
    grid=collections.defaultdict(list)
    for i,j,k in mesh['triangles']:
        ax,ay,az=pos[i]; bx,by,bz=pos[j]; cx,cy,cz=pos[k]
        ux,uy,uz=bx-ax,by-ay,bz-az
        vx,vy,vz=cx-ax,cy-ay,cz-az
        nx,ny,nz=uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx
        # Blender preserves the upward-facing base geometry, but some walkable
        # surface islands have inverse winding. Processing both needs height
        # de-duplication to avoid phantom parallel paths from shallow bases.
        if abs(ny)<.001 or abs(ny)/math.sqrt(nx*nx+ny*ny+nz*nz)<.65:continue
        loX,hiX=math.ceil(min(ax,bx,cx)/STEP),math.floor(max(ax,bx,cx)/STEP)
        loZ,hiZ=math.ceil(min(az,bz,cz)/STEP),math.floor(max(az,bz,cz)/STEP)
        for gx,gz in product(range(loX,hiX+1),range(loZ,hiZ+1)):
            dx,dz=gx*STEP-ax,gz*STEP-az
            u=(vx*dz-vz*dx)/ny
            v=(uz*dx-ux*dz)/ny
            if u>=-.0001 and v>=-.0001 and u+v<=1.0001:
                grid[gx,gz].append(ay+u*uy+v*vy)
    for (gx,gz), hs in sorted(grid.items()):
        last=-math.inf
        for y in sorted(hs,reverse=True):
            if abs(y-last)<2.2:continue
            last=y
            lookup.setdefault((f,gx,gz),[]).append(add(f,gx*STEP,y,gz*STEP))
parent=list(range(len(nodes)))
def root(i):
    while parent[i]!=i:
        parent[i]=parent[parent[i]]; i=parent[i]
    return i
def viable(i,j):
    a,b=nodes[i],nodes[j]; return abs(a[2]-b[2])<=2.3
for (f,x,z), ids in lookup.items():
    for dx,dz in [(1,0),(0,1),(1,1),(1,-1)]:
        for i,j in product(ids,lookup.get((f,x+dx,z+dz),[])):
            if not viable(i,j) or blocked(i,j):continue
            if dx and dz and any(not any(viable(i,k) and viable(j,k) and not blocked(i,k) and not blocked(j,k) for k in lookup.get(side,[])) for side in [(f,x+dx,z),(f,x,z+dz)]):continue
            edges.append((i,j));parent[root(j)]=root(i)
sizes=collections.Counter(root(i) for i in range(len(nodes)))
nav={i:[] for i in (1,2,3)}
for i,row in enumerate(nodes):nav[row[0]].append(i)
def attach(f,x,y,z):
    i=min(nav[f],key=lambda i:(nodes[i][1]+x)**2+2.5*(nodes[i][2]-y*1.5)**2+(nodes[i][3]-z)**2)
    n=nodes[i]; delta=math.dist((n[1],n[2],n[3]),(-x,y*1.5,z))
    return (i, round(delta,1))
def contains(s,x,y,z):
    if not s['base']-.5<=y<=s['top']+.5:return False
    inside=False; a=s['ring'][-1]
    for b in s['ring']:
        if (a[1]>z)!=(b[1]>z) and x < a[0]+(b[0]-a[0])*(z-a[1])/(b[1]-a[1]): inside=not inside
        a=b
    return inside
points=read('pois.json')['points']; rooms=read('regions.json')['rooms']; layers=read('minimap.json')['layers']
def layer_for(p):
    x,y,z=(p['world'][a] for a in 'xyz')
    return next((l for l in layers if l['minY']<=y<=l['maxY'] and abs(x-l['centerX'])*2*l['scale']<=l['width'] and abs(z-l['centerZ'])*2*l['scale']<=l['height']),None)
records=[]
areas=[]
def record(id,label,f,x,y,z,kind,**attrs):
    idx,delta=attach(f,x,y,z)
    rec=dict(id=id,label=label,floor=f,node=idx,kind=kind,offset=delta,**attrs)
    records.append(rec)
    return rec
for p in points:
    kind=p['kind']; id=p['id']
    if kind not in ('spawn','power','portal','exit') and p.get('doorSubtype')!='reader':continue
    f=(layer_for(p) or {}).get('group',p.get('floor'))
    if not f: continue
    classif= None
    if id=='173200098:201':kind, classif='exit','final'
    if kind=='exit' and '奇遇' in p['name']:classif='monster'
    if p.get('doorSubtype')=='reader':kind='card'
    attrs={} if classif is None else {'exit':classif}
    record(id,p['name'],f,*(p['world'][a] for a in 'xyz'),kind,**attrs)

for r in rooms:
    f=r['group']
    if f not in (1,2,3):continue
    # Mark only presence, not container positions or counts.
    samples=[p for p in points if p['kind'] in ('container','door') and any(contains(s,**p['world']) for s in r['shapes'])]
    loot=any(p['kind']=='container' for p in samples)
    key=any(p.get('doorSubtype') in ('reader','keyed') for p in samples)
    shape=r['shapes'][0]
    x=sum(p[0] for p in shape['ring'])/len(shape['ring'])
    z=sum(p[1] for p in shape['ring'])/len(shape['ring'])
    ref=next((p for p in samples if p['kind']=='container'),None)
    if ref:
        x,y,z=map(ref['world'].get,'xyz')
    else:y=shape['base']+.4
    record(r['id'],r['zh'],f,x,y,z,'room',loot=loot,key=key)
    def prism(shape):
        return [round(shape['base']*1.5,2),round(shape['top']*1.5,2),
                [[round(-x,2),round(z,2)] for x,z in shape['ring']]]
    # Store every footprint/sub-height, not the source POIs or 3D meshes.
    areas.append(dict(id=r['id'],floor=f,shapes=[prism(s) for s in r['shapes']],
                      holes=[prism(s) for s in r.get('holes',[])]))
for id,label,f,x,y,z,kind,*extra in transit['anchors']:
    record(id,label,f,x,y,z,kind,**({'exit':extra[0],'approx':len(extra)==1} if extra else {}))
indexed={r['id']:r for r in records}
for a,b,*_ in transit['links']:
    if a not in indexed or b not in indexed:raise ValueError((a,b))
for rec in records:
    if rec['kind']!='room' or rec['offset']>4:print(rec, 'component',root(rec['node']),sizes[root(rec['node'])])
print('mesh nodes',len(nodes),'walk links',len(edges),'components',sizes.most_common(24))
def protected(n,rule):
    f,x,y,z=n
    xmin,xmax,zmin,zmax=rule['bounds']; low,high=rule['height']
    return rule['floor']==f and low<=y<=high and xmin<=x<=xmax and zmin<=z<=zmax
card_walk=[(i,j) for i,j in edges if any(protected(nodes[i],r)!=protected(nodes[j],r) for r in transit.get('walkAccess',[]))]
result=dict(cardWalk=card_walk,version="3.4.0",cell=STEP,nodes=nodes,walk=edges,points=records,areas=areas,links=transit["links"])
payload=(json.dumps(result,ensure_ascii=False,separators=(',',':'))+'\n').encode()
output.write_bytes(gzip.compress(payload,compresslevel=9,mtime=0) if output.suffix in ('.gz','.mapdata') else payload)
