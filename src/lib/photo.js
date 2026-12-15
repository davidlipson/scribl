// Photos are shrunk in the browser before they are uploaded, so storage and
// bandwidth go as far as possible. Two recipes:
//
//   avatar  a square, cropped from the middle, 256 x 256. Avatars are never
//           shown larger than about 100 pixels, so this is sharp even on the
//           densest screens. Lands around 10 to 25 KB.
//   post    the whole picture, longest side 1600 pixels at most: enough to
//           fill an open post on a large, sharp screen. Lands around 120 to
//           350 KB, and is squeezed further if it would exceed 400 KB.
//
// Both are saved as WebP where the browser can write it (about a third
// smaller than JPEG at the same quality) and as JPEG otherwise. Drawing to a
// canvas also drops everything hidden inside the original file, such as the
// place it was taken.
const RECIPES = {
  avatar: { side: 256, square: true, quality: 0.82, maxBytes: 60_000 },
  post: { side: 1600, square: false, quality: 0.78, maxBytes: 400_000 },
}
export const PHOTO_TYPES = 'image/jpeg,image/png,image/webp,image/heic,image/heif,image/avif,image/gif'

const encode = (canvas, type, quality) => new Promise((resolve) => canvas.toBlob(resolve, type, quality))

async function load(file) {
  // Turned the right way up when the camera recorded a rotation.
  try { return await createImageBitmap(file, { imageOrientation: 'from-image' }) } catch { /* fall through */ }
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.decoding = 'async'
    img.src = url
    await img.decode()
    return img
  } catch {
    throw new Error('That photo could not be opened. Try a JPEG or PNG.')
  } finally { URL.revokeObjectURL(url) }
}

function draw(source, recipe, side) {
  const sw = source.width || source.naturalWidth, sh = source.height || source.naturalHeight
  const canvas = document.createElement('canvas')
  let sx = 0, sy = 0, cw = sw, ch = sh
  if (recipe.square) { cw = ch = Math.min(sw, sh); sx = (sw - cw) / 2; sy = (sh - ch) / 2 }
  const scale = Math.min(1, side / Math.max(cw, ch)) // never enlarged
  canvas.width = Math.max(1, Math.round(cw * scale))
  canvas.height = Math.max(1, Math.round(ch * scale))
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#fff' // behind any transparency, since JPEG has none
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, sx, sy, cw, ch, 0, 0, canvas.width, canvas.height)
  return canvas
}

// -> { blob, width, height, type, ext, bytes, originalBytes }
export async function preparePhoto(file, kind) {
  const recipe = RECIPES[kind]
  if (!file || !/^image\//.test(file.type || '')) throw new Error('Choose a photo.')
  if (file.size > 40_000_000) throw new Error('That photo is too large. Choose one under 40 MB.')
  const source = await load(file)
  let side = recipe.side, quality = recipe.quality
  let canvas = draw(source, recipe, side)
  // Browsers that cannot write WebP quietly hand back a PNG instead: check, and use JPEG there.
  let type = 'image/webp'
  let blob = await encode(canvas, type, quality)
  if (!blob || blob.type !== 'image/webp') { type = 'image/jpeg'; blob = await encode(canvas, type, quality) }
  if (!blob) throw new Error('That photo could not be prepared. Try another one.')
  // Still heavy (a very detailed picture): lower the quality a little, then the size.
  for (let step = 0; blob.size > recipe.maxBytes && step < 6; step++) {
    if (quality > 0.6) quality -= 0.08
    else { side = Math.round(side * 0.85); canvas = draw(source, recipe, side) }
    blob = await encode(canvas, type, quality)
  }
  source.close?.()
  return { blob, width: canvas.width, height: canvas.height, type, ext: type === 'image/webp' ? 'webp' : 'jpg', bytes: blob.size, originalBytes: file.size }
}
