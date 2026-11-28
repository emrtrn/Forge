"""Check the standalone GLB binary, its material textures, charts and attachment transforms."""
import hashlib
import io
import json
import math
import struct
from collections import defaultdict
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.spatial.transform import Rotation

HERE=Path(__file__).resolve().parent
PUBLIC=HERE.parents[2]/"public"/"assets"/"vehicles"
MODELS=(PUBLIC/"doruk-k180"/"doruk-k180_base.glb",PUBLIC/"doruk-k180-v2"/"doruk-k180_v2.glb")
TYPES={5126:"<f4",5125:"<u4",5123:"<u2",5122:"<i2",5121:"u1",5120:"i1"}

class Glb:
    def __init__(self,path):
        self.path=path
        data=path.read_bytes()
        magic,version,length=struct.unpack_from("<4sII",data)
        assert (magic,version,length)==(b"glTF",2,len(data))
        json_size=struct.unpack_from("<I",data,12)[0]
        self.g=json.loads(data[20:20+json_size])
        self.blob=memoryview(data)[28+json_size:]
        self.nodes={n["name"]:n for n in self.g["nodes"]}
        self.parents={}
        self.transforms={}
        def walk(i,parent,world):
            node=self.g["nodes"][i]
            key=node["name"]
            if "matrix" in node:
                local=np.array(node["matrix"]).reshape(4,4).T
            else:
                local=np.eye(4)
                local[:3,:3]=Rotation.from_quat(node.get("rotation",[0,0,0,1])).as_matrix()@np.diag(node.get("scale",[1,1,1]))
                local[:3,3]=node.get("translation",[0,0,0])
            self.parents[key]=parent
            self.transforms[key]=world@local
            for child in node.get("children",[]):
                walk(child,key,self.transforms[key])
        for root in self.g["scenes"][self.g["scene"]]["nodes"]:
            walk(root,None,np.eye(4))

    def view(self,index):
        view=self.g["bufferViews"][index]
        offset=view.get("byteOffset",0)
        return self.blob[offset:offset+view["byteLength"]]

    def accessor(self,index):
        accessor=self.g["accessors"][index]
        view=self.g["bufferViews"][accessor["bufferView"]]
        dtype=np.dtype(TYPES[accessor["componentType"]])
        fields={"SCALAR":1,"VEC2":2,"VEC3":3,"VEC4":4}[accessor["type"]]
        return np.ndarray((accessor["count"],fields),dtype=dtype,buffer=self.view(accessor["bufferView"]),
                          offset=accessor.get("byteOffset",0),strides=(view.get("byteStride",fields*dtype.itemsize),dtype.itemsize))

