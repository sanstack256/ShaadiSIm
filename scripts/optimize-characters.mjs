import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = fileURLToPath(new URL('../src/assets/characters/', import.meta.url));
for (const directory of await readdir(root, { withFileTypes: true })) {
  if (!directory.isDirectory()) continue;
  const folder = join(root, directory.name);
  for (const file of await readdir(folder)) {
    if (!file.endsWith('.png')) continue;
    const output = join(folder, file.replace(/\.png$/, '.webp'));
    let width = 960;
    let size;
    do {
      await sharp(join(folder, file))
        .resize({ width, withoutEnlargement: true })
        .webp({ quality: 82, effort: 6 })
        .toFile(output);
      ({ size } = await stat(output));
      width = Math.floor(width * 0.85);
    } while (size > 120_000);
    console.log(directory.name, file, size);
  }
}
