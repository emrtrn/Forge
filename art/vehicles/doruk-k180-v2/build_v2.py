"""Blender 5.2: blender -b --factory-startup --python-exit-code 1 -P build_v2.py.
Host python must provide numpy, numba, opencv and Pillow. All output paths are fixed.
"""
from pathlib import Path
import json
import math
import shutil
import subprocess
import sys
import tempfile
import bpy
import bmesh
from mathutils import Vector

HERE=Path(__file__).resolve().parent
PUBLIC=HERE.parents[2]/"public"/"assets"/"vehicles"/"doruk-k180-v2"
assert HERE.name=="doruk-k180-v2" and PUBLIC.name==HERE.name
sys.dont_write_bytecode=True
sys.path.insert(0,str(HERE))
import geometry
import atlas_uv

def bevel(obj,width):
    bpy.context.view_layer.objects.active=obj
    mod=obj.modifiers.new("Manufactured edge radii","BEVEL")
    mod.width=width
    mod.segments=3
    mod.limit_method="ANGLE"
    mod.angle_limit=math.radians(48)
    mod.harden_normals=True
    bpy.ops.object.modifier_apply(modifier=mod.name)
    mod=obj.modifiers.new("Face weighted corner normals","WEIGHTED_NORMAL")
    mod.keep_sharp=True
    bpy.ops.object.modifier_apply(modifier=mod.name)

def maker_badges():
    # Raised warm nickel letters on the existing enamel cowl plates.
    for side,suffix in ((1,"L"),(-1,"R")):
        curve=bpy.data.curves.new("Cast badge "+suffix,"FONT")
        curve.body="K • 180"
        curve.align_x="CENTER"
        curve.align_y="CENTER"
        curve.size=.035
        curve.extrude=.0006
        curve.resolution_u=3
        obj=bpy.data.objects.new("Cowl_Lettering_"+suffix,curve)
        bpy.context.scene.collection.objects.link(obj)
        obj.parent=bpy.data.objects["Cabin_Shell"]
        obj.location=(side*1.080,-1.395,1.729)
        obj.rotation_euler=(math.pi/2,0,math.pi/2*side)
        curve.materials.append(bpy.data.materials["M_Fittings"])
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active=obj
        bpy.ops.object.convert(target="MESH")

def lettering(name,body,size,parent,material):
    curve=bpy.data.curves.new(name,"FONT")
    curve.body=body
    curve.size=size
    curve.align_x="CENTER"
    curve.align_y="CENTER"
    curve.extrude=.00045
    curve.resolution_u=3
    obj=bpy.data.objects.new(name,curve)
    bpy.context.scene.collection.objects.link(obj)
    obj.parent=parent
    curve.materials.append(material)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active=obj
    bpy.ops.object.convert(target="MESH")
    return obj

def identification():
    mould=bpy.data.materials.new("Moulded sidewall letters")
    p=mould.node_tree.nodes.get("Principled BSDF")
    p.inputs["Base Color"].default_value=(.035,.031,.025,1)
    p.inputs["Roughness"].default_value=.80
    for axle in ("F","R"):
        shoulder=.160 if axle=="F" else .290
        for side,suffix in ((1,"L"),(-1,"R")):
            parent=bpy.data.objects["Wheel_"+axle+suffix]
            for body,angle,size in (("D O R U K",-.42,.038),("K - 180",1.25,.026)):
                obj=lettering(parent.name+"_"+body.replace(" ",""),body,size,parent,mould)
                for v in obj.data.vertices:
                    along,up,out=v.co
                    a=angle+along/.424
                    radius=.424+up
                    v.co=(side*(shoulder+.0008+out),side*radius*math.sin(a),radius*math.cos(a))
    plate=bpy.data.objects["Front_Bumper"]
    letters=lettering("Front_Bumper_Fleet_ID","RB   K 180",.083,plate,bpy.data.materials["M_Fittings"])
    letters.rotation_euler.x=math.pi/2
    letters.location=Vector((0,-3.16925,.850))-plate.location

def tyre_color(obj):
    mesh=obj.data
    attr=mesh.color_attributes.new(name="Rubber dust",type="BYTE_COLOR",domain="POINT")
    wheel=obj.name.startswith("Wheel")
    for v in mesh.vertices:
        x,y,z=v.co
        radius=math.sqrt(y*y+z*z)
        tread=max(0,min(1,(radius-.523)/.035)) if wheel else .4
        fleck=.5+.5*math.sin(65*x+10*math.sin(y*38)+z*80)
        tone=.122+.115*tread+.035*fleck
        attr.data[v.index].color_srgb=(tone*1.09,tone*1.035,tone*.93,1.)

