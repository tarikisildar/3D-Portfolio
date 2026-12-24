"""Add the balcony conversation nook and detail-driven Nuremberg cameras.
Run on the latest rooms.blend; writes a separate candidate for review.
"""
import bpy, math, json, hashlib, struct
from pathlib import Path
from mathutils import Vector, Matrix
ROOT=Path(__file__).resolve().parents[2]; OUT=ROOT/'output/flat-plan/revision-08';OUT.mkdir(parents=True,exist_ok=True)
SOURCE=Path(bpy.data.filepath);SOURCE_HASH=hashlib.sha256(SOURCE.read_bytes()).hexdigest()
SC=bpy.data.scenes['Nuremberg Apartment'];bpy.context.window.scene=SC;bpy.context.view_layer.update()
if bpy.data.collections.get('Living / 07 Balcony conversation nook'):raise RuntimeError('Already applied; edit existing nook.')
changed={'shot_home','shot_cv','shot_projects','shot_blog'}
def signature(o):
 h=hashlib.sha256();h.update(str((o.type,[list(r) for r in o.matrix_world],o.parent.name if o.parent else None,sorted(c.name for c in o.users_collection),o.hide_render,o.hide_viewport)).encode())
 if o.type=='MESH':
  for v in o.data.vertices:h.update(struct.pack('fff',*v.co))
  for p in o.data.polygons:h.update(str((tuple(p.vertices),p.material_index)).encode())
  h.update(str([m.name if m else None for m in o.data.materials]).encode())
 if o.type=='CAMERA':h.update(str((o.data.type,o.data.lens,o.data.shift_x,o.data.shift_y)).encode())
 return h.hexdigest()
before={o.name:signature(o) for o in bpy.data.objects if o.name not in changed}
C=bpy.data.collections.new('Living / 07 Balcony conversation nook');bpy.data.collections['Nuremberg / Living room - photo layout'].children.link(C)
def material(name,rgb,metal=0,rough=.7):
 m=bpy.data.materials.new('Story08 / '+name);m.diffuse_color=(*rgb,1);m.use_nodes=True
 p=m.node_tree.nodes.get('Principled BSDF');p.inputs['Base Color'].default_value=(*rgb,1);p.inputs['Metallic'].default_value=metal;p.inputs['Roughness'].default_value=rough
 return m
silver=material('satin aluminium',(.57,.60,.60),.65,.35)
black=material('black canvas',(.014,.018,.022),0,.95)
rubber=material('rubber grips',(.009,.010,.012),0,.85)
def root(name,loc,rot=0):
 o=bpy.data.objects.new(name,None);C.objects.link(o);o.location=loc;o.rotation_euler.z=rot;o.empty_display_size=.12
 o['replace_with_model']=True;o['reference']='PXL_20260726_104648755.jpg';return o

def mesh(name,verts,faces,mat,parent):
 d=bpy.data.meshes.new(name);d.from_pydata(verts,[],faces);d.update();o=bpy.data.objects.new(name,d);C.objects.link(o);o.parent=parent;d.materials.append(mat);return o

def pipe(name,points,r,mat,parent):
 # Fillet every interior corner before building a low-poly tube.
 p=[Vector(v) for v in points];path=[p[0]]
 for i in range(1,len(p)-1):
  a,b,c=p[i-1:i+2];radius=min(.035,(b-a).length*.22,(c-b).length*.22)
  start=b+(a-b).normalized()*radius;end=b+(c-b).normalized()*radius
  for j in range(5):
   t=j/4;path.append((1-t)**2*start+2*(1-t)*t*b+t*t*end)
 path.append(p[-1]);verts=[];faces=[];sides=8
 for i,v in enumerate(path):
  tangent=(path[min(i+1,len(path)-1)]-path[max(0,i-1)]).normalized()
  axis=Vector((1,0,0)) if abs(tangent.x)<.9 else Vector((0,1,0));u=tangent.cross(axis).normalized();w=tangent.cross(u).normalized()
  verts.extend(v+r*(math.cos(2*math.pi*j/sides)*u+math.sin(2*math.pi*j/sides)*w) for j in range(sides))
 for i in range(len(path)-1):
  for j in range(sides):faces.append((i*sides+j,i*sides+(j+1)%sides,(i+1)*sides+(j+1)%sides,(i+1)*sides+j))
 faces.extend([tuple(reversed(range(sides))),tuple((len(path)-1)*sides+j for j in range(sides))])
 return mesh(name,verts,faces,mat,parent)

