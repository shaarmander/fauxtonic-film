"""Generate both transparent title meshes in Blender 5. No external textures or typefaces.
blender --background --factory-startup --python-exit-code 1 --python title_type.py
"""
from pathlib import Path
import bpy as b, random, math
from mathutils import Vector, geometry
root=Path(__file__).resolve().parent/'web'
rand=random.Random(763)
b.ops.wm.read_factory_settings(use_empty=True)
sc=b.context.scene
r=sc.render
r.engine='CYCLES'
prefs=b.context.preferences.addons['cycles'].preferences
try:
    prefs.compute_device_type='OPTIX'
    prefs.get_devices()
    for d in prefs.devices:d.use=d.type=='OPTIX'
    if any(d.use for d in prefs.devices):sc.cycles.device='GPU'
except TypeError:
    pass
sc.cycles.samples=40
sc.cycles.use_denoising=True
sc.cycles.max_bounces=5
sc.cycles.sample_clamp_indirect=3
r.resolution_percentage=100
r.film_transparent=True
r.image_settings.file_format='WEBP'
r.image_settings.color_mode='RGBA'
r.image_settings.quality=97
sc.view_settings.view_transform='AgX'
sc.view_settings.look='AgX - Medium High Contrast'
sc.world=b.data.worlds.new('Studio')
sc.world.color=(.42,.36,.50)
def add(name,data,position):
    ob=b.data.objects.new(name,data)
    sc.collection.objects.link(ob)
    ob.location=position
    return ob
cam=add('Front',b.data.cameras.new('Orthographic'),(0,0,47))
cam.data.type='ORTHO'
sc.camera=cam
def light(name,pos,energy,size,color):
    data=b.data.lights.new(name,'AREA')
    data.energy=energy
    data.color=color
    data.shape='RECTANGLE'
    data.size=size
    data.size_y=size*.36
    obj=add(name,data,pos)
    obj.rotation_euler=(-Vector(pos)).to_track_quat('-Z','Y').to_euler()
light('Softbox',(-8,10,17),8100,20,(1,.95,.98))
light('Ribbon',(12,-5,10),3400,9,(.94,.83,1))
light('Back',(-14,4,-3),8200,16,(.54,.68,1))
light('Top',(3,15,2),4600,17,(1,.82,.63))
def material(hex,metal=.28,rough=.2,coat=.32,trans=0):
    mat=b.data.materials.new(hex)
    mat.use_nodes=True
    bs=mat.node_tree.nodes.get('Principled BSDF')
    color=[(int(hex[k:k+2],16)/255)**2.2 for k in [0,2,4]]
    for name,v in {'Base Color':(*color,1),'Metallic':metal,'Roughness':rough,
                   'Coat Weight':coat,'Transmission Weight':trans,'IOR':1.63}.items():
        bs.inputs[name].default_value=v
    return mat

def mesh(name,palette,bevel):
    data=b.data.meshes.new(name)
    data.from_pydata(verts,[],faces)
    for col in palette:data.materials.append(col)
    for p,c in zip(data.polygons,indices):p.material_index=c
    data.update()
    obj=add(name,data,(0,0,0))
    mod=obj.modifiers.new('Edge light','BEVEL')
    mod.width=bevel
    mod.segments=2
    mod.material=len(palette)-1
    mod.limit_method='ANGLE'
    mod.angle_limit=.24
    return obj

def render(name,width,height=9.1):
    cam.data.ortho_scale=width
    r.resolution_x=round(42*width)
    r.resolution_y=round(42*height)
    r.filepath=str(root/(name+'.webp'))
    b.ops.render.render(write_still=True)

# Eight rows, two-cell stems, one gap per glyph. Blocks are separate solids.
alpha={
 'D':[62,63,51,51,51,51,63,62],
 'I':[15,15,6,6,6,6,15,15],
 'G':[31,63,48,55,55,51,63,31],
 'T':[63,63,12,12,12,12,12,12],
 'A':[30,63,51,51,63,63,51,51],
 'L':[48,48,48,48,48,48,63,63]}
word='DIGITAL'
width=sum(max(alpha[k]).bit_length()+1 for k in word)-1
verts=[];faces=[];indices=[]
def face(ids,color):
    faces.append(tuple(ids));indices.append(color)
blockcolors=['f3ebff','e1bcff','dbbdff','c997ff','b37bfc','ad70fb','a671ff','9c62ef',
             '42216e','311950','b794ff','85d7ff','eccfff']
