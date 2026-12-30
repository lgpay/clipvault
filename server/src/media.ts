import sharp from 'sharp';

export async function generateImageThumbnail(
  srcPath: string,
  destPath: string,
): Promise<{ ok: boolean; width?: number; height?: number }> {
  try {
    const img = sharp(srcPath, { failOn: 'none' }).rotate();
    const meta = await img.metadata();
    await img
      .resize({ width: 560, height: 560, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82 })
      .toFile(destPath);
    return {
      ok: true,
      width: meta.width,
      height: meta.height,
    };
  } catch {
    return { ok: false };
  }
}

export function isPreviewableImage(mimeType: string | null | undefined): boolean {
  if (!mimeType) return false;
  const lower = mimeType.toLowerCase();
  return (
    lower === 'image/jpeg' ||
    lower === 'image/png' ||
    lower === 'image/webp' ||
    lower === 'image/gif' ||
    lower === 'image/avif' ||
    lower === 'image/bmp'
  );
}

export function parseDeviceLabel(userAgent?: string, isApi = false): string {
  if (isApi) return 'API';
  if (!userAgent) return 'Web';
  const ua = userAgent;

  let os = 'Desktop';
  if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let browser = '';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';
  else if (/curl\//i.test(ua)) return 'curl';

  return browser ? `${os} · ${browser}` : os;
}
