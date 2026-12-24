/**
 * Compresses a finished apartment bake for the site.
 *
 *   node scripts/pack-apartment.mjs <bake dir> [model] [light folder]
 *
 * Model and folder are `apartment` unless given; Munich is packed with
 * `munich-baked munich`. Reads <model>.raw.glb, light.json and one PNG per light group from the
 * directory that models-src/apartment/bake.py wrote, and puts the result in
 * public/models/rooms/. The room is not merged further: Blender already joined
 * it into one mesh per behaviour, and the node names are what the site reads.
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, meshopt, textureCompress } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [, , from, model = 'apartment', folder = model] = process.argv;
if (!from) throw new Error('usage: node scripts/pack-apartment.mjs <bake dir> [model] [light folder]');
const OUT = join(dirname(fileURLToPath(import.meta.url)), '../public/models/rooms');
const LIGHT = join(OUT, folder);
await mkdir(LIGHT, { recursive: true });
const kb = async (f) => `${((await stat(f)).size / 1024).toFixed(0)} KB`;

await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(join(from, `${model}.raw.glb`));
await doc.transform(
  dedup(),
  weld(),
  prune({ keepLeaves: true, keepAttributes: true, keepSolidTextures: true }),
  textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 82 }),
  // The lightmap needs more than the default precision: at 12 bits a 3072
  // atlas is off by up to a texel, which shows as crawling seams.
  meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 15, quantizeTexcoord: 15, quantizeNormal: 8, quantizeColor: 8 })
);
const glb = join(OUT, `${model}.glb`);
await io.write(glb, doc);
let tris = 0;
let prims = 0;
for (const m of doc.getRoot().listMeshes())
  for (const p of m.listPrimitives()) {
    tris += p.getIndices().getCount() / 3;
    prims++;
  }
console.log(`${model}.glb ${await kb(glb)}, ${Math.round(tris)} triangles, ${prims} draw calls`);

/**
 * Chrome and Firefox bring 10 bits back to 8 a little too green, by these parts
 * of a step for red, green and blue; Safari does not. This is half way.
 */
const TINT = [0.35, -0.2, 0.4];
/** A PNG in 16 bits a channel, for as many encoders as ask. */
async function widen(png) {
  const { data, info: raw } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const deep = new Uint16Array(data.length);
  for (let i = 0; i < data.length; i++) {
    // Black stays black.
    deep[i] = data[i] && Math.min(65535, Math.round((data[i] + TINT[i % 3]) * 257));
  }
  return () => sharp(deep, { raw: { width: raw.width, height: raw.height, channels: 3 } }).toColourspace('rgb16');
}

const info = JSON.parse(await readFile(join(from, 'light.json'), 'utf8'));
await Promise.all(
  Object.keys(info.groups).map(async (g) => {
    const png = join(from, `${g}.png`);
    // AVIF keeps full colour resolution, which WebP cannot: at the same size it
    // has no coloured blocks in the shade. The WebP is for browsers without it.
    // It holds 10 bits because in 8 a dark wall comes out in visible steps.
    const avif = { quality: 72, bitdepth: 10, chromaSubsampling: '4:4:4', effort: 5 };
    const files = [
      [`${g}.avif`, (i, deep) => deep.avif(avif)],
      [`${g}-half.avif`, (i, deep) => deep.resize(info.half).avif(avif)],
      [`${g}-half.webp`, (i) => i.resize(info.half).webp({ quality: 88, smartSubsample: true, effort: 5 })],
    ];
    const wide = await widen(png);
    for (const [name, make] of files) await make(sharp(png).removeAlpha(), wide()).toFile(join(LIGHT, name));
    await rm(join(LIGHT, `${g}.webp`), { force: true });
    console.log(g.padEnd(8), (await Promise.all(files.map(([name]) => kb(join(LIGHT, name))))).join(', '));
  })
);
await writeFile(join(LIGHT, 'light.json'), JSON.stringify(info) + '\n');
