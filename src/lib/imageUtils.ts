export const MAX_PRODUCT_IMAGE_LENGTH = 500_000;

const DATA_IMAGE_RE = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;
const HTTP_URL_RE = /^https?:\/\/[^\s]+$/i;

export function normalizeProductImageUrl(raw: unknown): { value: string; error?: string } {
  if (raw === null || raw === undefined) {
    return { value: '' };
  }
  const value = String(raw).trim();
  if (!value) {
    return { value: '' };
  }
  if (value.length > MAX_PRODUCT_IMAGE_LENGTH) {
    return { value: '', error: 'Product image is too large. Please choose a smaller image.' };
  }
  if (DATA_IMAGE_RE.test(value) || HTTP_URL_RE.test(value)) {
    return { value };
  }
  return { value: '', error: 'Product image must be an uploaded image or valid http(s) URL.' };
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Invalid image file.'));
    };
    img.src = objectUrl;
  });
}

function renderResizedDataUrl(img: HTMLImageElement, maxDimension: number, quality: number): string {
  const scale = Math.min(1, maxDimension / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const width = Math.max(1, Math.round((img.naturalWidth || maxDimension) * scale));
  const height = Math.max(1, Math.round((img.naturalHeight || maxDimension) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Image processing is not supported in this browser.');
  }

  ctx.drawImage(img, 0, 0, width, height);
  const webp = canvas.toDataURL('image/webp', quality);
  if (webp.startsWith('data:image/webp')) {
    return webp;
  }

  // Fallback for browsers without WebP encoding: fill white so transparent PNGs don't turn black
  ctx.globalCompositeOperation = 'destination-over';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  return canvas.toDataURL('image/jpeg', quality);
}

/**
 * Resizes and compresses a user-selected image file into a compact data URL
 * suitable for storing alongside product records in SQLite or Supabase.
 */
export async function compressProductImage(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please select a valid image file.');
  }

  const img = await loadImageFromFile(file);
  const primary = renderResizedDataUrl(img, 480, 0.8);
  if (primary.length <= MAX_PRODUCT_IMAGE_LENGTH) {
    return primary;
  }

  const compact = renderResizedDataUrl(img, 320, 0.68);
  if (compact.length <= MAX_PRODUCT_IMAGE_LENGTH) {
    return compact;
  }

  throw new Error('Image is still too large after compression. Please choose a smaller photo.');
}
