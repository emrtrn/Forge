"""Render either standalone GLB in the same studio. Pass -- V1 or -- V2, then optional shot names."""
import math
import sys
from pathlib import Path
import bpy
from mathutils import Vector

HERE=Path(__file__).resolve().parent
PUBLIC=HERE.parents[2]/"public"/"assets"/"vehicles"
MODELS={"V1":PUBLIC/"doruk-k180"/"doruk-k180_base.glb","V2":PUBLIC/"doruk-k180-v2"/"doruk-k180_v2.glb"}
# Blender axes. Exact elevations for orthographic front, side and rear.
SHOTS={
    "three-quarter":((6.8,-9.0,2.15),(0,.16,1.28),7.48),
    "side":((1,0,0),(0,.365,1.27),8.12),
    "front":((0,-1,0),(0,-.5,1.27),4.56),
    "rear":((0,1,0),(0,.5,1.27),4.56),
    "hood-fender":((5.4,-6.4,2.75),(.43,-2.02,1.57),3.12),
    "cab-glass":((3.6,-8,1.35),(.15,-1.04,2.15),2.95),
    "wheel":((8,-3.5,1.28),(1.02,-2.10,.64),1.83),
    "cargo":((6,2.15,1.05),(1.16,2.07,1.66),2.64),
}

def point(obj,target):
    obj.rotation_euler=(Vector(target)-obj.location).to_track_quat("-Z","Y").to_euler()

def light(name,pos,target,power,size,height,color):
    data=bpy.data.lights.new(name,"AREA")
    obj=bpy.data.objects.new(name,data)
    bpy.context.scene.collection.objects.link(obj)
    obj.location=pos
    point(obj,target)
    data.energy=power
    data.shape="RECTANGLE"
    data.size=size
    data.size_y=height
    data.color=color

def setup(version):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(MODELS[version]))
    scene=bpy.context.scene
    scene.render.engine="CYCLES"
    prefs=bpy.context.preferences.addons["cycles"].preferences
    try:
        prefs.compute_device_type="OPTIX"
        prefs.refresh_devices()
        enabled=False
        for d in prefs.devices:
            d.use=d.type=="OPTIX"
            enabled|=d.use
        if enabled:
            scene.cycles.device="GPU"
    except (TypeError,RuntimeError):
        pass
    scene.cycles.samples=28
    scene.cycles.use_denoising=True
    scene.cycles.seed=317
    scene.render.resolution_x=1280
    scene.render.resolution_y=832
    scene.render.resolution_percentage=100
    scene.render.image_settings.file_format="PNG"
    scene.view_settings.view_transform="AgX"
    scene.world=bpy.data.worlds.new("Studio daylight")
    world=scene.world
    world.use_nodes=True
    tree=world.node_tree
    env=tree.nodes.new("ShaderNodeTexEnvironment")
    env.image=bpy.data.images.load(str(Path(bpy.utils.system_resource("DATAFILES"))/"studiolights/world/courtyard.exr"))
    background=tree.nodes.get("Background")
    tree.links.new(env.outputs["Color"],background.inputs[0])
    background.inputs[1].default_value=.38
    light("Large warm window",(4.5,-4.8,7.5),(0,-.4,1),1150,6,3.2,(1,.91,.80))
    light("Cool strip",(-4.6,-1,5.2),(0,-.4,1.6),1000,5,1.6,(.76,.87,1))
    light("Rear edge",(1.7,5.9,6.2),(0,1,1.3),1300,5.2,2,(1,.93,.84))
    light("Front fill",(-.8,-6.5,3.1),(0,-1,1.2),175,3,2.8,(1,1,1))
    # Seamless cove, rotated with the camera. Direct and environment lighting stay fixed.
    profile=[(-30,-4),(-12,-1.12),(-7,-.17),(-4.5,-.003),(9,-.003)]
    profile += [(9+4*math.sin(a*math.pi/32),4-.003-4*math.cos(a*math.pi/32)) for a in range(1,17)]
    profile += [(13,25.)]
    mesh=bpy.data.meshes.new("Cyclorama")
    mesh.from_pydata([(x,y,z) for y,z in profile for x in (-35,35)],[],
                    [(2*i,2*i+1,2*i+3,2*i+2) for i in range(len(profile)-1)])
    back=bpy.data.objects.new("Cyclorama",mesh)
    scene.collection.objects.link(back)
    mat=bpy.data.materials.new("Matte warm grey")
    shader=mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value=(.185,.20,.205,1)
    shader.inputs["Roughness"].default_value=.88
    back.data.materials.append(mat)
    mesh.shade_smooth()
    camera=bpy.data.objects.new("Camera",bpy.data.cameras.new("Camera"))
    scene.collection.objects.link(camera)
    scene.camera=camera
    camera.data.type="ORTHO"
    return scene,camera,back

def main():
    args=sys.argv[sys.argv.index("--")+1:]
    version=args[0]
    scene,camera,back=setup(version)
    for name in (args[1:] or SHOTS):
        direction,target,scale=SHOTS[name]
        camera.location=Vector(target)+20*Vector(direction).normalized()
        point(camera,target)
        camera.data.ortho_scale=scale
        camera.data.type="ORTHO"
        if name=="three-quarter":
            camera.data.type="PERSP"
            camera.data.lens=58
            camera.location=Vector(target)+Vector(direction).normalized()*12.0
        back.rotation_euler.z=math.atan2(direction[0],-direction[1])
        scene.render.filepath=str(HERE/"renders"/f"{version}_{name}.png")
        bpy.ops.render.render(write_still=True)
        print("STUDIO FRAME",version,name,flush=True)

if __name__=="__main__":
    main()