def summary(model):
    triangles=zero_uv=total_uv=no_tangent=0
    norm_error=tangent_error=0.
    bounds={}
    ratios=[]
    weights=[]
    textures={}
    for image in model.g["images"]:
        assert "bufferView" in image and "uri" not in image
        contents=model.view(image["bufferView"])
        with Image.open(io.BytesIO(contents)) as im:
            im.load()
            textures[image["name"]]={"size":list(im.size),"encoding":im.format,"sha256":hashlib.sha256(contents).hexdigest()}
            if model.path==MODELS[1]:
                with Image.open(HERE/"textures"/(image["name"]+".png")) as src:
                    channels=slice(1,3) if "MetalRough" in image["name"] else slice(None)
                    same=np.array_equal(np.asarray(im.convert("RGB"))[:,:,channels],np.asarray(src.convert("RGB"))[:,:,channels])
                    assert same, image["name"]
                    textures[image["name"]]["source_channels_identical"]=same
            if "Normal" in image["name"]:
                normal=np.asarray(im.convert("RGB"),dtype=np.float32)/127.5-1
                lengths=np.linalg.norm(normal,axis=2)
                textures[image["name"]]["normal_length_p01_p99"]=np.percentile(lengths,[1,99]).round(4).tolist()
                textures[image["name"]]["negative_z_fraction"]=float((normal[:,:,2]<0).mean())
    for name,node in model.nodes.items():
        if "mesh" not in node:
            continue
        points=[]
        for primitive in model.g["meshes"][node["mesh"]]["primitives"]:
            assert primitive.get("mode",4)==4
            attr=primitive["attributes"]
            p=model.accessor(attr["POSITION"]).astype(float)
            idx=model.accessor(primitive["indices"]).reshape(-1,3)
            triangles+=len(idx)
            normal=model.accessor(attr["NORMAL"])
            norm_error=max(norm_error,float(np.max(np.abs(np.linalg.norm(normal,axis=1)-1))))
            if "TANGENT" in attr:
                tan=model.accessor(attr["TANGENT"])
                assert np.isfinite(tan).all()
                assert np.max(np.abs(np.linalg.norm(tan[:,:3],axis=1)-1))<1e-4
                tangent_error=max(tangent_error,float(np.max(np.abs((normal*tan[:,:3]).sum(axis=1)))))
            wt=model.transforms[name]
            points.append(p@wt[:3,:3].T+wt[:3,3])
            material=model.g["materials"][primitive["material"]]
            if "normalTexture" not in material:
                continue
            if "TANGENT" not in attr:
                no_tangent+=1
            uv=model.accessor(attr["TEXCOORD_0"]).astype(float)
            assert np.all(np.isfinite(uv)) and np.min(uv)>-1e-5 and np.max(uv)<1.00001
            a,b,c=p[idx].transpose((1,0,2))
            s,t,q=uv[idx].transpose((1,0,2))
            e1,e2=b-a,c-a
            length=np.linalg.norm(e1,axis=1)
            area=np.linalg.norm(np.cross(e1,e2),axis=1)
            good=(length>1e-8)&(area>1e-10)
            du,dv=(t-s)[good],(q-s)[good]
            area=area[good]
            l=length[good]
            base=(e1[good]*e2[good]).sum(axis=1)/l
            h=area/l
            j0=du/l[:,None]
            j1=(dv-j0*base[:,None])/h[:,None]
            singular=np.linalg.svd(np.stack((j0,j1),axis=2),compute_uv=False)
            valid=singular[:,1]>1e-8
            zero_uv+=int((~valid).sum())
            total_uv+=len(singular)
            ratios.extend(singular[valid,0]/singular[valid,1])
            weights.extend(area[valid])
        p=np.vstack(points)
        bounds[name]=[p.min(axis=0),p.max(axis=0)]
    bounds_all=np.array(list(bounds.values()))
    no_mirrors=np.array([v for k,v in bounds.items() if not k.startswith("Mirror_")])
    order=np.argsort(ratios)
    w=np.cumsum(np.asarray(weights)[order])
    pct=[round(float(np.asarray(ratios)[order[np.searchsorted(w,f*w[-1])]]),3) for f in (.50,.95,.99)]
    return dict(file_bytes=model.path.stat().st_size,triangles=triangles,nodes=len(model.nodes),
                bounds_m=[bounds_all[:,0].min(axis=0).round(5).tolist(),bounds_all[:,1].max(axis=0).round(5).tolist()],
                width_excluding_mirrors_m=round(float(no_mirrors[:,1,0].max()-no_mirrors[:,0,0].min()),5),
                wheels={n:{"pivot_m":model.transforms[n][:3,3].round(5).tolist(),"width_m":round(float(np.diff(bounds[n],axis=0)[0,0]),5),
                           "radius_m":round(float(np.diff(bounds[n],axis=0)[0,1]/2),5)} for n in ("Wheel_FL","Wheel_FR","Wheel_RL","Wheel_RR")},
                zero_uv_on_positive_area_triangles=zero_uv,normal_mapped_triangles=total_uv,
                normal_mapped_primitives_without_tangents=no_tangent,normal_max_length_error=norm_error,
                normal_tangent_max_abs_dot=tangent_error,area_weighted_uv_stretch_p50_p95_p99=pct,
                images=textures,sockets={n:model.transforms[n][:3,3].round(5).tolist() for n in model.nodes if n.startswith("Socket_")})

