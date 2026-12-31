"""Reads a .glb or .fbx with Blender (pip install bpy) and hands bake-props.py plain triangles.

    python tools/from-blender.py model.glb out.npz '{"only": "taxi", "skip": "ground", "walk": "walk.fbx"}'

A separate program because Blender brings its own copy of USD, which clashes with usd-core.
"""
import json, os, re, sys
import bpy, numpy as np
from mathutils import Matrix

src, out, opt = sys.argv[1], sys.argv[2], json.loads(sys.argv[3]) if len(sys.argv) > 3 else {}
bpy.ops.wm.read_factory_settings(use_empty=True)
read = lambda f: bpy.ops.import_scene.gltf(filepath=f) if f.endswith('.glb') else bpy.ops.import_scene.fbx(filepath=f)
read(src)
scene = bpy.context.scene

if opt.get('walk'): # stop a walk half way through a stride and copy the pose, bone by bone
    body = next(o for o in scene.objects if o.type == 'ARMATURE'); mine = set(scene.objects); read(opt['walk'])
    walker = next(o for o in scene.objects if o.type == 'ARMATURE' and o not in mine)
    a, b = walker.animation_data.action.frame_range; scene.frame_set(int(a + (b - a) * opt.get('at', .3))); bpy.context.view_layer.update()
    turn = {p.name: p.matrix.to_quaternion() for p in walker.pose.bones} # which way each bone points; its own body keeps its own proportions
    for o in set(scene.objects) - mine: o.hide_render = True; o['drop'] = 1
    if body.animation_data: body.animation_data_clear()
    for p in body.pose.bones: # parents come first
        if p.name in turn: p.matrix = Matrix.LocRotScale(p.matrix.to_translation(), turn[p.name], None); bpy.context.view_layer.update()


def base(mat):
    """The picture (or colour) behind a material, as (file, tint)."""
    tint = np.ones(3)
    if not mat or not mat.node_tree: return '', np.array(mat.diffuse_color[:3] if mat else (.7, .7, .7))
    n = next((n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if n: s = n.inputs['Base Color']
    else: # unlit
        n = next((n for n in mat.node_tree.nodes if n.type == 'EMISSION'), None)
        if not n: return '', np.array((.7, .7, .7))
        s = n.inputs['Color']
    todo = [s]
    while todo:
        s = todo.pop(0)
        if not s.is_linked: 
            if s.type == 'RGBA' and s is not None and len(todo) == 0: tint = tint * np.array(s.default_value[:3])
            continue
        k = s.links[0].from_node
        beside = k.type == 'TEX_IMAGE' and k.image and os.path.join(os.path.dirname(os.path.dirname(src)), 'Textures', re.split(r'[\\/]', k.image.filepath)[-1])
        if beside and os.path.isfile(beside): return os.path.abspath(beside), tint
        if k.type == 'TEX_IMAGE' and k.image and k.image.size[0]:
            f = f"{out[:-4]}-{re.sub(r'[^A-Za-z0-9]+', '_', k.image.name)}.png"
            if not os.path.exists(f): im = k.image.copy(); im.filepath_raw = f; im.file_format = 'PNG'; im.save()
            return f, tint
        if k.type in ('MIX', 'MIX_RGB'): todo += [i for i in k.inputs if i.type == 'RGBA' and i.is_linked]; tint = tint * np.prod([np.array(i.default_value[:3]) for i in k.inputs if i.type == 'RGBA' and not i.is_linked and i.enabled] or [np.ones(3)], axis=0)
        else: todo += [i for i in k.inputs if i.type == 'RGBA']
    return '', tint


V, T, U, F, mats, info, at = [], [], [], [], [], [], 0
dep = bpy.context.evaluated_depsgraph_get()
for o in scene.objects:
    if o.type != 'MESH' or o.get('drop'): continue
    label = o.name + ' ' + ' '.join(s.name for s in o.material_slots if s.material) + ' ' + (o.parent.name if o.parent else '')
    if opt.get('only') and not re.search(opt['only'], label, re.I) or opt.get('skip') and re.search(opt['skip'], label, re.I): continue
    e = o.evaluated_get(dep); m = e.to_mesh()
    if not m or not len(m.polygons): continue
    m.calc_loop_triangles(); M = np.array(e.matrix_world); n = len(m.vertices)
    v = np.empty(n * 3); m.vertices.foreach_get('co', v); v = v.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
    k = len(m.loop_triangles); t = np.empty(k * 3, int); m.loop_triangles.foreach_get('vertices', t); l = np.empty(k * 3, int); m.loop_triangles.foreach_get('loops', l); w = np.empty(k, int); m.loop_triangles.foreach_get('material_index', w)
    uv = np.zeros((len(m.loops), 2))
    if m.uv_layers.active: q = np.empty(len(m.loops) * 2); m.uv_layers.active.data.foreach_get('uv', q); uv = q.reshape(-1, 2)
    info.append((o.name, k, v.min(0).round(2).tolist(), v.max(0).round(2).tolist(), [s.name for s in o.material_slots]))
    V.append(v); T.append(t.reshape(-1, 3) + at); U.append(uv[l].reshape(-1, 3, 2)); slots = max(1, len(o.material_slots)); F.append(np.minimum(w, slots - 1) + len(mats)); at += n
    if out != 'info': mats += [base(s.material) for s in o.material_slots] or [('', np.array((.7, .7, .7)))]
if out == 'info':
    for i in info[:40]: print(i)
    print(len(info), 'parts')
else: np.savez(out, V=np.concatenate(V), T=np.concatenate(T), U=np.concatenate(U), F=np.concatenate(F), files=np.array([m[0] for m in mats]), tints=np.array([m[1] for m in mats]))
