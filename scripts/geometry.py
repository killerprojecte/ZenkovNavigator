"""Shared model imports, fixed-wall crossings and graph-based room selection."""
import collections
import heapq
import math

def front(a,b):
    return a[0]*b[0]+a[1]*b[1]+a[2]*b[2]

def sub(a,b):
    return tuple(x-y for x,y in zip(a,b))

def cross(a,b):
    return (a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0])

def triangle_hit(a,b,v,s,t):
    d=sub(b,a)
    p=cross(d,t)
    den=front(s,p)
    if abs(den)<1e-8:return False
    delta=sub(a,v)
    u=front(delta,p)/den
    if not -1e-7<=u<=1.0000001:return False
    q=cross(delta,s)
    w=front(d,q)/den
    dist=front(t,q)/den
    return w>=-1e-7 and u+w<=1.0000001 and -1e-7<=dist<=1.0000001

class Walls:
    def __init__(self,terrain,step):
        self.step=step
        self.buckets=collections.defaultdict(set)
        self.faces=[]
        for f,parts in terrain.items():
            for mesh in parts:
                if mesh['kind']!='building':continue
                verts=mesh['positions']
                for a,b,c in mesh['triangles']:
                    v,w,u=verts[a],verts[b],verts[c]
                    s,t=sub(w,v),sub(u,v)
                    n=cross(s,t)
                    # Floor slabs, ceiling and decorative roof caps are not walls.
                    if math.hypot(n[0],n[2])<=abs(n[1])*1.8:continue
                    idx=len(self.faces);self.faces.append((v,s,t))
                    for i in range(math.floor(min(x[0] for x in (v,w,u))/step),math.floor(max(x[0] for x in (v,w,u))/step)+1):
                        for j in range(math.floor(min(x[2] for x in (v,w,u))/step),math.floor(max(x[2] for x in (v,w,u))/step)+1):
                            self.buckets[f,i,j].add(idx)
    def hit(self,a,b):
        f,x,y,z=a
        _,u,v,w=b
        step=self.step
        matches=set()
        for i in range(math.floor(min(x,u)/step),math.floor(max(x,u)/step)+1):
            for j in range(math.floor(min(z,w)/step),math.floor(max(z,w)/step)+1):
                matches.update(self.buckets.get((f,i,j),()))
        return any(triangle_hit((x,y+h,z),(u,v+h,w),*self.faces[k]) for k in matches for h in (.45,1.25))

def components(cells,adj):
    pending=set(cells)
    while pending:
        start=min(pending);pending.remove(start);part=[start]
        for a in part:
            for b in adj[a]:
                if b in pending:pending.remove(b);part.append(b)
        yield part

def chambers(nodes,edges,rooms,contains,step):
    """Assign physical floor cells to at most one named source region, then
    isolate walls, disconnected surfaces and stable doorway-width bottlenecks.
    Small scraps are omitted rather than being offered as fictitious rooms.
    """
    adj=[[] for _ in nodes]
    for a,b in edges:
        adj[a].append(b);adj[b].append(a)
    byfloor={f:[] for f in (1,2,3)}
    for r in rooms:
        for s in r['shapes']:
            poly=s['ring']
            area=abs(sum(a[0]*b[1]-b[0]*a[1] for a,b in zip(poly,poly[1:]+poly[:1])))/2
            bounds=(min(x for x,z in poly),max(x for x,z in poly),min(z for x,z in poly),max(z for x,z in poly))
            byfloor[r['group']].append((r,s,area,bounds))
    owned=collections.defaultdict(list)
    for i,(f,x,y,z) in enumerate(nodes):
        x,y=-x,y/1.5
        matches=[]
        for r,s,area,(lx,hx,lz,hz) in byfloor[f]:
            if lx<=x<=hx and lz<=z<=hz and contains(s,x,y,z) and not any(contains(h,x,y,z) for h in r.get('holes',[])):
                matches.append((max(0,abs(y-s['base'])-2.5),area,r['id']))
        if matches:owned[min(matches)[2]].append(i)
    result={}
    for r in rooms:
        chunks=[]
        for c in components(owned[r['id']],adj):
            if len(c)<5:continue
            bounds=set(c)
            # Removing cells with less than six local neighbours exposes broad
            # chambers on opposite sides of an internal single-door neck.
            core=[a for a in c if sum(b in bounds for b in adj[a])>=7]
            seeds=[s for s in components(core,adj) if len(s)>=10]
            if len(seeds)<2:
                chunks.append(c)
                continue
            pq=[(0,k,a) for k,s in enumerate(seeds) for a in s]
            heapq.heapify(pq);seen={};parts=[[] for _ in seeds]
            while pq:
                d,k,a=heapq.heappop(pq)
                if a in seen:continue
                seen[a]=k;parts[k].append(a)
                for b in adj[a]:
                    if b in bounds and b not in seen:heapq.heappush(pq,(d+1,k,b))
            chunks.extend(parts)
        result[r['id']]=sorted(chunks,key=lambda a:(-len(a),min(a)))
    return result
