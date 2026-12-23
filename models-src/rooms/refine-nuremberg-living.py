"""Photo-based living-room revision. Run on rooms.blend; writes a separate candidate.
Preserves all existing data outside the previously generated living furniture.
"""
import bpy, math, json, hashlib, struct, sys
from pathlib import Path
from mathutils import Vector, Matrix

ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'output/flat-plan/revision-05'; OUT.mkdir(parents=True,exist_ok=True)
LIB=ROOT/'models-src/assets/kenney-furniture/kenney-furniture.blend'
SC=bpy.data.scenes['Nuremberg Apartment']; bpy.context.window.scene=SC
bpy.context.view_layer.update()
OLD=bpy.data.collections.get('Nuremberg / Living room Kenney')
if bpy.data.collections.get('Nuremberg / Living room - photo layout'):
    raise RuntimeError('This revision is already applied; edit its grouped furniture directly.')
# Preserve unused source collections too: Blender otherwise drops zero-user
# collections during save even though their objects may remain as asset data.
for col in bpy.data.collections:
    if col.users==0:col.use_fake_user=True
removed=set(o.name for o in OLD.all_objects) if OLD else set()

def signature(o):
    d={'type':o.type,'matrix':[list(r) for r in o.matrix_world], 'local':[list(r) for r in o.matrix_basis],
       'parent':o.parent.name if o.parent else None,'hide':(o.hide_render,o.hide_viewport),
       'collection':[c.name for c in o.users_collection],
       'instance':o.instance_collection.name if o.instance_collection else None}
    if o.type=='MESH':
        h=hashlib.sha256()
        for v in o.data.vertices:h.update(struct.pack('fff',*v.co))
        for p in o.data.polygons:h.update(str((tuple(p.vertices),p.material_index)).encode())
        d['mesh']=h.hexdigest();d['materials']=[m.name if m else None for m in o.data.materials]
    return d
before={o.name:signature(o) for o in bpy.data.objects if o.name not in removed}
if OLD:
    for o in list(OLD.objects):bpy.data.objects.remove(o,do_unlink=True)
    bpy.data.collections.remove(OLD)
for col in bpy.data.collections:
    if col.users==0:col.use_fake_user=True
C=bpy.data.collections.new('Nuremberg / Living room - photo layout')
bpy.data.collections['nuremberg_apartment'].children.link(C)
GROUPS={}
for n in ['01 Standing desk','02 Low shelf','03 Dining','04 Tall shelf','05 Sofa and rug','06 TV corner']:
    g=bpy.data.collections.new('Living / '+n);C.children.link(g);GROUPS[n]=g
G=GROUPS['01 Standing desk']; inventory=[]; roots=[]

def srgb(v):return v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4

def mat(name,color,rough=.75,metal=0):
    m=bpy.data.materials.new('LR05 / '+name);m.diffuse_color=tuple(srgb(v) for v in color)+(1,)
    m.use_nodes=True;p=m.node_tree.nodes.get('Principled BSDF');p.inputs['Base Color'].default_value=m.diffuse_color
    p.inputs['Roughness'].default_value=rough;p.inputs['Metallic'].default_value=metal
    return m
black=mat('charcoal steel',(.105,.12,.125),.55,.25)
fabric=mat('black upholstery',(.14,.15,.16),.9)
ivory=mat('warm ivory sofa',(.82,.80,.745),.92)
walnut=mat('desk walnut',(.38,.265,.18),.75)
oak=mat('shelf oak',(.59,.43,.28),.8)
yellow=mat('mustard cushion',(.88,.71,.15),.9)
green=mat('dark green cushion',(.17,.27,.22),.9)
sage=mat('sage lamp',(.48,.56,.49),.35,.1)
gold=mat('lamp brass',(.64,.47,.22),.35,.65)
glass=mat('screen glass',(.085,.135,.15),.25,.15)
white=mat('book paper',(.8,.79,.71),.8)

def group(name,loc=(0,0,0),rot=0,placeholder=False,source=''):
    o=bpy.data.objects.new(('PLACEHOLDER / ' if placeholder else 'Living / ')+name,None);G.objects.link(o)
    o.location=loc;o.rotation_euler.z=rot;o.empty_display_type='PLAIN_AXES';o.empty_display_size=.12
    o['replace_with_model']=placeholder;o['reference']='User living-room photos, Sep 2026';o['source_asset']=source
    roots.append(o);inventory.append({'name':o.name,'placeholder':placeholder,'source':source,'position':list(loc)})
    return o

