import { MAX_UPLOAD_BYTES } from '../../shared/constants';
import { ApiError } from './http';

export type SniffedImage = { contentType: 'image/jpeg' | 'image/png' | 'image/webp'; ext: 'jpg' | 'png' | 'webp' };

/** Detects the real image type from magic bytes; the declared MIME type is never trusted. */
export function sniffImage(bytes: Uint8Array): SniffedImage | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { contentType: 'image/jpeg', ext: 'jpg' };
  }
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length >= 8 && png.every((v, i) => bytes[i] === v)) return { contentType: 'image/png', ext: 'png' };
  const ascii = (start: number, text: string) => [...text].every((ch, i) => bytes[start + i] === ch.charCodeAt(0));
  if (bytes.length >= 12 && ascii(0, 'RIFF') && ascii(8, 'WEBP')) return { contentType: 'image/webp', ext: 'webp' };
  return null;
}

const DECLARED: Record<string, SniffedImage['contentType']> = {
  'image/jpeg': 'image/jpeg',
  'image/jpg': 'image/jpeg',
  'image/png': 'image/png',
  'image/webp': 'image/webp',
};

export interface ValidatedUpload {
  bytes: ArrayBuffer;
  image: SniffedImage;
}

export async function validateImageUpload(file: unknown): Promise<ValidatedUpload> {
  if (!(file instanceof File) || file.size === 0) {
    throw new ApiError(400, 'Vui lòng chọn ảnh minh chứng thanh toán.', 'PROOF_REQUIRED');
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new ApiError(413, 'Ảnh vượt quá dung lượng tối đa 5 MB.', 'FILE_TOO_LARGE');
  }
  const declared = DECLARED[file.type.toLowerCase()];
  if (!declared) throw new ApiError(415, 'Chỉ chấp nhận ảnh JPG, JPEG, PNG hoặc WebP.', 'BAD_FILE_TYPE');
  const bytes = await file.arrayBuffer();
  if (bytes.byteLength > MAX_UPLOAD_BYTES) {
    throw new ApiError(413, 'Ảnh vượt quá dung lượng tối đa 5 MB.', 'FILE_TOO_LARGE');
  }
  const image = sniffImage(new Uint8Array(bytes, 0, Math.min(16, bytes.byteLength)));
  if (!image || image.contentType !== declared) {
    throw new ApiError(415, 'Nội dung tệp không phải là ảnh JPG, PNG hoặc WebP hợp lệ.', 'BAD_FILE_CONTENT');
  }
  return { bytes, image };
}
