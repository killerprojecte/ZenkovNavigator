"""Bake a compact navigation graph from a local FBX extraction and reference POI metadata.

Mesh coordinates are (-world.x, world.y * 1.5, world.z). Grid cells preserve
multiple walkable heights. Special links are separate, auditable records.
"""
import gzip, json, math, sys, collections
from functools import lru_cache
from pathlib import Path
from itertools import product
from geometry import Walls,chambers,split_at_doors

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
def annotated_cut(a,b):
    return any(a[0]==cut['floor'] and all(cut['height'][0]<=n[2]<=cut['height'][1] for n in (a,b)) and crosses(a,b,cut['line']) for cut in transit.get('walkCuts',[]))
@lru_cache(maxsize=None)
def blocked(i,j):
    a,b=nodes[i],nodes[j]
    return walls.hit(a,b) or annotated_cut(a,b)


terrain={}
for f in (1,2,3):
    ground=read(f'0{f}.json')
    items=[dict(ground,kind='ground')]
    visual=read(f'ref-floor-{f}.json')
    for part in visual['meshes']:
        material=visual['materials'][part['material']]['name']
        if material=='Map3DRailTrack':
            rail=read(part['name']+'.json')
            items.append(dict(rail,kind='rail'))
        if material!='3dmap_default_Building':continue
        v,i=part['positions'],part['indices']
        items.append(dict(kind='building',positions=[v[k:k+3] for k in range(0,len(v),3)],triangles=[i[k:k+3] for k in range(0,len(i),3)]))
    terrain[f]=items
walls=Walls(terrain,STEP*3)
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
# Restore only player-confirmed walking seams. A render-only slab may
# close over a ramp; only allow an exact adjacent cell pair across that face.
walk_only_bridges=[]
for bridge in transit.get('walkBridges',[]):
    def end(side):
        x,z=bridge[side+'XZ']
        y=bridge.get(side+'Height',bridge.get('height'))
        return next(i for i in lookup[bridge['floor'],round(x/STEP),round(z/STEP)]
                    if abs(nodes[i][2]-y)<.1)
    a,b=end('from'),end('to')
    left,right=nodes[a],nodes[b]
    override=bridge.get('ignoreModelWall',False)
    if override and math.dist(left[1::2],right[1::2])>STEP+.01:raise ValueError(bridge['id']+' skips cells')
    if not viable(a,b) or annotated_cut(left,right) or (not override and walls.hit(left,right)):
        raise ValueError(bridge['id']+' intersects a wall or changes levels abruptly')
    (walk_only_bridges if bridge.get('keepRoomBoundary') else edges).append(tuple(sorted((a,b))))
    parent[root(b)]=root(a)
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
points=read('pois.json')['points']
key_rooms=transit['keyRooms']; used_readers=set(key_rooms.values())
poi_by_id={p['id']:p for p in points}
rooms=read('regions.json')['rooms']; layers=read('minimap.json')['layers']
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
    if id=='173200098:201':kind='exit'
    if kind=='exit':
        classif=transit['evacuationAnchors'].get(id)
        if not classif:continue
    if p.get('doorSubtype')=='reader':
        if id in used_readers:continue
        kind='card'
    attrs={} if classif is None else {'exit':classif}
    record(id,p['name'],f,*(p['world'][a] for a in 'xyz'),kind,**attrs)

for r in rooms:
    f=r['group']
    if f not in (1,2,3):continue
    # Mark only presence, not container positions or counts.
    samples=[p for p in points if p['kind'] in ('container','door') and any(contains(s,**p['world']) for s in r['shapes'])]
    loot=any(p['kind']=='container' for p in samples)
    shape=r['shapes'][0]
    x=sum(p[0] for p in shape['ring'])/len(shape['ring'])
    z=sum(p[1] for p in shape['ring'])/len(shape['ring'])
    ref=next((p for p in samples if p['kind']=='container'),None)
    if ref:
        x,y,z=map(ref['world'].get,'xyz')
    else:y=shape['base']+.4
    record(r['id'],r['zh'],f,x,y,z,'room',loot=loot)
    def prism(shape):
        return [round(shape['base']*1.5,2),round(shape['top']*1.5,2),
                [[round(-x,2),round(z,2)] for x,z in shape['ring']]]
    # Store every footprint/sub-height, not the source POIs or 3D meshes.
    areas.append(dict(id=r['id'],floor=f,shapes=[prism(s) for s in r['shapes']],
                      holes=[prism(s) for s in r.get('holes',[])]))
for id,label,f,x,y,z,kind,*extra in transit['anchors']:
    record(id,label,f,x,y,z,kind,**({'exit':extra[0],'approx':len(extra)==1} if extra else {}))
# Links keep explicitly authored reference anchors; split target positions
# never silently move an existing transport endpoint.
links=[list(x) for x in transit['links']]
linked={key for l in links for key in l[:2]}
authored={r['id']:r for r in records if r['kind']=='room'}
parts=chambers(nodes,edges,[r for r in rooms if r['group'] in (1,2,3)],contains,STEP)
def door_seam(id,spec):
    p=poi_by_id[id]
    w=p['world']
    return (p['floor'],-w['x'],w['y']*1.5,w['z'],*spec)
for id,chunks in parts.items():
    anchor=authored[id]['node']
    chunks.sort(key=lambda c:(anchor not in c,-len(c),min(c)))