def move_to_group(o,p):
    for c in list(o.users_collection):c.objects.unlink(o)
    G.objects.link(o);o.parent=p

def box(name,loc,size,m,p,bevel=0):
    bpy.ops.mesh.primitive_cube_add(size=1)
    o=bpy.context.object;o.name=name;move_to_group(o,p);o.location=loc
    for v in o.data.vertices:v.co=Vector((v.co.x*size[0],v.co.y*size[1],v.co.z*size[2]))
    o.data.materials.append(m)
    if bevel:
        mod=o.modifiers.new('Soft edges','BEVEL');mod.width=bevel;mod.segments=2
    return o

def rod(name,a,b,r,m,p,vertices=10,r2=None):
    a,b=Vector(a),Vector(b);delta=b-a
    if r2 is None:bpy.ops.mesh.primitive_cylinder_add(vertices=vertices,radius=r,depth=delta.length)
    else:bpy.ops.mesh.primitive_cone_add(vertices=vertices,radius1=r,radius2=r2,depth=delta.length)
    o=bpy.context.object;o.name=name;move_to_group(o,p);o.location=(a+b)*.5
    o.rotation_euler=delta.to_track_quat('Z','Y').to_euler();o.data.materials.append(m);return o

# Load pristine, isolated source collections. Do not recolor shared kitchen assets.
names=['Lounge Sofa Long','Chair Desk','Computer Screen','Laptop','Computer Mouse','Television Modern',
       'Cabinet Television','Books','Potted Plant','Plant Small2','Bear','Pillow']
with bpy.data.libraries.load(str(LIB),link=False) as (src,dst):dst.collections=list(names)
sources=dict(zip(names,dst.collections))
for col in sources.values():SC.collection.children.link(col)
bpy.context.view_layer.update()
source_matrices={o:o.matrix_world.copy() for col in sources.values() for o in col.all_objects}
for col in sources.values():SC.collection.children.unlink(col)

def asset(name,source,loc,size,rot=0,palette=None):
    col=sources[source];objs=[o for o in col.all_objects if o.type=='MESH']
    pts=[source_matrices[o]@v.co for o in objs for v in o.data.vertices]
    lo=Vector(tuple(min(v[i] for v in pts) for i in range(3)))
    hi=Vector(tuple(max(v[i] for v in pts) for i in range(3)))
    center=Vector(((lo.x+hi.x)/2,(lo.y+hi.y)/2,lo.z))
    scale=Vector(tuple(size[i]/(hi[i]-lo[i]) for i in range(3)))
    root=group(name,loc,rot,source='Kenney / '+source)
    xform=Matrix.Diagonal((*scale,1))@Matrix.Translation(-center)
    for old in objs:
        mesh=old.data.copy();mesh.transform(xform@source_matrices[old])
        o=bpy.data.objects.new(name+' / '+old.name.split('(Clone)')[0],mesh);G.objects.link(o);o.parent=root
        if palette:
            for i,m in enumerate(mesh.materials):
                target=palette.get('all')
                if not target:
                    for token,pm in palette.items():
                        if token.lower() in m.name.lower():target=pm;break
                if target:mesh.materials[i]=target
    return root

# Desk: right corner of the north wall. Size and arrangement inferred from photographs.
p=group('adjustable standing desk',(-1.50,2.575,0),placeholder=True)
box('Standing desk / walnut top',(0,0,.765),(1.50,.75,.055),walnut,p,.025)
for x in [-.55,.55]:
    box('Standing desk / T foot',(x,0,.04),(.075,.65,.055),black,p,.012)
    box('Standing desk / lifting column',(x,0,.405),(.075,.085,.70),black,p,.008)
