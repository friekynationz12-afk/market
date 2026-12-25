/**
 * Client-side image compression helper for product photos, shop branding, and reviews.
 * Produces clean, lightweight JPEG data URLs safe for Firestore document storage.
 */
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const MAX_INPUT_BYTES = 12 * 1024 * 1024; // 12 MB raw camera photo cap

export interface CompressOptions {
  maxDimension?: number;
  quality?: number;
  maxDataUrlLength?: number;
}

export function isValidImageSrc(src: string | undefined | null): src is string {
  if (!src || typeof src !== 'string') return false;
  return (
    src.startsWith('data:image/jpeg;base64,') ||
    src.startsWith('data:image/jpg;base64,') ||
    src.startsWith('data:image/png;base64,') ||
    src.startsWith('data:image/webp;base64,') ||
    src.startsWith('https://')
  );
}

export function compressImageFile(
  file: File,
  options: CompressOptions = {},
): Promise<string> {
  const {
    maxDimension = 720,
    quality = 0.72,
    maxDataUrlLength = 260000,
  } = options;

  if (!ALLOWED_TYPES.has(file.type)) {
    return Promise.reject(new Error('Please select a JPG, PNG, or WebP image file.'));
  }
  if (file.size > MAX_INPUT_BYTES) {
    return Promise.reject(new Error('Image file is too large (max 12 MB).'));
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('The selected file is not a valid image.'));
      img.onload = () => {
        try {
          let width = img.naturalWidth || img.width;
          let height = img.naturalHeight || img.height;
          if (width <= 0 || height <= 0) {
            reject(new Error('Invalid image dimensions.'));
            return;
          }

          let targetDim = maxDimension;
          let currentQuality = quality;
          let dataUrl = '';

          // Progressively downscale/recompress if needed to stay safely inside Firestore limits
          for (let attempt = 0; attempt < 4; attempt++) {
            const scale = Math.min(1, targetDim / Math.max(width, height));
            const canvasW = Math.max(1, Math.round(width * scale));
            const canvasH = Math.max(1, Math.round(height * scale));
            const canvas = document.createElement('canvas');
            canvas.width = canvasW;
            canvas.height = canvasH;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              reject(new Error('Unable to process image in this browser.'));
              return;
            }
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvasW, canvasH);
            ctx.drawImage(img, 0, 0, canvasW, canvasH);
            dataUrl = canvas.toDataURL('image/jpeg', currentQuality);
            if (dataUrl.length <= maxDataUrlLength) {
              resolve(dataUrl);
              return;
            }
            targetDim = Math.round(targetDim * 0.78);
            currentQuality = Math.max(0.45, currentQuality - 0.1);
          }

          if (dataUrl.length <= 340000) {
            resolve(dataUrl);
          } else {
            reject(new Error('Photo is still too large after compression. Try a simpler photo.'));
          }
        } catch {
          reject(new Error('Failed to optimize the selected image.'));
        }
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}
