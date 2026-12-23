"""Fit Kenney walls/windows to the saved apartment without rebuilding furniture.
Run: blender --background models-src/rooms/rooms.blend --python this-file.py
Writes a candidate and camera previews; does not overwrite rooms.blend.
"""
import bpy, json, math, re, hashlib, struct
from pathlib import Path
from mathutils import Vector
ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'output/flat-plan/revision-07'; OUT.mkdir(parents=True,exist_ok=True)
SC=bpy.data.scenes['Nuremberg Apartment']; bpy.context.window.scene=SC
bpy.context.view_layer.update()
SOURCE=Path(bpy.data.filepath)
source_hash=hashlib.sha256(SOURCE.read_bytes()).hexdigest()
if bpy.data.collections.get('Nuremberg / Kenney walls'):
    raise RuntimeError('Wall revision already exists. Edit it directly instead of rerunning.')
OLD=bpy.data.collections['Nuremberg / Walls 1.3m']
GLAZING=bpy.data.collections['Nuremberg / Glazing and openings']
RAILS=bpy.data.collections['Nuremberg / Balcony rails']
ROOTCOL=bpy.data.collections['nuremberg_apartment']
D=json.loads((ROOT/'models-src/rooms/nuremberg-layout.json').read_text())
F=D['xy_scale']; OFF=(-5.55*F,-3.25*F)
H=2.6; THICK=.05

def bounds(o):
    points=[o.matrix_world@Vector(v) for v in o.bound_box]
    return [Vector([fn(v[i] for v in points) for i in range(3)]) for fn in [min,max]]

def signature(o):
    h=hashlib.sha256()
    h.update(str((o.type,[list(r) for r in o.matrix_world],o.parent.name if o.parent else None,
        sorted(c.name for c in o.users_collection),o.hide_render,o.hide_viewport)).encode())
    if o.type=='MESH':
        for v in o.data.vertices:h.update(struct.pack('fff',*v.co))
        for p in o.data.polygons:h.update(str((tuple(p.vertices),p.material_index)).encode())
        h.update(str([m.name if m else None for m in o.data.materials]).encode())
        for a in o.data.color_attributes:
            h.update(str([tuple(c.color) for c in a.data]).encode())
    if o.type=='CAMERA':h.update(str((o.data.type,o.data.lens,o.data.shift_x,o.data.shift_y)).encode())
    return h.hexdigest()

# Only architecture in these named collections is replaced or moved.
changed=set(OLD.all_objects)
changed.update(o for o in GLAZING.objects if o.get('opening') in ['window','french balcony','balcony door'] or 'French balcony centre mullion' in o.name)
changed.update(o for o in RAILS.objects if 'French balcony' in o.name)
before={o.name:signature(o) for o in bpy.data.objects if o not in changed}
old_materials=set(bpy.data.materials)
# The latest saved file may have a widened living-room doorway: derive solid
# intervals from current meshes, not from the older layout JSON.
intervals={}
for o in OLD.objects:
    m=re.search(r'/ Wall (\d+)',o.name)
    if not m:continue
    idx=int(m.group(1))-1;axis=D['walls'][idx][0];lo,hi=bounds(o);k=0 if axis=='h' else 1
    intervals.setdefault(idx,[]).append((lo[k],hi[k]))
def merged(items):
    result=[]
    for a,b in sorted(items):
        if result and a<=result[-1][1]+1e-4:result[-1]=(result[-1][0],max(b,result[-1][1]))
        else:result.append((a,b))
    return result
intervals={idx:merged(items) for idx,items in intervals.items()}
# Keep the far window at its existing room-end position and align the other to
# the TV's actual saved location. Centre balcony exactly between window centres.
windows=sorted([o for o in GLAZING.objects if o.get('opening')=='window'],key=lambda o:o.location.y)
assert len(windows)==2
wlo,whi=bounds(windows[0]); window_width=whi.y-wlo.y
north_center=(bounds(windows[1])[0].y+bounds(windows[1])[1].y)/2
television=bpy.data.objects.get('Living / TV facing sofa')
if television is None:raise RuntimeError('Cannot locate the TV anchor')
tv_center=television.matrix_world.translation.y
old_balcony=next(o for o in GLAZING.objects if o.get('opening')=='french balcony')
blo,bhi=bounds(old_balcony); balcony_width=bhi.y-blo.y
old_balcony_center=(blo.y+bhi.y)/2
balcony_center=(tv_center+north_center)/2
new_gaps=[(tv_center-window_width/2,tv_center+window_width/2,.8,2.2,'TV window'),
          (balcony_center-balcony_width/2,balcony_center+balcony_width/2,0,2.2,'French balcony'),
          (north_center-window_width/2,north_center+window_width/2,.8,2.2,'Dining window')]