ordered={id:[(c,authored[id]['node'] if authored[id]['node'] in c else None) for c in chunks] for id,chunks in parts.items()}
parts=split_at_doors(ordered,nodes,edges,[door_seam(id,spec) for id,spec in transit['roomDoorSeams'].items()],STEP)
room_cells={}
replacements=[]
groups=[]
assignment=collections.defaultdict(list)
for old in authored.values():
    id=old['id']; chunks=parts[id]
    # Preserve the main room identifier for the chamber containing its old anchor.
    if id in linked:replacements.append(dict(old,id='transfer:'+id,kind='transit'))
    if not chunks:
        replacements.append(old)
        continue
    for n,group in enumerate(chunks):
        pid=id if n==0 else id+'#'+str(n+1)
        groups.append((old,n,pid,group))
        room_cells[pid]=sorted(group)
grid_groups=collections.defaultdict(list)
for old,n,pid,group in groups:
    for i in group:
        f,x,y,z=nodes[i]
        grid_groups[f,round(x/STEP),round(z/STEP)].append((i,pid))
for p in points:
    if p['kind']!='container':continue
    f=(layer_for(p) or {}).get('group',p.get('floor'))
    pt=p['world']; x,y,z=-pt['x'],pt['y']*1.5,pt['z']
    best=None
    for a,b in product(range(-2,3),repeat=2):
        for i,pid in grid_groups.get((f,round(x/STEP)+a,round(z/STEP)+b),()):
            _,u,v,w=nodes[i]
            score=(u-x)**2+(w-z)**2+2.5*(max(0,abs(v-y)-2.5)**2)
            if score<=3.3**2 and (best is None or (score,i)<best[:2]):best=(score,i,pid)
    if best:assignment[best[2]].append((*best[:2],p))
for old,n,pid,group in groups:
    loot=sorted((d,i) for d,i,p in assignment[pid] if p['kind']=='container')
    preferred=loot[0][1] if loot else (old['node'] if old['node'] in group else None)
    if preferred is None:
        center=[sum(nodes[i][k] for i in group)/len(group) for k in (1,2,3)]
        preferred=min(group,key=lambda i:math.dist(nodes[i][1:],center))
    replacements.append(dict(old,id=pid,node=preferred,loot=bool(loot),
                             label=old['label']+(f' · {n+1}' if n else ''),offset=0 if preferred!=old['node'] else old['offset']))
records=[r for r in records if r['kind']!='room']+replacements
# One visible pin per authored card room. Its marker sits at the actual
# reader, while selection and navigation target the room behind it.
for id,reader in key_rooms.items():
    room=next(p for p in replacements if p['id']==id and p['kind']=='room')
    inside=transit['keyRoomInteriors'].get(id)
    if inside:
        chamber_parent=id.split('#')[0]
        eligible=[p for p in replacements if p['kind']=='room' and p['id'].split('#')[0]==chamber_parent]
        room=min(eligible,key=lambda p:min(math.dist(nodes[i][1:],inside) for i in room_cells[p['id']]))
    w=poi_by_id[reader]['world']
    floor_node,_=attach(room['floor'],w['x'],w['y'],w['z'])
    room.update(key=True,marker=[-w['x'],nodes[floor_node][2],w['z']])
# The authored front gate still exists for routing but has no second card pin.
next(p for p in records if p['id']=='manor-garden-front')['kind']='transit'

for l in links:
    l[0]='transfer:'+l[0] if l[0] in authored else l[0]
    l[1]='transfer:'+l[1] if l[1] in authored else l[1]
indexed={r['id']:r for r in records}
for a,b,*_ in links:
    if a not in indexed or b not in indexed:raise ValueError((a,b))
for rec in records:
    if rec['kind']!='room' or rec['offset']>4:print(rec, 'component',root(rec['node']),sizes[root(rec['node'])])
print('mesh nodes',len(nodes),'walk links',len(edges)+len(walk_only_bridges),'components',sizes.most_common(24))
def protected(n,rule):
    f,x,y,z=n
    xmin,xmax,zmin,zmax=rule['bounds']; low,high=rule['height']
    return rule['floor']==f and low<=y<=high and xmin<=x<=xmax and zmin<=z<=zmax
card_walk=[(i,j) for i,j in edges if any(protected(nodes[i],r)!=protected(nodes[j],r) for r in transit.get('walkAccess',[]))]
rail_paths={}
for a,b,name in transit.get('railMeshes',[]):
    pos=read(name+'.json')['positions']
    # FBX tube: nine vertices per ring, then two end-cap centers. Use the
    # top of each ring, so the highlighted ink lies on the real curved rail.
    if (len(pos)-2)%9:raise ValueError(name)
    floor=indexed[a]['floor']
    curve=[]
    for k in range(0,len(pos)-2,9):
        ring=pos[k:k+8]
        x,y,z=[sum(v[i] for v in ring)/8 for i in range(3)]
        curve.append([floor,round(x,3),round(max(p[1] for p in ring),3),round(z,3)])
    if math.dist(nodes[indexed[a]['node']][1:],curve[0][1:])>math.dist(nodes[indexed[b]['node']][1:],curve[0][1:]):curve.reverse()
    rail_paths[a+'|'+b]=curve
edges.extend(walk_only_bridges)
print('room chamber count',len(room_cells), 'parent coverage',len(authored),'wall faces',len(walls.faces))
result=dict(cardWalk=card_walk,version="3.4.0",cell=STEP,nodes=nodes,walk=edges,points=records,areas=areas,
            links=links,railPaths=rail_paths,roomCells=room_cells,terrain=terrain)
payload=(json.dumps(result,ensure_ascii=False,separators=(',',':'))+'\n').encode()
output.write_bytes(gzip.compress(payload,compresslevel=9,mtime=0) if output.suffix in ('.gz','.mapdata') else payload)
