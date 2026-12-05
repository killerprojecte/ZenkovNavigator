import bpy,sys,json
from pathlib import Path
src,out=sys.argv[sys.argv.index("--")+1:]
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.fbx(filepath=src)
for o in bpy.context.scene.objects:
 if o.type != 'MESH': continue
 m=o.data;m.calc_loop_triangles()
 verts=[o.matrix_world @ v.co for v in m.vertices]
 data={'positions':[[round(v.x*100,3),round(v.z*100,3),round(-v.y*100,3)] for v in verts],
       'triangles':[[*t.vertices] for t in m.loop_triangles]}
 Path(out,f'{o.name}.json').write_text(json.dumps(data,separators=(',',':')))