assert new_gaps[0][1]<new_gaps[1][0]<new_gaps[1][1]<new_gaps[2][0]

C=bpy.data.collections.new('Nuremberg / Kenney walls');ROOTCOL.children.link(C)
EX=bpy.data.collections.new('Walls / Exterior 2.6m - inward facing');C.children.link(EX)
IN=bpy.data.collections.new('Walls / Interior 1.3m');C.children.link(IN)
WIN=bpy.data.collections.new('Walls / Kenney framed openings');C.children.link(WIN)
with bpy.data.libraries.load(str(ROOT/'models-src/assets/kenney-furniture/kenney-furniture.blend'),link=False) as (src,dst):dst.collections=['Wall','Wall Window','Doorway Front']
wall_col,window_col,door_col=dst.collections
for col in dst.collections:SC.collection.children.link(col)
bpy.context.view_layer.update()
wall_src=next(o for o in wall_col.all_objects if o.type=='MESH')
window_sources=[o for o in window_col.all_objects if o.type=='MESH']
door_sources=[o for o in door_col.all_objects if o.type=='MESH']
source_geometry={o:([o.matrix_world@v.co for v in o.data.vertices],[(tuple(p.vertices),p.material_index,tuple(p.normal)) for p in o.data.polygons],list(o.data.materials)) for o in [wall_src]+window_sources+door_sources}
for col in dst.collections:SC.collection.children.unlink(col)
# Fresh materials prevent changes to the existing kitchen or other rooms.
mat_cache={}
def matcopy(m,role=None,cull=False):
    key=(m.name,role,cull)
    if key in mat_cache:return mat_cache[key]
    new=m.copy();new.name='Walls07 / '+(role or m.name.split('.')[0])+(' / single sided' if cull else '')
    new.use_backface_culling=cull
    if role=='warm plaster':
        rgb=(.80,.775,.725,1);new.diffuse_color=rgb
        node=new.node_tree.nodes.get('Principled BSDF')
        if node:node.inputs['Base Color'].default_value=rgb;node.inputs['Roughness'].default_value=.85
    mat_cache[key]=new;return new
wall_mats=source_geometry[wall_src][2]
plaster=matcopy(wall_mats[1],'warm plaster',True)
plaster_both=matcopy(wall_mats[1],'warm plaster',False)
cap=matcopy(wall_mats[0],None,True)

def mesh_object(name,verts,polys,mats,col):
    used=sorted({i for ids,mi in polys for i in ids});lookup={old:new for new,old in enumerate(used)}
    compact_faces=[([lookup[i] for i in ids],mi) for ids,mi in polys]
    mesh=bpy.data.meshes.new(name);mesh.from_pydata([verts[i] for i in used],[],[p[0] for p in compact_faces]);mesh.update()
    for m in mats:mesh.materials.append(m)
    for face,(_,mi) in zip(mesh.polygons,polys):face.material_index=mi
    obj=bpy.data.objects.new(name,mesh);col.objects.link(obj)
    obj['source_asset']='Kenney Furniture Kit / Wall';obj['revision']='07'
    return obj

# The Kenney panel's local front is -Y. Pick a tangent so that -Y points into
# the apartment; delete its outward-facing broad polygons for true cutaways.
def panel(name,axis,fixed,a,b,z0,z1,normal=None):
    if b-a<1e-5 or z1-z0<1e-5:return
    external=normal is not None
    if normal is None:normal=(0,-1) if axis=='h' else (1,0)
    n=Vector((*normal,0)); tangent=Vector((-n.y,n.x,0))
    origin=Vector((a if tangent.x>0 else b,fixed,z0)) if axis=='h' else Vector((fixed,a if tangent.y>0 else b,z0))
    verts,faces,_=source_geometry[wall_src]
    coords=[origin+tangent*(v.x*(b-a))-n*(v.y/0.05*THICK)+Vector((0,0,v.z/1.2895317077636719*(z1-z0))) for v in verts]
    polys=[]
    for ids,mi,no in faces:
        if external and no[1]>.9:continue
        polys.append((ids,1 if abs(no[2])>.9 else 0))
    obj=mesh_object(name,coords,polys,[plaster if external else plaster_both,cap],EX if external else IN)
    obj['wall_height_m']=z1-z0;obj['inward_normal']=list(normal);obj['single_sided_outer']=external
    return obj