palette=[material(c,.31,.245) for c in blockcolors]
x0=-width/2-.155
for k in word:
    length=max(alpha[k]).bit_length()
    for y,i in enumerate(alpha[k]):
        for x,v in enumerate(format(i,'0'+str(length)+'b')):
            if v=='0':continue
            j=len(verts)
            z=rand.uniform(.0,.13)
            for a in (0,1):
                for dx,dy in [(.038,.04),(.962,.04),(.962,.96),(.038,.96)]:
                    verts.append((x0+x+dx+.40*a,3.99-y-dy+.37-.82*a,z-1.15*a))
            tone=max(0,min(7,int(y*.86+rand.uniform(-1.4,1.5))))
            if rand.random()<.038:tone=11
            face([j+3,j+2,j+1,j],tone)
            face([j+4,j+5,j+6,j+7],9)
            for s in range(4):
                u=(s+1)%4
                face([j+s,j+u,j+u+4,j+s+4],[10,8,9,8][s])
    x0+=length+1
fill=add('Pixel fill',b.data.lights.new('Fill','AREA'),(0,0,16))
fill.data.shape='RECTANGLE'
fill.data.size=43
fill.data.size_y=12
fill.data.energy=3350
fill.data.specular_factor=.12
digital=mesh('DIGITAL',palette,.046)
render('digital-blocks',width+1,9.35)
digital.hide_render=True
fill.hide_render=True

# Hand-cut outlines with a triangulated crown, polished girdle and a deep pavilion.
verts=[];faces=[];indices=[]
palette=[material(c,.32,.115,.46,.13) for c in
         ['ffe6af','ffac41','ffcb60','fff0d5','f67e20','f7c197','d74e20','ae3f54','6a2868','ffe9bb']]
F=[(0,0),(2.26,0),(2.26,2.93),(5.15,2.93),(5.15,4.87),(2.26,4.87),(2.26,5.96),(5.73,5.96),(5.73,8),(.62,8),(0,7.40)]
I=[(0,0),(1.79,0),(2.39,.55),(2.39,8),(.57,8),(0,7.42)]
L=[(0,0),(5.13,0),(5.73,.6),(5.73,2.11),(2.32,2.11),(2.32,8),(.55,8),(0,7.45)]
M=[(0,0),(2.06,0),(2.06,4.48),(3.5,1.99),(4.18,1.99),(5.62,4.48),(5.62,0),(7.66,0),(7.66,7.43),(7.12,8),(5.69,8),(3.84,4.94),(1.99,8),(.6,8),(0,7.4)]
outlines=[F,I,L,M]
width=sum(max(x for x,y in a) for a in outlines)+.86*3
origin=-width/2-.21
for contour in outlines:
    w=max(x for x,y in contour)
    ring=[]
    for (x,y),(xx,yy) in zip(contour,contour[1:]+contour[:1]):
        count=math.ceil(math.hypot(xx-x,yy-y)/2.25)
        for n in range(count):
            t=n/count
            ring.append(Vector((origin+x+(xx-x)*t,y+(yy-y)*t-3.68)))
    nv=len(ring)
    points=ring.copy()
    for _ in range(140):
        p=Vector((origin+rand.random()*w,-3.68+8*rand.random()))
        if min((p-q).length for q in points)>1.19:points.append(p)
    pts,_,triangles,_,_,orig=geometry.delaunay_2d_cdt(points,[],[list(range(nv))],0,.0001,True)
    assert all((pts[i]-ring[i]).length<.01 for i in range(nv))
    base=len(verts)
    for i,(x,y) in enumerate(pts):
        z=rand.uniform(.02,.22) if i<nv else rand.uniform(.48,1.26)
        verts.append((x,y,z))
    for tri,inside in zip(triangles,orig):
        if not inside:continue
        color=rand.choice([0,1,1,2,3,5,4,2,3] if sum(pts[k].y for k in tri)>0 else [1,2,4,5,1,6,3,0,4])
        face([base+k for k in tri],color)
    rear=len(verts)
    for x,y in ring:verts.append((x+.4,y-.67,-1.28))
    for i in range(nv):
        j=(i+1)%nv
        face((base+i,rear+i,base+j),rand.choice([4,6,7]))
        face((base+j,rear+i,rear+j),rand.choice([7,6,8]))
    face([rear+i for i in reversed(range(nv))],4)
    origin+=w+.86
crystal=mesh('FILM',palette,.022)
render('film-crystals',width+1,9.3)