box('Standing desk / crossbar',(0,0,.675),(1.12,.06,.09),black,p,.008)
box('Standing desk / height control',(.57,-.35,.713),(.15,.04,.055),black,p,.01)
# Monitor screens face into the room (-Y). Third monitor is portrait, as photographed.
asset('left landscape monitor','Computer Screen',(-2.005,2.77,.795),(.44,.135,.365),palette={'metalDark':glass,'metal':black})
asset('centre landscape monitor','Computer Screen',(-1.51,2.77,.865),(.49,.14,.37),palette={'metalDark':glass,'metal':black})
p=group('portrait monitor',(-.99,2.76,.795),placeholder=True)
rod('Portrait / round stand',(0,0,0),(0,0,.02),.10,black,p,20)
rod('Portrait / post',(0,.02,.02),(0,.02,.19),.017,black,p)
box('Portrait / bezel',(0,.02,.38),(.285,.035,.50),black,p,.006)
box('Portrait / screen',(0,-.002,.38),(.266,.004,.475),glass,p)
asset('open laptop','Laptop',(-1.53,2.405,.795),(.35,.32,.215),palette={'metalDark':glass,'metal':black})
asset('desk mouse','Computer Mouse',(-1.06,2.385,.797),(.067,.11,.032),palette={'all':black})
box('Desk / mouse mat',(0,0,0),(.28,.24,.004),black,group('mouse mat',(-1.06,2.40,.796)))
asset('office chair','Chair Desk',(-1.47,1.70,0),(.62,.59,1.12),math.pi,palette={'all':fabric})
# Tall sage task light beside the desk; a distinct silhouette from the stock shade lamp.
p=group('curved sage floor lamp',(-2.36,2.30,0),placeholder=True)
rod('Sage lamp / base',(0,0,.012),(0,0,.035),.13,sage,p,20)
rod('Sage lamp / upright',(0,0,.035),(0,0,1.30),.018,sage,p)
for a,b in zip([(0,0,1.30),(0,-.01,1.43),(.04,-.04,1.52),(.12,-.07,1.55)],[(0,-.01,1.43),(.04,-.04,1.52),(.12,-.07,1.55),(.28,-.08,1.55)]):
    rod('Sage lamp / curved arm',a,b,.018,sage,p)
rod('Sage lamp / brass neck',(.25,-.08,1.55),(.33,-.08,1.55),.021,gold,p)
rod('Sage lamp / tilted shade',(.37,-.14,1.40),(.32,-.08,1.55),.115,sage,p,16,r2=.045)

# Low industrial shelf between desk and dining table: open metal frame + oak boards.
G=GROUPS['02 Low shelf']
def shelf(name,loc,width,depth,height,levels):
    p=group(name,loc,placeholder=True)
    for x in [-width/2+.015,width/2-.015]:
        for y in [-depth/2+.015,depth/2-.015]:box(name+' / steel upright',(x,y,height/2),(.025,.025,height),black,p,.003)
    for z in levels:box(name+' / oak shelf',(0,0,z),(width,depth,.025),oak,p,.004)
    return p
low=shelf('open low shelf',(-2.965,2.765,0),1.12,.39,.92,[.075,.335,.615,.90])
asset('shelf books upright','Books',(-2.71,2.72,.628),(.26,.17,.235))
asset('shelf books left','Books',(-3.29,2.72,.628),(.23,.18,.16))
asset('shelf lower books','Books',(-3.27,2.72,.087),(.22,.19,.17))
p=group('DJ controller',(-2.97,2.73,.349),placeholder=True)
box('DJ controller / deck',(0,0,.025),(.66,.28,.045),black,p,.008)
for x in [-.205,.205]:rod('DJ controller / platter',(x,0,.049),(x,0,.060),.083,glass,p,20)
for x in [-.035,.035]:
    for y in [-.065,0,.065]:box('DJ controller / fader',(x,y,.053),(.015,.028,.009),white,p)
p=group('stacked board games',(-2.83,2.745,.089),placeholder=True)
for i,(w,c) in enumerate([(.40,yellow),(.44,green),(.37,ivory)]):box('Board game box',(0,0,.025+i*.049),(w,.29,.045),c,p,.004)
# Framed print leaning on the low shelf is a replacement placeholder, not a copied artwork.
p=group('leaning framed artwork',(-3.06,2.87,.923),placeholder=True)
box('Art / dark frame',(0,0,.36),(.48,.035,.72),black,p,.005)
box('Art / paper',(0,-.021,.36),(.435,.008,.674),white,p)
for x,z,w,h,m in [(-.08,.51,.15,.26,yellow),(.10,.39,.16,.45,sage),(-.08,.25,.18,.18,green)]:box('Art / abstract color',(x,-.027,z),(w,.003,h),m,p)
asset('small display plant','Plant Small2',(-2.57,2.72,.925),(.13,.13,.19))

