// `npm run music:room`: copies what scripts/turntable/export_web.py wrote into
// music-3d/web/ to src/assets/music/room/, the baked textures as WebP. The page
// imports them with ?url, so they end up hashed in /_astro/ (long cache, no worker).
import { copyFileSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { Accessor, NodeIO, PropertyType } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRMeshQuantization } from '@gltf-transform/extensions';
import { dedup, prune, quantize, weld } from '@gltf-transform/functions';

// `npm run tv:room` passes the TV room's folders and poster render
const [SRC = 'music-3d/web', DEST = 'src/assets/music/room', POSTER = 'music-3d/renders/room-room.png'] = process.argv.slice(2);
mkdirSync(DEST, { recursive: true });

/**
 * Smaller model without a decoder (the CSP allows no WebAssembly): normals as
 * 8-bit integers (KHR_mesh_quantization, three reads it as it is). Positions stay
 * float, so no node gets a dequantizing scale (the page moves the platter, arm,
 * record and sleeves by their own transforms). UVs: gltf-transform's quantize
 * would need a texture transform on the material (the page replaces every
 * material), so only sets already inside 0..1 become 16 bit, below.
 * prune keeps the attributes: the file has no textures, so it would drop the UVs.
 */
async function slimGlb(from, to) {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const doc = await io.read(from);
  await doc.transform(dedup({ propertyTypes: [PropertyType.ACCESSOR, PropertyType.MESH] }), weld(), prune({ keepLeaves: true, keepAttributes: true }), quantize({ pattern: /^NORMAL$/, quantizeNormal: 8 }));
  // UVs inside 0..1 (the bakes, the covers) fit a normalized uint16 as they are: no transform needed
  let packed = 0;
  const seen = new Set();
  for (const mesh of doc.getRoot().listMeshes())
    for (const prim of mesh.listPrimitives()) {
      const uv = prim.getAttribute('TEXCOORD_0');
      if (!uv || seen.has(uv) || uv.getComponentType() !== Accessor.ComponentType.FLOAT) continue;
      seen.add(uv);
      const a = uv.getArray();
      if (a.some((v) => v < 0 || v > 1)) continue;
      uv.setArray(Uint16Array.from(a, (v) => Math.round(v * 65535))).setNormalized(true);
      packed++;
    }
  if (packed) doc.createExtension(KHRMeshQuantization).setRequired(true);
  console.log(`room.glb: ${packed} of ${seen.size} UV sets as 16 bit`);
  await io.write(to, doc);
}

let total = 0;
for (const name of readdirSync(SRC).sort()) {
  const from = join(SRC, name);
  let to;
  if (name.endsWith('.png')) {
    to = join(DEST, name.replace(/\.png$/, '.webp'));
    // the bakes are smooth light; 82 keeps the wood grain without banding
    await sharp(from).webp({ quality: 82, effort: 6, smartSubsample: true }).toFile(to);
  } else if (name.endsWith('.glb')) {
    to = join(DEST, name);
    await slimGlb(from, to);
  } else if (name.endsWith('.hdr')) {
    to = join(DEST, name);
    copyFileSync(from, to);
  } else continue;
  const kb = statSync(to).size / 1024;
  total += kb;
  console.log(`${to.padEnd(40)} ${kb.toFixed(0).padStart(6)} KB`);
}
// the poster in front of the canvas: the Cycles render of the same shot (build_room.py, shot("room"); the TV: build_tv_room.py, shot("main")),
// as 8-bit PNG (Blender writes 16 bit, three times the size; the page gets WebP from it anyway)
await sharp(POSTER).toColourspace('srgb').png({ compressionLevel: 9 }).toFile(join(DEST, 'poster.png'));
console.log(`${'total'.padEnd(40)} ${(total / 1024).toFixed(2).padStart(6)} MB`);