def materials():
    for name,metal,rough in (("M_Reflector",.93,.18),("M_Fittings",.78,.37),("M_Rubber",.01,.68)):
        p=bpy.data.materials[name].node_tree.nodes.get("Principled BSDF")
        p.inputs["Metallic"].default_value=metal
        p.inputs["Roughness"].default_value=rough
    for name,tint,transmission,rough in (("M_Glass",(.56,.73,.77),.88,.055),
                   ("M_Lamp",(.99,.955,.84),.93,.12),("M_Amber",(.96,.32,.042),.24,.23),
                   ("M_Red",(.54,.026,.016),.16,.23)):
        mat=bpy.data.materials[name]
        p=mat.node_tree.nodes.get("Principled BSDF")
        p.inputs["Base Color"].default_value=(*tint,1)
        p.inputs["Roughness"].default_value=rough
        p.inputs["Transmission Weight"].default_value=transmission
        p.inputs["IOR"].default_value=1.46
        if name=="M_Glass":
            p.inputs["Alpha"].default_value=.58
        mat.use_backface_culling=False
    tyre=bpy.data.materials["M_Tyre"]
    color=tyre.node_tree.nodes.new("ShaderNodeVertexColor")
    color.layer_name="Rubber dust"
    tyre.node_tree.links.new(color.outputs["Color"],tyre.node_tree.nodes.get("Principled BSDF").inputs["Base Color"])
    for obj in bpy.context.scene.objects:
        if obj.type=="MESH" and obj.data.materials[0]==tyre:
            tyre_color(obj)
    for title in atlas_uv.SIZES:
        mat=bpy.data.materials.new("K180 V2 • "+title)
        tree=mat.node_tree
        p=tree.nodes.get("Principled BSDF")
        def tex(label,data,location):
            node=tree.nodes.new("ShaderNodeTexImage")
            node.location=location
            fn=f"{title}_{label}.png"
            img=bpy.data.images.load(str(HERE/"textures"/fn))
            img.filepath="//textures/"+fn
            img.colorspace_settings.name="Non-Color" if data else "sRGB"
            node.image=img
            return node.outputs["Color"]
        tree.links.new(tex("BaseColor",False,(-600,320)),p.inputs["Base Color"])
        split=tree.nodes.new("ShaderNodeSeparateColor")
        split.location=(-240,15)
        tree.links.new(tex("MetalRough",True,(-600,10)),split.inputs[0])
        tree.links.new(split.outputs[1],p.inputs["Roughness"])
        tree.links.new(split.outputs[2],p.inputs["Metallic"])
        norm=tree.nodes.new("ShaderNodeNormalMap")
        norm.location=(-240,-240)
        tree.links.new(tex("Normal",True,(-600,-290)),norm.inputs["Color"])
        tree.links.new(norm.outputs[0],p.inputs["Normal"])
        for obj in bpy.context.scene.objects:
            if obj.type!="MESH":
                continue
            name=obj.data.materials[0].name
            if name in atlas_uv.SURFACES and (name=="M_Wood")==(title=="Cargo"):
                obj.data.materials[0]=mat

def export_game_asset():
    bpy.ops.export_scene.gltf(filepath=str(PUBLIC/"doruk-k180_v2.glb"),export_format="GLB",
              export_yup=True,export_tangents=True,export_animations=False,export_extras=True,
              export_cameras=False,export_lights=False,export_image_format="AUTO")
    subprocess.run([shutil.which("python"),"-B",str(HERE/"pack_glb.py")],check=True)

def main():
    if bpy.app.version[:2]!=(5,2):
        raise RuntimeError("Use Blender 5.2")
    if "--export-only" in sys.argv:
        bpy.ops.wm.open_mainfile(filepath=str(HERE/"Doruk-K180_V2_Master.blend"))
        export_game_asset()
        return
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version=0
    geometry.build()
    maker_badges()
    identification()
    for obj in list(bpy.context.scene.objects):
        if obj.name in ("Front_Bumper","Rear_Bumper","Fuel_Tank","Bed_Base","Bed_Deck_Planks") or obj.name.startswith(("Cab_Step","Tailgate_Iron","Cargo_Stake","Tail_Lamp")):
            bevel(obj,.003 if "Bumper" not in obj.name else .009)
    bpy.context.view_layer.update()
    # Define the final triangle diagonals before UV projection and MikkTSpace export.
    for obj in bpy.context.scene.objects:
        if obj.type=="MESH" and obj.data.materials[0].name in atlas_uv.SURFACES:
            bm=bmesh.new()
            bm.from_mesh(obj.data)
            bmesh.ops.triangulate(bm,faces=list(bm.faces),quad_method="BEAUTY",ngon_method="BEAUTY")
            bmesh.ops.dissolve_degenerate(bm,dist=1e-7,edges=list(bm.edges))
            bm.to_mesh(obj.data)
            bm.free()
    for directory in (PUBLIC,HERE/"textures"):
        directory.mkdir(exist_ok=True)
    # Rebuild from the copied parametric design. No original script is imported or run.
    with tempfile.TemporaryDirectory(prefix="bake-",dir=HERE) as temp:
        work=Path(temp)
        metrics=atlas_uv.prepare(bpy.context.scene.objects,work)
        print("ATLAS",metrics,flush=True)
        subprocess.run([shutil.which("python"),"-B",str(HERE/"bake_atlases.py"),str(work)],check=True)
    (HERE/"uv-layout.json").write_text(json.dumps(metrics,indent=2),encoding="utf8")
    materials()
    scene=bpy.context.scene
    scene.name="Doruk K-180 V2"
    scene.unit_settings.system="METRIC"
    scene["displayName"]="Doruk K-180 V2"
    bpy.data.objects["DorukK180"]["displayName"]="Doruk K-180 V2"
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active=None
    for scr in bpy.data.screens:
        for area in scr.areas:
            if area.type=="VIEW_3D":
                space=area.spaces.active
                space.region_3d.view_rotation=Vector((8,-11,4)).to_track_quat("Z","Y")
                space.region_3d.view_distance=9.3
                space.region_3d.view_location=(0,0,1.24)
                space.overlay.show_overlays=False
                space.shading.color_type="TEXTURE"
    master=HERE/"Doruk-K180_V2_Master.blend"
    bpy.ops.wm.save_as_mainfile(filepath=str(master),relative_remap=False,compress=True)
    export_game_asset()
    print("V2 EXPORTED",flush=True)

if __name__=="__main__":
    main()
