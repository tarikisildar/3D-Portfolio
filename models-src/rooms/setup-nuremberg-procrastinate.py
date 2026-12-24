"""Add a computer close-up and exportable video surface without changing existing objects."""
import bpy, math, json, hashlib
from pathlib import Path
from mathutils import Vector
ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'output/flat-plan/revision-09';OUT.mkdir(parents=True,exist_ok=True)
source=Path(bpy.data.filepath);source_hash=hashlib.sha256(source.read_bytes()).hexdigest()
s=bpy.data.scenes['Nuremberg Apartment'];bpy.context.window.scene=s
assert not bpy.data.objects.get('shot_procrastinate')
before={o.name:[list(row) for row in o.matrix_world] for o in bpy.data.objects}
# Match the user-placed wallpaper exactly; keep it intact beneath this surface.
original=bpy.data.objects['background.002']
screen=original.copy();screen.data=original.data.copy();screen.name='screen_procrastinate';screen.data.name='screen_procrastinate'
bpy.data.collections['Living / 01 Standing desk'].objects.link(screen)
normal=(original.matrix_world.to_3x3().inverted().transposed()@original.data.polygons[0].normal).normalized()
if normal.y>0:normal=-normal
screen['purpose']='Runtime video surface; restores monitor wallpaper outside Procrastinate'
# Attach the new surface to the monitor while retaining its current world transform.
world=original.matrix_world.copy();world.translation+=normal*.001;screen.parent=bpy.data.objects['centre landscape monitor / computerScreen'];screen.matrix_world=world
bpy.context.view_layer.update()
vs=[screen.matrix_world@Vector(v) for v in screen.bound_box];target=sum(vs,Vector())/8
cam=bpy.data.objects.new('shot_procrastinate',bpy.data.cameras.new('shot_procrastinate'))
bpy.data.collections['Nuremberg / Camera shots'].objects.link(cam)
cam.location=(target.x,1.94,1.24);cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler()
cam.data.lens_unit='FOV';cam.data.angle=math.radians(45);cam.data.clip_start=.01
cam['target_xyz']=list(target);cam['shot_description']='Seated directly in front of the centre computer monitor'
bpy.context.view_layer.update()
assert all([list(r) for r in bpy.data.objects[n].matrix_world]==m for n,m in before.items())
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'rooms-with-procrastinate.blend'))
(OUT/'validation.json').write_text(json.dumps({'source_sha256':source_hash,'existing_objects_preserved':len(before),'camera':list(cam.location),'target':list(target)},indent=2))
s.camera=cam;s.render.engine='BLENDER_EEVEE';s.render.resolution_x=1600;s.render.resolution_y=900;s.render.resolution_percentage=100;s.render.image_settings.file_format='PNG';s.render.filepath=str(OUT/'shot_procrastinate.png')
bpy.ops.render.render(write_still=True)