def fabric(name,corners,parent):
 o=mesh(name,corners,[(0,1,2,3)],black,parent)
 mod=o.modifiers.new('Canvas thickness','SOLIDIFY');mod.thickness=.009
 return o

chairs=[]
for title,loc,rot in [('South chair',(-4.9,-.88,.005),math.pi),('North chair',(-4.9,.50,.005),0)]:
 p=root('PLACEHOLDER / Balcony '+title,loc,rot);chairs.append(p)
 # Front is local -Y. Paired bent side frames, low crossed folding supports.
 for side in [-1,1]:
  x=.263*side
  pipe(title+' / aluminium side frame',[(x,.24,.87),(x,.22,.12),(x,.17,.055),(x,-.20,.055),(x,-.25,.10),(x,-.25,.61),(x,-.21,.65),(x,.22,.65)],.014,silver,p)
  pipe(title+' / folding brace A',[(x,-.24,.10),(x,.22,.43)],.011,silver,p)
  pipe(title+' / folding brace B',[(x,.20,.10),(x,-.23,.43)],.011,silver,p)
  pipe(title+' / arm grip',[(x,-.17,.65),(x,.12,.65)],.024,rubber,p)
  for y in [-.20,.17]:pipe(title+' / foot',[(x,y,.013),(x,y,.045)],.02,rubber,p)
 pipe(title+' / front seat rail',[(-.263,-.215,.435),(.263,-.215,.435)],.012,silver,p)
 pipe(title+' / back seat rail',[(-.263,.19,.435),(.263,.19,.435)],.012,silver,p)
 # Slightly dished sling: a middle strip is lower than the side seams.
 verts=[(x,y,z) for x,z in [(-.25,.446),(0,.426),(.25,.446)] for y in [-.21,.19]]
 seat=mesh(title+' / sling seat',verts,[(0,2,3,1),(2,4,5,3)],black,p);seat.modifiers.new('Canvas thickness','SOLIDIFY').thickness=.008
 fabric(title+' / canvas back',[(-.248,.22,.665),(.248,.22,.665),(.248,.255,.87),(-.248,.255,.87)],p)
 # White understated wordmark echoes the fabric-backed chair in the photo.
 curve=bpy.data.curves.new(title+' / wordmark','FONT');curve.body='adidas';curve.align_x='CENTER';curve.size=.046;curve.extrude=.0002
 white=bpy.data.materials.get('Story08 / canvas print') or material('canvas print',(.85,.85,.82))
 curve.materials.append(white);o=bpy.data.objects.new(title+' / canvas print',curve);C.objects.link(o);o.parent=p;o.location=(0,.218,.729);o.rotation_euler=(math.pi/2,0,0)

# Duplicate the already styled tray table as an independent, editable assembly.
source=bpy.data.objects['PLACEHOLDER / round black tray side table'];table=root('PLACEHOLDER / Balcony black side table',(-4.9,-.19,.005))
for old in source.children_recursive:
 new=old.copy();new.data=old.data.copy() if old.data else None;C.objects.link(new);new.parent=table
 new.matrix_basis=source.matrix_world.inverted()@old.matrix_world;new.name='Balcony table / '+old.name

