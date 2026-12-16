import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import multer from 'multer';

export const UPLOADS_ROOT = path.resolve(process.cwd(), 'data', 'uploads');
const IMAGES_DIR = path.join(UPLOADS_ROOT, 'images');
const VIDEOS_DIR = path.join(UPLOADS_ROOT, 'videos');

export const ALLOWED_IMAGE_MIME = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
export const ALLOWED_VIDEO_MIME = new Set(['video/mp4', 'video/webm', 'video/quicktime']);

export const MAX_IMAGE_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB
export const MAX_VIDEO_SIZE_BYTES = 80 * 1024 * 1024; // 80 MB

export function ensureUploadDirs(): void {
  [UPLOADS_ROOT, IMAGES_DIR, VIDEOS_DIR].forEach((dir) => {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  });
}

ensureUploadDirs();

export function isCloudinaryConfigured(): boolean {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET
  );
}

export const mediaUploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_VIDEO_SIZE_BYTES,
    files: 12,
  },
  fileFilter: (_req, file, cb) => {
    const mime = (file.mimetype || '').toLowerCase();
    if (ALLOWED_IMAGE_MIME.has(mime) || ALLOWED_VIDEO_MIME.has(mime)) {
      cb(null, true);
      return;
    }
    cb(
      new Error(
        `Unsupported file type (${mime || 'unknown'}). Allowed images: JPG, JPEG, PNG, WEBP. Allowed videos: MP4, WEBM, MOV.`
      )
    );
  },
});

export interface SavedMediaResult {
  id: string;
  filename: string;
  originalName: string;
  mimeType: string;
  mediaType: 'image' | 'video';
  size: number;
  url: string;
  thumbnailUrl?: string;
  storageProvider: 'local' | 'cloudinary';
}

function getSafeExtension(file: Express.Multer.File): string {
  const mime = file.mimetype.toLowerCase();
  if (mime === 'image/jpeg' || mime === 'image/jpg') return '.jpg';
  if (mime === 'image/png') return '.png';
  if (mime === 'image/webp') return '.webp';
  if (mime === 'video/mp4') return '.mp4';
  if (mime === 'video/webm') return '.webm';
  if (mime === 'video/quicktime') return '.mov';
  const ext = path.extname(file.originalname || '').toLowerCase();
  return ext || '.bin';
}

async function uploadToCloudinary(
  file: Express.Multer.File,
  mediaType: 'image' | 'video'
): Promise<{ url: string; thumbnailUrl?: string; publicId: string }> {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME!;
  const apiKey = process.env.CLOUDINARY_API_KEY!;
  const apiSecret = process.env.CLOUDINARY_API_SECRET!;

  const timestamp = Math.floor(Date.now() / 1000);
  const folder = `savoru/${mediaType}s`;
  const signString = `folder=${folder}&timestamp=${timestamp}${apiSecret}`;
  const signature = crypto.createHash('sha1').update(signString).digest('hex');

  const form = new FormData();
  const blob = new Blob([new Uint8Array(file.buffer)], { type: file.mimetype });
  form.append('file', blob, file.originalname || `upload${getSafeExtension(file)}`);
  form.append('api_key', apiKey);
  form.append('timestamp', String(timestamp));
  form.append('folder', folder);
  form.append('signature', signature);

  const endpoint = `https://api.cloudinary.com/v1_1/${cloudName}/${mediaType}/upload`;
  const response = await fetch(endpoint, { method: 'POST', body: form });
  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Cloudinary upload failed: ${errText}`);
  }
  const json: any = await response.json();
  const url = json.secure_url || json.url;
  const thumbnailUrl =
    mediaType === 'video' && json.public_id
      ? `https://res.cloudinary.com/${cloudName}/video/upload/so_0,w_640,c_fill/${json.public_id}.jpg`
      : url;

  return { url, thumbnailUrl, publicId: json.public_id };
}

export async function saveUploadedMedia(
  file: Express.Multer.File
): Promise<SavedMediaResult> {
  const mime = file.mimetype.toLowerCase();
  const isImage = ALLOWED_IMAGE_MIME.has(mime);
  const isVideo = ALLOWED_VIDEO_MIME.has(mime);

  if (!isImage && !isVideo) {
    throw new Error('Unsupported media format.');
  }

  if (isImage && file.size > MAX_IMAGE_SIZE_BYTES) {
    throw new Error('Image size exceeds the 10 MB limit.');
  }

  if (isVideo && file.size > MAX_VIDEO_SIZE_BYTES) {
    throw new Error('Video size exceeds the 50 MB limit.');
  }

  const mediaType: 'image' | 'video' = isVideo ? 'video' : 'image';
  const id = `media-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const ext = getSafeExtension(file);
  const filename = `${id}${ext}`;

  if (isCloudinaryConfigured()) {
    try {
      const cloud = await uploadToCloudinary(file, mediaType);
      return {
        id,
        filename,
        originalName: file.originalname || filename,
        mimeType: mime,
        mediaType,
        size: file.size,
        url: cloud.url,
        thumbnailUrl: cloud.thumbnailUrl,
        storageProvider: 'cloudinary',
      };
    } catch (err) {
      console.warn('Cloudinary upload failed, falling back to local persistent storage:', err);
    }
  }

  ensureUploadDirs();
  const targetDir = mediaType === 'video' ? VIDEOS_DIR : IMAGES_DIR;
  const subFolder = mediaType === 'video' ? 'videos' : 'images';
  const targetPath = path.join(targetDir, filename);

  fs.writeFileSync(targetPath, file.buffer);

  return {
    id,
    filename,
    originalName: file.originalname || filename,
    mimeType: mime,
    mediaType,
    size: file.size,
    url: `/uploads/${subFolder}/${filename}`,
    thumbnailUrl: mediaType === 'image' ? `/uploads/${subFolder}/${filename}` : undefined,
    storageProvider: 'local',
  };
}

export function deleteStoredMedia(url?: string): void {
  if (!url || !url.startsWith('/uploads/')) return;
  try {
    const rel = url.replace(/^\/uploads\//, '');
    const fullPath = path.resolve(UPLOADS_ROOT, rel);
    if (!fullPath.startsWith(UPLOADS_ROOT)) return;
    if (fs.existsSync(fullPath)) {
      fs.unlinkSync(fullPath);
    }
  } catch {
    // ignore cleanup error
  }
}