# Dining table sits perpendicular to the north wall, with two chairs on each side.
G=GROUPS['03 Dining']
p=group('black dining table',(-4.09,1.91,0),placeholder=True)
box('Dining / rounded black top',(0,0,.745),(.86,1.38,.045),black,p,.032)
for x in [-.33,.33]:
    for y in [-.57,.57]:rod('Dining / tapered leg',(x*1.10,y*1.08,.015),(x,y,.725),.018,black,p,8,r2=.027)
for i,(x,y,r) in enumerate([(-4.75,1.53,-math.pi/2),(-4.75,2.20,-math.pi/2),(-3.44,1.53,math.pi/2),(-3.44,2.20,math.pi/2)]):
    p=group('upholstered dining chair '+str(i+1),(x,y,0),r,placeholder=True)
    box('Dining chair / upholstered seat',(0,0,.45),(.405,.40,.07),fabric,p,.065)
    back=box('Dining chair / curved back',(0,.175,.66),(.405,.075,.40),fabric,p,.065);back.rotation_euler.x=-.13
    for a in [-1,1]:
        for b in [-1,1]:rod('Dining chair / tapered leg',(a*.195,b*.18,.015),(a*.155,b*.145,.425),.012,black,p,8,r2=.018)
asset('window floor plant','Potted Plant',(-4.89,.72,0),(.36,.39,1.05))

# Tall open shelf at the far window end of the same wall.
G=GROUPS['04 Tall shelf']
high=shelf('tall open display shelf',(-4.87,2.755,0),.54,.40,1.87,[.07,.51,.95,1.39,1.85])
asset('tall shelf books','Books',(-4.91,2.72,.969),(.21,.17,.22))
p=group('sitting teddy bear',(-4.84,2.72,.529),placeholder=True)
fur=mat('teddy fur',(.48,.30,.17),.95)
for part,loc,size,pm in [('body',(0,0,.09),(.075,.055,.10),fur),('head',(0,0,.21),(.065,.052,.06),fur),
                       ('ear L',(-.05,0,.255),(.025,.020,.025),fur),('ear R',(.05,0,.255),(.025,.020,.025),fur),
                       ('muzzle',(0,-.048,.19),(.03,.02,.025),ivory),('foot L',(-.055,-.045,.025),(.035,.048,.028),ivory),
                       ('foot R',(.055,-.045,.025),(.035,.048,.028),ivory)]:
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2,radius=1)
    o=bpy.context.object;o.name='Teddy / '+part;move_to_group(o,p);o.location=loc;o.scale=size;o.data.materials.append(pm)
asset('tall shelf plant','Plant Small2',(-4.91,2.73,1.41),(.13,.13,.20))
p=group('small shelf photo frame',(-4.69,2.82,.975),placeholder=True)
box('Photo frame',(0,0,.115),(.13,.025,.23),black,p,.006)
box('Photo frame / insert',(0,-.015,.115),(.105,.004,.20),oak,p)

# Sofa back tight to the east wall, chaise at the south corner; faces the windows.
G=GROUPS['05 Sofa and rug']
sofa=asset('ivory chaise sofa','Lounge Sofa Long',(-2.259,-1.608,.015),(2.72,1.65,.89),-math.pi/2,palette={'carpet':ivory,'wood':black})
asset('yellow sofa cushion','Pillow',(-1.72,-2.11,.49),(.42,.14,.37),-math.pi/2,palette={'all':yellow})
asset('green sofa cushion','Pillow',(-1.72,-1.62,.49),(.42,.14,.37),-math.pi/2,palette={'all':green})
# Rug uses actual smooth vertex color interpolation: yellow at window edge, green at sofa.
rug=group('yellow to green gradient rug',(-3.48,-1.45,.009),source='Custom gradient placeholder')
rug['replace_with_model']=True
verts=[];faces=[];nx=32;w=2.23;d=2.55
for z in [0,.018]:
    for ix in range(nx+1):
        for y in [-d/2,d/2]:verts.append((-w/2+w*ix/nx,y,z))
row=(nx+1)*2
for ix in range(nx):
    a=2*ix
    faces += [(row+a,row+a+2,row+a+3,row+a+1),(a+1,a+3,a+2,a),(a,a+2,row+a+2,row+a),(a+3,a+1,row+a+1,row+a+3)]