# Use the same packed meme as the Munich laptop, with its original 4:3 aspect.
image=next(i for i in bpy.data.images if i.name.startswith('honest-work-meme') and i.packed_file)
tv=bpy.data.objects['TV facing sofa / televisionModern']
# Find the front screen surface from the actual transformed TV, not its parent
# anchor (the user has moved the TV mesh relative to that anchor).
front=[]
facing=[p for p in tv.data.polygons if (tv.matrix_world.to_3x3()@p.normal).x>.95]
largest=max(p.area for p in facing)
for p in facing:
 if p.area>=largest*.99:
  front.extend(tv.matrix_world@tv.data.vertices[j].co for j in p.vertices)
if not front:raise RuntimeError('No front TV screen found')
y0,y1=min(v.y for v in front),max(v.y for v in front);z0,z1=min(v.z for v in front),max(v.z for v in front)
x=max(v.x for v in front)+.0015;yc=(y0+y1)/2;zc=(z0+z1)/2
height=(z1-z0)*.96;width=min(height*image.size[0]/image.size[1],(y1-y0)*.96);height=width*image.size[1]/image.size[0]
M=bpy.data.materials.new('Story08 / TV honest work meme');M.use_nodes=True
nodes=M.node_tree.nodes;nodes.clear();tex=nodes.new('ShaderNodeTexImage');tex.image=image
p=nodes.new('ShaderNodeBsdfPrincipled');p.inputs['Roughness'].default_value=1;p.inputs['Emission Strength'].default_value=.7
M.node_tree.links.new(tex.outputs['Color'],p.inputs['Base Color']);M.node_tree.links.new(tex.outputs['Color'],p.inputs['Emission Color']);out=nodes.new('ShaderNodeOutputMaterial');M.node_tree.links.new(p.outputs[0],out.inputs['Surface'])
d=bpy.data.meshes.new('TV meme plane');d.from_pydata([(x,yc-width/2,zc-height/2),(x,yc+width/2,zc-height/2),(x,yc+width/2,zc+height/2),(x,yc-width/2,zc+height/2)],[],[(0,1,2,3)]);d.materials.append(M)
uv=d.uv_layers.new(name='UVMap')
for loop,co in zip(uv.data,[(0,0),(1,0),(1,1),(0,1)]):loop.uv=co
o=bpy.data.objects.new('Living / TV honest work meme',d);bpy.data.collections['Living / 06 TV corner'].objects.link(o)
d.transform(tv.matrix_world.inverted());o.parent=tv
o['source']='Existing packed Munich honest-work meme';o['aspect_preserved']=True

# Camera framing. About is explicitly preserved. Home uses the southwest-to-
# northeast view from the screenshot; detail cameras sit close to their subjects.
def aim(name,pos,target,fov,up=None):
 cam=bpy.data.objects[name];cam.location=pos
 direction=(Vector(target)-cam.location).normalized()
 if up is None:cam.rotation_euler=direction.to_track_quat('-Z','Y').to_euler()
 else:
  right=direction.cross(Vector(up)).normalized();vertical=right.cross(direction).normalized()
  cam.rotation_euler=Matrix((right,vertical,-direction)).transposed().to_euler()
 cam.data.lens_unit='FOV';cam.data.angle=math.radians(fov);cam.data.clip_start=.01
 cam['target_xyz']=list(target);return cam
home=aim('shot_home',(-4.95,-2.95,3.25),(-2.85,.65,.55),74)
home['shot_description']='Holistic southwest overview, matching the user reference angle'
projects=aim('shot_projects',(-2.03,yc,1.12),(x,yc,zc),28)
projects['shot_description']='Seated on the sofa, close view of the TV honest-work meme'
# Locate the real evaluated clipboard paper inside the user-placed collection.
bpy.context.view_layer.update();dg=bpy.context.evaluated_depsgraph_get()
paper=None
for inst in dg.object_instances:
 if inst.is_instance and inst.parent and inst.parent.name=='clipboard.002' and inst.object.name.startswith('clipboardpaper'):
  paper=(inst.object,inst.matrix_world.copy());break
