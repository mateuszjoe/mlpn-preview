import { memberClient, MEMBER_AVATAR_BUCKET } from './memberAuth';
import { isMemberAvatarPath } from './memberProfile';

export { MEMBER_AVATAR_BUCKET } from './memberAuth';
export const MEMBER_AVATAR_MAX_INPUT_BYTES = 10 * 1024 * 1024;
export const MEMBER_AVATAR_MAX_OUTPUT_BYTES = 64 * 1024;
const INPUT_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const preparedBlobs = new WeakSet();
const invalidImage = () => new Error('Nie udało się odczytać zdjęcia. Wybierz poprawny plik JPG, PNG lub WebP.');

async function imageBytes(file) {
  const part = file.slice(0, 12);
  if (part.arrayBuffer) return new Uint8Array(await part.arrayBuffer());
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(invalidImage());
    reader.onload = () => resolve(new Uint8Array(reader.result));
    reader.readAsArrayBuffer(part);
  });
}

async function decodeImage(file) {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    return { image: bitmap, width: bitmap.width, height: bitmap.height, dispose: () => bitmap.close() };
  }
  const url = URL.createObjectURL(file);
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve({ image, width: image.naturalWidth, height: image.naturalHeight, dispose: () => URL.revokeObjectURL(url) });
    image.onerror = () => { URL.revokeObjectURL(url); reject(invalidImage()); };
    image.src = url;
  });
}

export async function prepareMemberAvatar(file) {
  if (!(file instanceof Blob) || !INPUT_TYPES.includes(file.type) || !file.size) throw invalidImage();
  if (file.size > MEMBER_AVATAR_MAX_INPUT_BYTES) throw new Error('Zdjęcie może mieć maksymalnie 10 MB.');
  const bytes = await imageBytes(file);
  const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const png = [137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => bytes[index] === byte);
  const webp = String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP';
  if (!({ 'image/jpeg': jpeg, 'image/png': png, 'image/webp': webp }[file.type])) throw invalidImage();
  let decoded;
  try {
    decoded = await decodeImage(file);
    if (!Number.isFinite(decoded.width) || !Number.isFinite(decoded.height) || decoded.width <= 0 || decoded.height <= 0) throw invalidImage();
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) throw invalidImage();
    const crop = Math.min(decoded.width, decoded.height);
    for (const size of [256, 192, 128]) {
      canvas.width = size; canvas.height = size;
      for (const type of ['image/webp', 'image/jpeg']) {
        context.clearRect(0, 0, size, size);
        if (type === 'image/jpeg') { context.fillStyle = '#fff'; context.fillRect(0, 0, size, size); }
        context.drawImage(decoded.image, (decoded.width - crop) / 2, (decoded.height - crop) / 2, crop, crop, 0, 0, size, size);
        for (const quality of [0.84, 0.72, 0.6, 0.48]) {
          const blob = await new Promise(resolve => canvas.toBlob(resolve, type, quality));
          if (!blob || blob.type !== type) break;
          if (blob.size > 0 && blob.size <= MEMBER_AVATAR_MAX_OUTPUT_BYTES) {
            preparedBlobs.add(blob);
            return { blob, extension: type === 'image/webp' ? 'webp' : 'jpg', width: size, height: size };
          }
        }
      }
    }
    throw new Error('Nie udało się zmniejszyć zdjęcia. Wybierz inne zdjęcie.');
  } catch (error) {
    if (error?.message?.startsWith('Nie udało się')) throw error;
    throw invalidImage();
  } finally { decoded?.dispose(); }
}

function newAvatarId() {
  const secureRandom = globalThis.crypto;
  if (typeof secureRandom?.randomUUID === 'function') return secureRandom.randomUUID();
  if (!secureRandom?.getRandomValues) throw new Error('Nie udało się przygotować zdjęcia. Odśwież stronę i spróbuj ponownie.');
  const bytes = secureRandom.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64; bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export async function uploadMemberAvatar(userId, image) {
  if (!memberClient) throw new Error('Zaloguj się, aby dodać zdjęcie.');
  const path = `${userId}/avatar-${newAvatarId()}.${image?.extension}`;
  if (!isMemberAvatarPath(path, userId) || !preparedBlobs.has(image?.blob) || image.blob.size > MEMBER_AVATAR_MAX_OUTPUT_BYTES
    || image.blob.type !== (image.extension === 'webp' ? 'image/webp' : 'image/jpeg') || image.width !== image.height || ![256, 192, 128].includes(image.width)) {
    throw invalidImage();
  }
  const { error } = await memberClient.storage.from(MEMBER_AVATAR_BUCKET).upload(path, image.blob, {
    cacheControl: '31536000', contentType: image.blob.type, upsert: false,
  });
  if (error) throw new Error('Nie udało się zapisać zdjęcia. Spróbuj ponownie.');
  return { path };
}

export async function deleteMemberAvatar(userId, path) {
  if (!memberClient || !path) return;
  if (!isMemberAvatarPath(path, userId)) throw new Error('Nieprawidłowe zdjęcie profilu.');
  const { error } = await memberClient.storage.from(MEMBER_AVATAR_BUCKET).remove([path]);
  if (error) throw new Error('Nie udało się usunąć poprzedniego zdjęcia.');
}