faces += [(0,row,row+1,1),(2*nx,2*nx+1,row+2*nx+1,row+2*nx)]
mesh=bpy.data.meshes.new('Gradient rug mesh');mesh.from_pydata(verts,[],faces);mesh.update()
o=bpy.data.objects.new('Rug / continuous yellow-green surface',mesh);G.objects.link(o);o.parent=rug
col=mesh.color_attributes.new(name='RugGradient',type='FLOAT_COLOR',domain='POINT')
stops=[(0,(.79,.76,.25)),(.36,(.61,.65,.35)),(.68,(.35,.51,.40)),(1,(.18,.39,.35))]
for v,entry in zip(mesh.vertices,col.data):
    t=(v.co.x+w/2)/w
    for (a,ca),(b,cb) in zip(stops,stops[1:]):
        if t<=b+1e-6:
            u=max(0,min(1,(t-a)/(b-a)));entry.color=tuple(srgb(ca[k]*(1-u)+cb[k]*u) for k in range(3))+(1,);break
m=mat('continuous rug gradient',(.55,.61,.33),1)
node=m.node_tree.nodes.new('ShaderNodeVertexColor');node.layer_name='RugGradient'
m.node_tree.links.new(node.outputs['Color'],m.node_tree.nodes.get('Principled BSDF').inputs['Base Color']);mesh.materials.append(m)
p=group('round black tray side table',(-3.16,-1.75,.028),placeholder=True)
rod('Tray / circular top',(0,0,.505),(0,0,.52),.245,black,p,32)
# Circular raised rim.
bpy.ops.mesh.primitive_torus_add(major_segments=32,minor_segments=6,major_radius=.243,minor_radius=.008)
o=bpy.context.object;o.name='Tray / rim';move_to_group(o,p);o.location=(0,0,.527);o.data.materials.append(black)
for x in [-.15,.15]:
    for y in [-.15,.15]:rod('Tray / thin leg',(x,y,0),(x,y,.51),.009,black,p,8)
rod('Tray / diagonal brace',(-.15,-.15,.05),(.15,.15,.22),.006,black,p,8)
rod('Tray / diagonal brace',(.15,-.15,.05),(-.15,.15,.22),.006,black,p,8)
# Leaning round mirror beside the sofa, kept separate for future replacement.
p=group('leaning round mirror',(-1.455,.25,0),-math.pi/2,placeholder=True)
rod('Mirror / frame',(0,.025,.39),(0,-.015,.39),.35,black,p,32)
mirror=mat('mirror placeholder',(.51,.62,.59),.1,.8)
rod('Mirror / face',(0,-.016,.39),(0,-.019,.39),.333,mirror,p,32)

# TV occupies the previously unpictured solid wall section below the windows.
G=GROUPS['06 TV corner']
asset('TV unit','Cabinet Television',(-4.995,-2.355,.015),(1.25,.39,.43),math.pi/2,palette={'wood':oak})
tv=asset('TV facing sofa','Television Modern',(-5.02,-2.355,.46),(1.08,.16,.66),math.pi/2,palette={'metalDark':glass,'metal':black})

# Bound checks use the real mesh vertices rather than the empty asset origins.
bpy.context.view_layer.update()
def bounds(root):
    pts=[o.matrix_world@v.co for o in root.children_recursive if o.type=='MESH' for v in o.data.vertices]
    return [[min(v[i] for v in pts) for i in range(3)],[max(v[i] for v in pts) for i in range(3)]]
bbox={r.name:bounds(r) for r in roots}
wall_objs=list(bpy.data.collections['Nuremberg / Walls 1.3m'].objects)
clashes=[]
for r in roots:
    if not r.children_recursive:continue
    for o in r.children_recursive:
        if o.type!='MESH':continue
        pts=[o.matrix_world@v.co for v in o.data.vertices]
        lo=[min(v[i] for v in pts) for i in range(3)];hi=[max(v[i] for v in pts) for i in range(3)]
        for wall in wall_objs:
            wp=[wall.matrix_world@Vector(v) for v in wall.bound_box]
            wl=[min(v[i] for v in wp) for i in range(3)];wh=[max(v[i] for v in wp) for i in range(3)]
            overlap=[min(hi[i],wh[i])-max(lo[i],wl[i]) for i in range(3)]
            if min(overlap)>.008:clashes.append([o.name,wall.name,overlap])