if paper is None:raise RuntimeError('Could not find the clipboard paper in its collection instance')
po,pm=paper;target=pm@Vector((0,0,0));up=(pm.to_3x3()@Vector((0,1,0))).normalized();normal=(pm.to_3x3()@Vector((0,0,1))).normalized()
cv=aim('shot_cv',target-up*.23+normal*.36,target,42,up)
cv['shot_description']='Readable close-up of the original Work Stuff clipboard on the dining table'
blog=aim('shot_blog',(-2.9,-.9,1.35),(-4.83,-.19,.46),62)
blog['shot_description']='Intimate French-balcony conversation nook, tubular chairs and tray table'
SC.camera=home
# Author and preview at the website landscape aspect ratio.
SC.render.resolution_x=1600;SC.render.resolution_y=900;SC.render.resolution_percentage=100
bpy.context.view_layer.update()
# Convert only the new chair wordmarks to meshes for dependable GLB export.
dg=bpy.context.evaluated_depsgraph_get()
for obj in list(C.objects):
 if obj.type=='FONT':
  data=bpy.data.meshes.new_from_object(obj.evaluated_get(dg));new=bpy.data.objects.new(obj.name+' mesh',data);C.objects.link(new)
  new.parent=obj.parent;new.matrix_basis=obj.matrix_basis.copy();bpy.data.objects.remove(obj,do_unlink=True)
notes=bpy.data.texts.new('Nuremberg story shots revision 08 - READ ME')
notes.write('Home: elevated southwest overview matching the reference screenshot.\nAbout: original camera unchanged.\nCV: close-up of the existing clipboard collection instance on the dining table.\nProjects: seated sofa view of the original Munich honest-work meme, fitted within the TV display without cropping or stretching. Meme plane follows the TV mesh.\nBlog: facing director chairs and black tray table at the French balcony.\nChairs are grouped, replaceable low-poly reference models with aluminium tubes and black canvas.\nCamera composition authored at 1600 x 900. Export with Cameras and Apply Modifiers.\n')
after={n:signature(bpy.data.objects[n]) for n in before if n in bpy.data.objects}
assert set(before)==set(after)
assert all(before[n]==after[n] for n in before),[n for n in before if before[n]!=after[n]]
for col in bpy.data.collections:
 if col.users==0:col.use_fake_user=True
bpy.context.preferences.filepaths.save_version=0
candidate=OUT/'rooms-with-story-shots.blend';bpy.ops.wm.save_as_mainfile(filepath=str(candidate))
(OUT/'preserved-object-signatures.json').write_text(json.dumps(before,indent=2))
report={'source_sha256':SOURCE_HASH,'preserved_objects':len(before),'about_preserved':True,'clipboard_target':list(target),'tv_screen_bounds':[y0,y1,z0,z1],'new_chairs':[o.name for o in chairs],'candidate':str(candidate),'shots':{n:{'location':list(bpy.data.objects[n].location),'fov':math.degrees(bpy.data.objects[n].data.angle)} for n in ['shot_home','shot_about','shot_cv','shot_projects','shot_blog']}}
(OUT/'validation.json').write_text(json.dumps(report,indent=2))
SC.render.engine='BLENDER_EEVEE';SC.render.resolution_x=1600;SC.render.resolution_y=900;SC.render.image_settings.file_format='PNG'
for name in ['shot_home','shot_about','shot_projects','shot_cv','shot_blog']:
 SC.camera=bpy.data.objects[name];SC.render.filepath=str(OUT/(name+'.png'));bpy.ops.render.render(write_still=True)
SC.camera=bpy.data.objects['Nuremberg / top plan'];SC.render.filepath=str(OUT/'after-top.png');bpy.ops.render.render(write_still=True)
print('STORY_REVISION='+json.dumps(report))
