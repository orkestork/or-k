# Rounds off the KayKit people: welds the faceted parts and subdivides them once, keeping skin weights and texture cells.
# blender -b -P smooth_people.py -- <modelos/personajes> <modelos/personajes/hd>
import bpy, bmesh, sys, re, os
SRC, OUT = sys.argv[sys.argv.index('--') + 1:][:2]
os.makedirs(OUT, exist_ok=True)
for name in ['Knight', 'Mage', 'Barbarian', 'Rogue', 'Rogue_Hooded', 'Heads']:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=f'{SRC}/{name}.glb')
    for a in list(bpy.data.actions): bpy.data.actions.remove(a)
    keep = []
    for o in list(bpy.data.objects):
        if o.type == 'ARMATURE': continue
        skinned = o.type == 'MESH' and any(m.type == 'ARMATURE' for m in o.modifiers)
        if skinned and (name == 'Heads' or re.search(r'(Body|Head|Arm|Leg)', o.name)): keep.append(o)
        else: bpy.data.objects.remove(o, do_unlink=True)
    for o in keep:
        me = o.data; bm = bmesh.new(); bm.from_mesh(me)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0008)
        bmesh.ops.join_triangles(bm, faces=bm.faces, angle_face_threshold=0.5, angle_shape_threshold=0.9, cmp_uvs=False)
        bm.to_mesh(me); bm.free()
        if hasattr(me, 'has_custom_normals') and me.has_custom_normals:
            with bpy.context.temp_override(object=o, active_object=o, mesh=me): bpy.ops.mesh.customdata_custom_splitnormals_clear()
        for p in me.polygons: p.use_smooth = True
        for k in ('sharp_edge', 'sharp_face'):
            if k in me.attributes: me.attributes.remove(me.attributes[k])
        s = o.modifiers.new('round', 'SUBSURF'); s.levels = s.render_levels = 1; s.uv_smooth = 'NONE'; s.boundary_smooth = 'PRESERVE_CORNERS'
        bpy.context.view_layer.objects.active = o
        while o.modifiers[0].name != 'round': bpy.ops.object.modifier_move_up(modifier='round')
        bpy.ops.object.modifier_apply(modifier='round')
        print('PART', name, o.name, len(o.data.vertices))
    bpy.ops.export_scene.gltf(filepath=f'{OUT}/{name}.glb', export_format='GLB', export_animations=False, export_image_format='AUTO' if name == 'Heads' else 'NONE', export_materials='EXPORT' if name == 'Heads' else 'NONE', export_all_influences=False, export_yup=True)