# Full-height perimeter, with the old inner wall face retained so furniture and
# wall-mounted details keep their original clearance.
outer={0:(0,-1),1:(1,0),2:(0,1),8:(-1,0),9:(0,1)}
for idx,(axis,fixed,a,b,thickness,gaps) in enumerate(D['walls']):
    normal=outer.get(idx); k=0 if axis=='h' else 1
    fixed_world=fixed+OFF[1-k]
    if normal:fixed_world+=normal[1-k]*thickness/2
    if idx==1:
        # Complete facade, including sill and lintel pieces around all openings.
        start=OFF[1]+.11;end=OFF[1]+D['walls'][1][3]-.11
        # The old north window is only ~10cm from the corner. Retain its width
        # and centre, allowing the trim to meet the perpendicular thin wall.
        end=max(end,new_gaps[-1][1])
        cursor=start
        for ga,gb,sill,head,label in new_gaps:
            panel('Kenney / West pier '+label,axis,fixed_world,cursor,ga,0,H,normal)
            panel('Kenney / West sill '+label,axis,fixed_world,ga,gb,0,sill,normal)
            panel('Kenney / West lintel '+label,axis,fixed_world,ga,gb,head,H,normal)
            cursor=gb
        panel('Kenney / West end pier',axis,fixed_world,cursor,end,0,H,normal)
    else:
        spans=intervals.get(idx,[])
        for j,(wa,wb) in enumerate(spans):
            panel(f'Kenney / Wall {idx+1:02d} panel {j+1}',axis,fixed_world,wa,wb,0,H if normal else 1.3,normal)
        if normal:
            for g in gaps:
                ga,gb=g['a']+OFF[k],g['b']+OFF[k]
                panel(f'Kenney / Wall {idx+1:02d} lintel',axis,fixed_world,ga,gb,g['head'],H,normal)

# Fit the actual Kenney window surround and sash into each measured opening.
# Piecewise mapping keeps trim widths at 4cm instead of stretching the border.
def remap(v,src,dst):
    for i in range(len(src)-1):
        if v<=src[i+1]+1e-5:return dst[i]+(v-src[i])/(src[i+1]-src[i])*(dst[i+1]-dst[i])
    return dst[-1]
frame_x=[.2630004883,.3127084076,.3619268797,.6380731463,.6872915626,.7369995117]
frame_z=[.3430004716,.392708391,.441926863,1.007604867,1.056823373,1.106531262]
west=OFF[0]+.11
for ga,gb,sill,head,label in new_gaps:
    leaves=2 if label=='French balcony' else 1
    for leaf in range(leaves):
        la=ga+(gb-ga)*leaf/leaves;lb=ga+(gb-ga)*(leaf+1)/leaves
        for src in window_sources:
            vertices,polys,mats=source_geometry[src]
            sash=src.name.startswith('window.')
            selected=[]
            for ids,mi,no in polys:
                if not sash:
                    if 'wood' not in mats[mi].name:continue
                    if not all(.2629<=vertices[i].x<=.7371 and .3429<=vertices[i].z<=1.1067 for i in ids):continue
                selected.append((ids,mi))
            coords=[]
            for v in vertices:
                y=remap(v.x,frame_x,[la,la+.04,la+.08,lb-.08,lb-.04,lb])
                z=remap(v.z,frame_z,[sill,sill+.04,sill+.08,head-.08,head-.04,head])
                coords.append((west-(v.y/.05)*THICK,y,z))
            obj=mesh_object(f'Kenney / {label} leaf {leaf+1} '+('sash and glass' if sash else 'surround'),coords,selected,[matcopy(m,None,False) for m in mats],WIN)
            obj['source_asset']='Kenney Furniture Kit / Wall Window';obj['opening']=label
    # Subtle narrow sill uses the same frame material, preserving Kenney palette.

# Close the real entrance opening with the Kenney front-door assembly so the
# CV camera does not look into an unmodelled exterior through that doorway.
door_points=[v for o in door_sources for v in source_geometry[o][0]]
dlo=Vector([min(v[i] for v in door_points) for i in range(3)])
dhi=Vector([max(v[i] for v in door_points) for i in range(3)])
entrance=D['walls'][0][5][0]
da,db=entrance['a']+OFF[0],entrance['b']+OFF[0]
north=D['walls'][0][1]+OFF[1]-.11
for src in door_sources:
    verts,polys,mats=source_geometry[src]
    coords=[(da+(v.x-dlo.x)/(dhi.x-dlo.x)*(db-da),north+(v.y-dlo.y)/(dhi.y-dlo.y)*.065,(v.z-dlo.z)/(dhi.z-dlo.z)*2.1) for v in verts]
    obj=mesh_object('Kenney / Apartment entrance / '+src.name,coords,[(ids,mi) for ids,mi,no in polys],[matcopy(m) for m in mats],WIN)
    obj['source_asset']='Kenney Furniture Kit / Doorway Front'

