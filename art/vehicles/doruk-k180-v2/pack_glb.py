"""Finish Blender's V2 GLB with lossless EXT_texture_webp and orthonormal Mikk tangents."""
import io
import json
import struct
from pathlib import Path
import numpy as np
from PIL import Image

HERE=Path(__file__).resolve().parent
TARGET=HERE.parents[2]/"public/assets/vehicles/doruk-k180-v2/doruk-k180_v2.glb"

def finish():
    raw=TARGET.read_bytes()
    count=struct.unpack_from("<I",raw,12)[0]
    g=json.loads(raw[20:20+count])
    old=memoryview(raw)[28+count:]
    chunks=[bytearray(old[v.get("byteOffset",0):v.get("byteOffset",0)+v["byteLength"]]) for v in g["bufferViews"]]
    def vectors(index,width):
        a=g["accessors"][index]
        v=g["bufferViews"][a["bufferView"]]
        assert a["componentType"]==5126
        return np.ndarray((a["count"],width),dtype="<f4",buffer=chunks[a["bufferView"]],
                          offset=a.get("byteOffset",0),strides=(v.get("byteStride",width*4),4))
    for mesh in g["meshes"]:
        for prim in mesh["primitives"]:
            attr=prim["attributes"]
            if "TANGENT" in attr:
                t=vectors(attr["TANGENT"],4)[:,:3]
                n=vectors(attr["NORMAL"],3)
                t-=n*(t*n).sum(axis=1)[:,None]
                invalid=(~np.isfinite(t).all(axis=1))|(np.linalg.norm(t,axis=1)<1e-7)
                if invalid.any():
                    normals=n[invalid]
                    reference=np.eye(3)[np.argmin(abs(normals),axis=1)]
                    t[invalid]=np.cross(normals,reference)
                t/=np.linalg.norm(t,axis=1)[:,None]
    for image in g["images"]:
        idx=image["bufferView"]
        with Image.open(io.BytesIO(chunks[idx])) as im:
            encoded=io.BytesIO()
            im.save(encoded,format="WEBP",lossless=True,method=4)
            chunks[idx]=encoded.getvalue()
        image["mimeType"]="image/webp"
    for tex in g["textures"]:
        tex.setdefault("extensions",{})["EXT_texture_webp"]={"source":tex.pop("source")}
    for key in ("extensionsUsed","extensionsRequired"):
        ext=g.setdefault(key,[])
        if "EXT_texture_webp" not in ext:
            ext.append("EXT_texture_webp")
    blob=bytearray()
    for view,chunk in zip(g["bufferViews"],chunks):
        blob.extend(bytes(-len(blob)%4))
        view["byteOffset"]=len(blob)
        view["byteLength"]=len(chunk)
        blob.extend(chunk)
    g["buffers"][0]["byteLength"]=len(blob)
    blob.extend(bytes(-len(blob)%4))
    header=json.dumps(g,separators=(",",":"),ensure_ascii=False).encode("utf8")
    header+=b" "*(-len(header)%4)
    final=struct.pack("<4sIII4s",b"glTF",2,28+len(header)+len(blob),len(header),b"JSON")
    final+=header+struct.pack("<I4s",len(blob),b"BIN\0")+blob
    staged=TARGET.with_suffix(".packing")
    staged.write_bytes(final)
    staged.replace(TARGET)
    print("Lossless GLB",len(raw),"->",len(final),flush=True)

if __name__=="__main__":
    finish()
