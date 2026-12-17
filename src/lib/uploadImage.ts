import imageCompression from 'browser-image-compression';

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const MAX_VERCEL_SAFE_BYTES = 3.5 * 1024 * 1024;
const MAX_GIF_BYTES = 4.4 * 1024 * 1024;
const MAX_RAW_BYTES = 25 * 1024 * 1024;

export interface UploadImageResult {
  url?: string;
  error?: string;
}

/**
 * Validates, compresses oversized non-GIF images in-browser to stay under
 * Vercel's 4.5 MB payload limit, and uploads to `/api/upload-image`.
 */
export async function uploadArticleImage(file: File): Promise<UploadImageResult> {
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    return { error: 'Format non supporté. Utilisez JPG, PNG, WebP ou GIF.' };
  }

  if (file.size > MAX_RAW_BYTES) {
    return { error: 'Image trop lourde (max 25 Mo).' };
  }

  let fileToUpload: File = file;

  if (file.type === 'image/gif') {
    if (file.size > MAX_GIF_BYTES) {
      return { error: 'GIF trop lourd (max 4,4 Mo).' };
    }
  } else if (file.size > MAX_VERCEL_SAFE_BYTES) {
    try {
      const compressed = await imageCompression(file, {
        maxSizeMB: 3.5,
        maxWidthOrHeight: 2400,
        useWebWorker: true,
        fileType: 'image/webp',
        initialQuality: 0.92,
      });

      const baseName = file.name.replace(/\.[^/.]+$/, '') || 'cover';
      fileToUpload = new File([compressed], `${baseName}.webp`, {
        type: 'image/webp',
      });
    } catch (err) {
      console.error('Erreur compression image:', err);
      return { error: "Impossible de compresser l'image avant l'envoi." };
    }
  }

  try {
    const formData = new FormData();
    formData.append('image', fileToUpload);

    const res = await fetch('/api/upload-image', {
      method: 'POST',
      body: formData,
    });

    const rawText = await res.text();
    let data: { url?: string; error?: string } | null = null;
    try {
      data = rawText ? JSON.parse(rawText) : null;
    } catch {
      // Non-JSON response (e.g. proxy or platform HTML/text error)
    }

    if (!res.ok) {
      if (res.status === 413) {
        return { error: 'Image trop lourde pour le serveur (limite Vercel dépassée).' };
      }
      return { error: data?.error || `Erreur serveur lors de l'upload (HTTP ${res.status}).` };
    }

    if (!data?.url) {
      return { error: data?.error || "Réponse invalide lors de l'upload." };
    }

    return { url: data.url };
  } catch {
    return { error: "Erreur réseau lors de l'upload." };
  }
}