def seam_samples(model):
    """Compare opposite lips of UV cuts on smooth, welded-in-space painted/wood surfaces."""
    samples={}
    for name in ("Hood","Fender_FL","Cabin_Shell","Wood_Side_Panel_L","Tailgate"):
        atlas="Cargo" if name.startswith("Wood") or name=="Tailgate" else "Exterior"
        with Image.open(HERE/"textures"/(atlas+"_BaseColor.png")) as image:
            values=[]
            edges={}
            primitive=model.g["meshes"][model.nodes[name]["mesh"]]["primitives"][0]
            attr=primitive["attributes"]
            pos=model.accessor(attr["POSITION"]).astype(float)
            uv=model.accessor(attr["TEXCOORD_0"]).astype(float)
            ids=model.accessor(primitive["indices"]).reshape(-1,3)
            for tri in ids:
                p=pos[tri]
                n=np.cross(p[1]-p[0],p[2]-p[0])
                n/=max(1e-12,np.linalg.norm(n))
                st=uv[tri]
                for a,b in ((0,1),(1,2),(2,0)):
                    if np.linalg.norm(p[a]-p[b])<.025:
                        continue
                    edge=tuple(sorted((tuple(p[a].round(6)),tuple(p[b].round(6)))))
                    middle=(st[a]+st[b])*.5
                    shift=st.mean(axis=0)-middle
                    inset=middle+shift/max(np.linalg.norm(shift),1e-9)*.65/image.width
                    if edge in edges:
                        m0,uv0,n0=edges[edge]
                        if np.linalg.norm(middle-m0)>.003 and np.dot(n,n0)>.96:
                            def rgb(q):
                                return np.array(image.getpixel(tuple((q*image.width).astype(int))),dtype=float)
                            # glTF UV origin is upper left, like the decoded image.
                            values.append(float(abs(rgb(inset)-rgb(uv0)).max()))
                    else:
                        edges[edge]=(middle,inset,n)
            samples[name]={"samples":len(values),"p95_max_channel_difference_8bit":
                           round(float(np.percentile(values,95)),1) if values else None}
    return samples

def main():
    old,new=map(Glb,MODELS)
    v1,v2=summary(old),summary(new)
    missing=sorted(old.nodes.keys()-new.nodes.keys())
    hierarchy=[n for n in old.nodes if n in new.nodes and old.parents[n]!=new.parents[n]]
    transform=[n for n in old.nodes if n in new.nodes and not np.allclose(old.transforms[n],new.transforms[n],atol=1e-6)]
    report=dict(V1=v1,V2=v2,missing_nodes=missing,changed_parents=hierarchy,changed_world_transforms=transform,
                v2_smooth_uv_seam_samples=seam_samples(new))
    (HERE/"validation.json").write_text(json.dumps(report,indent=2,ensure_ascii=False),encoding="utf8")
    print(json.dumps({k:{a:b for a,b in v.items() if a!="images"} if k in ("V1","V2") else v for k,v in report.items()},indent=2))
    assert not(missing or hierarchy or transform)
    assert len(v2["images"])==6 and all(i["encoding"]=="WEBP" for i in v2["images"].values())
    assert v2["normal_mapped_primitives_without_tangents"]==0
    assert v2["zero_uv_on_positive_area_triangles"]==0
    assert v2["normal_max_length_error"]<1e-4 and v2["normal_tangent_max_abs_dot"]<1e-4
    lo,hi=np.array(v2["bounds_m"])
    assert np.allclose(hi-lo,[2.80,2.65,7.07],atol=.006)
    assert abs(v2["width_excluding_mirrors_m"]-2.45)<.006
    assert v2["wheels"]["Wheel_FL"]["pivot_m"]==[1.025,.56,2.1]
    assert all(abs(w["radius_m"]-.56)<.002 for w in v2["wheels"].values())
    for name,img in v2["images"].items():
        if "Normal" in name:
            assert img["negative_z_fraction"]==0 and min(img["normal_length_p01_p99"])>.99
    print("GLB checks passed")

if __name__=="__main__":
    main()
