/**
 * Compresses a finished apartment bake for the site.
 *
 *   node scripts/pack-apartment.mjs <bake dir>
 *
 * Reads apartment.raw.glb, light.json and one PNG per light group from the
 * directory that models-src/apartment/bake.py wrote, and puts the result in
 * public/models/rooms/. The room is not merged further: Blender already joined
 * it into one mesh per behaviour, and the node names are what the site reads.
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, meshopt, textureCompress } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const from = process.argv[2];
if (!from) throw new Error('usage: node scripts/pack-apartment.mjs <bake dir>');
const OUT = join(dirname(fileURLToPath(import.meta.url)), '../public/models/rooms');
const LIGHT = join(OUT, 'apartment');
await mkdir(LIGHT, { recursive: true });
const kb = async (f) => `${((await stat(f)).size / 1024).toFixed(0)} KB`;

await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(join(from, 'apartment.raw.glb'));
await doc.transform(
  dedup(),
  weld(),
  prune({ keepLeaves: true, keepAttributes: true, keepSolidTextures: true }),
  textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 82 }),
  // The lightmap needs more than the default precision: at 12 bits a 2048
  // atlas is accurate to half a texel, which shows as crawling seams.
  meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 15, quantizeTexcoord: 15, quantizeNormal: 8, quantizeColor: 8 })
);
const glb = join(OUT, 'apartment.glb');
await io.write(glb, doc);
let tris = 0;
let prims = 0;
for (const m of doc.getRoot().listMeshes())
  for (const p of m.listPrimitives()) {
    tris += p.getIndices().getCount() / 3;
    prims++;
  }
console.log(`apartment.glb ${await kb(glb)}, ${Math.round(tris)} triangles, ${prims} draw calls`);

const info = JSON.parse(await readFile(join(from, 'light.json'), 'utf8'));
await Promise.all(
  Object.keys(info.groups).map(async (g) => {
    const png = join(from, `${g}.png`);
    const full = join(LIGHT, `${g}.webp`);
    const half = join(LIGHT, `${g}-half.webp`);
    await sharp(png).removeAlpha().webp({ quality: 88, smartSubsample: true, effort: 5 }).toFile(full);
    await sharp(png).removeAlpha().resize(info.half).webp({ quality: 88, smartSubsample: true, effort: 5 }).toFile(half);
    console.log(`${g.padEnd(8)} ${await kb(full)}, half ${await kb(half)}`);
  })
);
await writeFile(join(LIGHT, 'light.json'), JSON.stringify(info) + '\n');
