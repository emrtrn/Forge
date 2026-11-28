"""Connected planar charts in metres. Raster inputs are local to a V2 build."""
import math
from collections import defaultdict
import numpy as np

SIZES = {"Exterior": 4096, "Cargo": 2048}
# The integer is also the surface recipe index in bake_atlases.py.
SURFACES = {"M_Body": (0,1), "M_Grille": (1,.80), "M_Steel": (2,.58),
            "M_Rim": (3,.80), "M_Wood": (4,1), "M_Interior": (5,.48), "M_Engine": (6,.48)}
GUTTER = 5


def charts_for(obj):
    mesh = obj.data
    layer = mesh.uv_layers.new(name="AtlasUV")
    xyz = np.array([list(obj.matrix_world @ v.co) for v in mesh.vertices])
    kind, weight = SURFACES[mesh.materials[0].name]
    # Right-handed projections in Blender space. Mirrored parts get their own charts.
    axes = ((1,2),(2,0),(0,1))
    buckets, neighbours, linked = [], defaultdict(list), defaultdict(list)
    for face in mesh.polygons:
        axis = max(range(3),key=lambda a: abs(face.normal[a]))
        sign = 1 if face.normal[axis]>=0 else -1
        buckets.append((axis,sign))
        for edge in face.edge_keys:
            linked[edge].append(face.index)
    sharp = set()
    for edge, ids in linked.items():
        if len(ids) == 2:
            a,b = ids
            if buckets[a] == buckets[b]:
                neighbours[a].append(b)
                neighbours[b].append(a)
            if mesh.polygons[a].normal.dot(mesh.polygons[b].normal) < .86:
                sharp.add(edge)
        else:
            sharp.add(edge)
    seen = set()
    mesh.calc_loop_triangles()
    tris = defaultdict(list)
    for tri in mesh.loop_triangles:
        tris[tri.polygon_index].append((list(tri.vertices),list(tri.loops)))
    result = []
    for face in mesh.polygons:
        start=face.index
        if start in seen:
            continue
        seen.add(start)
        stack, group = [start], []
        while stack:
            f=stack.pop()
            group.append(f)
            for nxt in neighbours[f]:
                if nxt not in seen:
                    stack.append(nxt)
                    seen.add(nxt)
        triangles = [tri for f in group for tri in tris[f]]
        vi = np.array([t[0] for t in triangles])
        li = np.array([t[1] for t in triangles])
        pos=xyz[vi]
        axis,sign=buckets[start]
        u,v=axes[axis]
        flat=pos[:,:,[u,v]].copy()
        flat[:,:,0]*=sign
        # Tilt the chart to its surface if the weighted stretch decreases and all
        # triangles retain a safe projection angle. This helps rolled sheet and rims.
        if len(pos)>1:
            cross=np.cross(pos[:,1]-pos[:,0],pos[:,2]-pos[:,0])
            area=np.linalg.norm(cross,axis=1)
            valid=area>1e-12
            centre=cross.sum(axis=0)
            length=np.linalg.norm(centre)
            if np.any(valid) and length>1e-10:
                centre/=length
                n=cross[valid]/area[valid,None]
                dots=n@centre
                old=np.maximum(.001,sign*n[:,axis])
                if dots.min()>.55 and np.sum(area[valid]/dots)<np.sum(area[valid]/old):
                    basis=np.eye(3)[u]*sign
                    basis-=centre*np.dot(centre,basis)
                    basis/=np.linalg.norm(basis)
                    flat=pos@np.stack((basis,np.cross(centre,basis)),axis=1)
        low=flat.min(axis=(0,1))
        flat-=low
        span=flat.max(axis=(0,1))
        # Turn long strips onto their side, retaining chart handedness.
        if span[1]>span[0]:
            flat=flat[:,:,[1,0]].copy()
            flat[:,:,1]=span[0]-flat[:,:,1]
            span=span[::-1]
        flags=np.array([[tuple(sorted((int(c[(i+1)%3]),int(c[(i+2)%3])))) in sharp for i in range(3)] for c in vi])
        result.append(dict(layer=layer, span=span, weight=weight, xy=flat, pos=pos,
                           loops=li, flags=flags, kind=kind,obj=obj.name))
    return result


def pack(charts,size,scale):
    x=y=row_h=0
    slots=[]
    for c in charts:
        w,h=np.maximum(2,np.ceil(c["span"] * c["weight"] * scale).astype(int))+2*GUTTER+1
        if w>size:
            return None
        if x+w>size:
            x=0
            y+=row_h
            row_h=0
        if y+h>size:
            return None
        slots.append((x+GUTTER+.5,y+GUTTER+.5))
        x+=w
        row_h=max(row_h,h)
    return slots


def prepare(objects, directory):
    import bpy
    import json
    groups={name:[] for name in SIZES}
    for obj in sorted(objects,key=lambda o:o.name):
        if obj.type!="MESH" or obj.data.materials[0].name not in SURFACES:
            continue
        atlas="Cargo" if obj.data.materials[0].name=="M_Wood" else "Exterior"
        groups[atlas].extend(charts_for(obj))
    metrics={}
    for atlas,charts in groups.items():
        size=SIZES[atlas]
        charts.sort(key=lambda c:-c["span"][1]*c["weight"])
        low,high=0,1800
        for _ in range(19):
            mid=(low+high)/2
            if pack(charts,size,mid) is None:
                high=mid
            else:
                low=mid
        slots=pack(charts,size,low)
        rows=defaultdict(list)
        for index,(c,slot) in enumerate(zip(charts,slots)):
            uv=(c["xy"]*c["weight"]*low+slot)/size
            for loop,pt in zip(c["loops"].flat,uv.reshape(-1,2)):
                c["layer"].data[int(loop)].uv=pt
            count=len(uv)
            rows["uv"].append(uv)
            rows["pos"].append(c["pos"])
            rows["edge"].append(c["flags"])
            rows["kind"].append(np.full(count,c["kind"]))
            rows["chart"].append(np.full(count,index))
            # Side boards run along Blender Y, end boards along X.
            orient=1 if c["obj"] in ("Tailgate","Bed_Front_Panel") else 0
            rows["crosswise"].append(np.full(count,orient))
        np.savez(directory/(atlas+".npz"),**{key:np.concatenate(value) for key,value in rows.items()})
        metrics[atlas]=dict(size=size,charts=len(charts),base_texels_per_metre=round(low,1),gutter_pixels=GUTTER)
    return metrics

