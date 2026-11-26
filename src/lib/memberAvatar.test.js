import { prepareMemberAvatar, uploadMemberAvatar, deleteMemberAvatar, MEMBER_AVATAR_MAX_OUTPUT_BYTES } from './memberAvatar';
import { memberClient } from './memberAuth';

jest.mock('./memberAuth', () => ({
  MEMBER_AVATAR_BUCKET: 'mlpn-preview-avatars', memberConfig: { url: 'https://members.supabase.co' },
  memberClient: { storage: { from: jest.fn() } },
}));
const userId = 'c942df9f-efc3-4131-bc97-f73acd579d23';
const path = `${userId}/avatar-18b57b84-124d-4fc1-b396-82bf7291dd2c.webp`;
const png = () => new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), 'decoded-by-test'], 'photo.png', { type: 'image/png' });
let bitmap, context, upload, remove;
const originalBitmap = global.createImageBitmap;
const originalCrypto = global.crypto;
beforeEach(() => {
  global.crypto = require('crypto').webcrypto;
  bitmap = { width: 800, height: 400, close: jest.fn() };
  global.createImageBitmap = jest.fn(async () => bitmap);
  context = { clearRect: jest.fn(), fillRect: jest.fn(), drawImage: jest.fn() };
  jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context);
  jest.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (callback, type) { callback(new Blob(['encoded'], { type })); });
  upload = jest.fn(async () => ({ data: {}, error: null })); remove = jest.fn(async () => ({ data: [], error: null }));
  memberClient.storage.from.mockReturnValue({ upload, remove });
});
afterEach(() => { global.createImageBitmap = originalBitmap; global.crypto = originalCrypto; jest.restoreAllMocks(); jest.clearAllMocks(); });

test('the input is decoded, center-cropped and re-encoded as a compact WebP with resources released', async () => {
  const source = png(), image = await prepareMemberAvatar(source);
  expect(image).toEqual(expect.objectContaining({ extension: 'webp', width: 256, height: 256 }));
  expect(image.blob).not.toBe(source); expect(image.blob.type).toBe('image/webp');
  expect(image.blob.size).toBeLessThanOrEqual(MEMBER_AVATAR_MAX_OUTPUT_BYTES);
  expect(context.drawImage).toHaveBeenCalledWith(bitmap, 200, 0, 400, 400, 0, 0, 256, 256);
  expect(bitmap.close).toHaveBeenCalledTimes(1);
});

test('unsupported formats, disguised SVG and oversized images are rejected before decoding', async () => {
  const inputs = [new File(['<svg/>'], 'a.svg', { type: 'image/svg+xml' }), new File(['<svg/>'], 'a.png', { type: 'image/png' }),
    new File(['text'], 'a.txt', { type: 'text/plain' }), new File([], 'empty.png', { type: 'image/png' }),
    new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'large.png', { type: 'image/png' })];
  for (const input of inputs) await expect(prepareMemberAvatar(input)).rejects.toThrow();
  expect(global.createImageBitmap).not.toHaveBeenCalled();
});

test('corrupt raster decoding reports a safe error', async () => {
  global.createImageBitmap.mockRejectedValue(new Error('private decoder message'));
  await expect(prepareMemberAvatar(png())).rejects.toThrow('Nie udało się odczytać zdjęcia');
});

test('an unsupported WebP encoder falls back to JPEG and gives transparent input a white background', async () => {
  HTMLCanvasElement.prototype.toBlob.mockImplementation((callback, type) => callback(new Blob(['encoded'], { type: type === 'image/webp' ? 'image/png' : type })));
  const result = await prepareMemberAvatar(png());
  expect(result.extension).toBe('jpg'); expect(result.blob.type).toBe('image/jpeg');
  expect(context.fillRect).toHaveBeenCalledWith(0, 0, 256, 256); expect(context.fillStyle).toBe('#fff');
});

test('large encodings reduce quality and resolution instead of uploading an oversized file', async () => {
  HTMLCanvasElement.prototype.toBlob.mockImplementation(function (callback, type) {
    callback(new Blob([new Uint8Array(this.width === 256 ? MEMBER_AVATAR_MAX_OUTPUT_BYTES + 1 : 1000)], { type }));
  });
  const result = await prepareMemberAvatar(png());
  expect(result.width).toBe(192); expect(result.height).toBe(192); expect(result.blob.size).toBe(1000);
  expect(HTMLCanvasElement.prototype.toBlob.mock.calls.some(call => call[2] === 0.48)).toBe(true);
});

test('failed encoding releases the decoded bitmap and never uploads', async () => {
  HTMLCanvasElement.prototype.toBlob.mockImplementation(callback => callback(null));
  await expect(prepareMemberAvatar(png())).rejects.toThrow();
  expect(bitmap.close).toHaveBeenCalledTimes(1); expect(upload).not.toHaveBeenCalled();
});

test('upload accepts only prepared images, creates a fresh own-user filename and never overwrites', async () => {
  await expect(uploadMemberAvatar(userId, { blob: png(), extension: 'webp', width: 256, height: 256 })).rejects.toThrow();
  expect(upload).not.toHaveBeenCalled();
  const image = await prepareMemberAvatar(png());
  const first = await uploadMemberAvatar(userId, image), second = await uploadMemberAvatar(userId, image);
  expect(first.path).toMatch(new RegExp(`^${userId}/avatar-[a-f0-9-]{36}\\.webp$`)); expect(first.path).not.toBe(second.path);
  expect(memberClient.storage.from).toHaveBeenCalledWith('mlpn-preview-avatars');
  expect(upload).toHaveBeenCalledWith(first.path, image.blob, { cacheControl: '31536000', contentType: 'image/webp', upsert: false });
});

test('storage failures are propagated and deleting another user path never reaches the network', async () => {
  upload.mockResolvedValue({ error: new Error('RLS details') });
  await expect(uploadMemberAvatar(userId, await prepareMemberAvatar(png()))).rejects.toThrow('Nie udało się zapisać zdjęcia');
  await expect(deleteMemberAvatar('b19bb17c-b92d-447a-9dfb-00cbab1023b4', path)).rejects.toThrow();
  expect(remove).not.toHaveBeenCalled();
  await deleteMemberAvatar(userId, path); expect(remove).toHaveBeenCalledWith([path]);
  remove.mockResolvedValue({ error: new Error('RLS details') });
  await expect(deleteMemberAvatar(userId, path)).rejects.toThrow('Nie udało się usunąć');
});