# Move the guard by the same offset without changing its width or height.
for o in list(RAILS.objects):
    if 'French balcony' in o.name:o.location.y+=balcony_center-old_balcony_center
# Replace outdated west glazing and extend existing east balcony-door glazing.
for o in list(GLAZING.objects):
    if o.get('opening') in ['window','french balcony'] or 'French balcony centre mullion' in o.name:
        bpy.data.objects.remove(o,do_unlink=True)
    elif o.get('opening')=='balcony door':
        lo,hi=bounds(o)
        # Existing simple glazing stays stylistically consistent until that room is furnished.
        for v in o.data.vertices:
            world=o.matrix_world@v.co;world.z=(world.z-lo.z)/(hi.z-lo.z)*2.1
            v.co=o.matrix_world.inverted()@world
for o in list(OLD.objects):bpy.data.objects.remove(o,do_unlink=True)
bpy.data.collections.remove(OLD)
# Remove only the freshly loaded temporary source data after making real meshes.
for col in [wall_col,window_col,door_col]:
    for o in list(col.objects):bpy.data.objects.remove(o,do_unlink=True)
    bpy.data.collections.remove(col)
for col in bpy.data.collections:
    if col.users==0:col.use_fake_user=True
bpy.context.view_layer.update()
after={name:signature(bpy.data.objects[name]) for name in before if name in bpy.data.objects}
missing=sorted(set(before)-set(after));modified=sorted(n for n in before if n in after and before[n]!=after[n])
assert not missing and not modified,(missing,modified)
SC['exterior_wall_height_m']=H;SC['interior_wall_height_m']=1.3
SC['wall_convention']='Kenney thin panels: 2.6m inward-facing exterior, 1.3m interior partitions'
notes=bpy.data.texts.new('Nuremberg walls revision 07 - READ ME')
notes.write('Exterior: Kenney Wall panels, 2.6m tall, 5cm visual thickness. Outward broad faces removed, inward surfaces backface-culled. Interior partitions remain 1.3m tall.\nTwo Kenney framed windows: one centred behind TV, one retained at dining end. French balcony width retained and centre exactly midway between their centres.\nCurrent furniture, kitchen, cameras, Munich scene and widened living doorway preserved.\n')
# Relative texture paths are remapped by Blender; final installation must also
# use save_as_mainfile rather than copying this file to another directory.
bpy.context.preferences.filepaths.save_version=0
candidate=OUT/'rooms-with-kenney-walls.blend'
bpy.ops.wm.save_as_mainfile(filepath=str(candidate))
report={'source_sha256':source_hash,'candidate':str(candidate),'preserved_objects':len(before),'missing':missing,'modified':modified,'exterior_height':H,'interior_height':1.3,'window_centres_y':[tv_center,north_center],'balcony_centre_y':balcony_center,'balcony_width_before':balcony_width,'balcony_width_after':new_gaps[1][1]-new_gaps[1][0],'equal_clear_gaps':[new_gaps[1][0]-new_gaps[0][1],new_gaps[2][0]-new_gaps[1][1]],'kenney_panel_count':len(EX.objects)+len(IN.objects)}
(OUT/'validation.json').write_text(json.dumps(report,indent=2))
(OUT/'preserved-object-signatures.json').write_text(json.dumps(before,indent=2))
SC.render.engine='BLENDER_EEVEE';SC.render.resolution_x=1280;SC.render.resolution_y=720;SC.render.resolution_percentage=100;SC.render.image_settings.file_format='PNG'
for name in ['shot_home','shot_about','shot_projects','shot_cv','shot_blog']:
    SC.camera=bpy.data.objects[name];SC.render.filepath=str(OUT/(name+'.png'));bpy.ops.render.render(write_still=True)
# Dedicated facade elevation so window spacing can be assessed without furniture.
for c in [bpy.data.collections.get('Nuremberg / Living room - photo layout')]:
    if c:c.hide_render=True
cam=bpy.data.cameras.new('review_facade');obj=bpy.data.objects.new('review_facade',cam);SC.collection.objects.link(obj)
obj.location=(-1.7,0,1.3);obj.rotation_euler=(Vector((west,0,1.3))-obj.location).to_track_quat('-Z','Y').to_euler();cam.type='ORTHO';cam.ortho_scale=6.5
SC.camera=obj;SC.render.filepath=str(OUT/'facade.png');bpy.ops.render.render(write_still=True)
print('WALL_REVISION='+json.dumps(report))