if clashes:raise RuntimeError('Furniture intersects walls: '+json.dumps(clashes))
# All objects in all pre-existing scenes outside the generated living collection must match.
after={n:signature(bpy.data.objects[n]) for n in before}
changed=[n for n in before if before[n]!=after[n]]
if changed:raise RuntimeError('Unrelated objects changed: '+str(changed))

# Save a reviewable candidate before transient render-only scene setup.
notes=bpy.data.texts.new('Living room revision 05 - READ ME')
notes.write('Reference-based layout: north wall from hall to windows: standing desk, open low shelf, dining table, tall shelf. Sofa in southeast corner facing west TV.\nPLACEHOLDER groups contain replaceable approximations to photographed furniture. Kenney props are independent editable meshes; materials do not change kitchen/shared assets.\nRug uses exported-compatible vertex colors for smooth yellow-green gradient. Sizes are approximate.\n')
SC.render.engine='BLENDER_EEVEE'
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        area.spaces.active.shading.type='MATERIAL'
        region=area.spaces.active.region_3d;region.view_location=(-2.9,0,.4);region.view_distance=10
candidate=OUT/'rooms-living-revised.blend'
bpy.ops.wm.save_as_mainfile(filepath=str(candidate))
validation={'unchanged_existing_objects':len(before),'changed_existing_objects':changed,'wall_intersections':clashes,
            'bounds':bbox,'inventory':inventory,'source_file':'rooms.blend','candidate':str(candidate)}
(OUT/'validation.json').write_text(json.dumps(validation,indent=2))
if '--no-render' in sys.argv:
    print('PHOTO_LAYOUT_SAVED',candidate)
    raise SystemExit(0)
# A dedicated render scene avoids changing the user's room render settings/cameras.
review=bpy.data.scenes.new('TEMP living review');bpy.context.window.scene=review
review.collection.children.link(C)
context=bpy.data.collections.new('TEMP architectural context');review.collection.children.link(context)
context.objects.link(bpy.data.objects['Nuremberg / Living / dining floor'])
for o in wall_objs:
    if any(k in o.name for k in ['Wall 01','Wall 02','Wall 03','Wall 04','Wall 05','Wall 06','Wall 11']):context.objects.link(o)
for o in bpy.data.collections['Nuremberg / Glazing and openings'].objects:
    if 'window' in o.name.lower() or 'french' in o.name.lower():context.objects.link(o)
# Cycles gives the gradient and fabric colors rather than Workbench's flat swatches.
review.render.engine='CYCLES';review.cycles.device='CPU';review.cycles.samples=20;review.cycles.use_denoising=True
review.render.resolution_x=1400;review.render.resolution_y=1100;review.render.resolution_percentage=100
review.render.image_settings.file_format='PNG';review.view_settings.view_transform='AgX'
world=bpy.data.worlds.new('TEMP soft studio');world.use_nodes=True
world.node_tree.nodes['Background'].inputs[0].default_value=(.72,.78,.83,1);world.node_tree.nodes['Background'].inputs[1].default_value=.65;review.world=world
for name,loc,power,size in [('key',(-3,-2,7),1200,6),('fill',(-6,3,5),800,5)]:
    light=bpy.data.lights.new('TEMP '+name,'AREA');light.energy=power;light.shape='DISK';light.size=size
    obj=bpy.data.objects.new('TEMP '+name,light);review.collection.objects.link(obj);obj.location=loc
    obj.rotation_euler=(Vector((-3,0,0))-obj.location).to_track_quat('-Z','Y').to_euler()
camdata=bpy.data.cameras.new('TEMP review');cam=bpy.data.objects.new('TEMP review',camdata);review.collection.objects.link(cam);review.camera=cam
for name,loc,target,scale in [('overview',(-8,-9,12),(-2.9,0,.35),8.7),('top',(-2.95,0,15),(-2.95,0,0),8.7),('desk-wall',(-3.0,-4.7,3.8),(-2.95,2.3,.65),6.1)]:
    cam.location=loc;cam.rotation_euler=(Vector(target)-cam.location).to_track_quat('-Z','Y').to_euler();camdata.type='ORTHO';camdata.ortho_scale=scale
    review.render.filepath=str(OUT/(name+'.png'));bpy.ops.render.render(write_still=True)
print('PHOTO_LAYOUT_COMPLETE',candidate)
