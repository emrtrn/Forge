"""Run in a fresh Blender process to reopen the saved V2 master and reload every atlas."""
import json
from pathlib import Path
import bpy

here=Path(__file__).resolve().parent
master=here/"Doruk-K180_V2_Master.blend"
bpy.ops.wm.open_mainfile(filepath=str(master))
result={}
for image in bpy.data.images:
    if image.source!="FILE":
        continue
    assert image.filepath.replace("\\","/").startswith("//textures/")
    path=Path(bpy.path.abspath(image.filepath)).resolve()
    assert path.parent==here/"textures" and path.is_file() and not image.packed_file
    image.reload()
    _=image.pixels[0]  # Blender decodes file-backed pixels on first access.
    assert image.has_data and image.size[0] in (4096,2048)
    result[path.name]={"relative_path":image.filepath,"size":list(image.size),"colour_space":image.colorspace_settings.name}
assert len(result)==6
assert bpy.data.objects["DorukK180"]["displayName"]=="Doruk K-180 V2"
(here/"master-validation.json").write_text(json.dumps(result,indent=2),encoding="utf8")
print("Master reopened; six local atlas images decoded.")

