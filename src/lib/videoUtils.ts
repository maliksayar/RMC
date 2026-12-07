export type VideoPlatform =
  | 'youtube'
  | 'vimeo'
  | 'gdrive'
  | 'loom'
  | 'cloudinary'
  | 'embed'
  | 'direct'
  | 'none';

export interface ParsedVideoSource {
  kind: 'iframe' | 'video' | 'none';
  platform: VideoPlatform;
  playUrl: string;
  thumbnailUrl?: string;
  label: string;
}

export const DEFAULT_VIDEO_THUMBNAIL =
  'https://images.unsplash.com/photo-1506126613408-eca07ce68773?auto=format&fit=crop&w=800&q=80';

export const DEFAULT_EDU_THUMBNAIL =
  'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=800&q=80';

/**
 * Ensures user-entered links without an explicit scheme get `https://`
 */
export const normalizeVideoUrl = (raw?: string): string => {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (/^(https?:\/\/|blob:|data:|\/)/i.test(trimmed)) {
    return trimmed;
  }
  return `https://${trimmed}`;
};

export const isValidVideoUrl = (raw?: string): boolean => {
  const normalized = normalizeVideoUrl(raw);
  if (!normalized) return false;
  if (normalized.startsWith('blob:') || normalized.startsWith('/')) return true;
  try {
    const parsed = new URL(normalized);
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.hostname.includes('.');
  } catch {
    return false;
  }
};

export const parseVideoSource = (raw?: string): ParsedVideoSource => {
  const normalized = normalizeVideoUrl(raw);
  if (!normalized) {
    return { kind: 'none', platform: 'none', playUrl: '', label: 'Interactive Session' };
  }

  if (normalized.startsWith('blob:') || normalized.startsWith('/')) {
    return {
      kind: 'video',
      platform: 'direct',
      playUrl: normalized,
      label: 'Uploaded Video'
    };
  }

  try {
    const parsed = new URL(normalized);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
    const parts = parsed.pathname.split('/').filter(Boolean);

    // 1. YouTube
    let ytId: string | null = null;
    if (host === 'youtu.be') {
      ytId = parts[0] || null;
    } else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      if (parsed.pathname === '/watch') {
        ytId = parsed.searchParams.get('v');
      } else if (['shorts', 'embed', 'live', 'v'].includes(parts[0] || '')) {
        ytId = parts[1] || null;
      }
    }

    if (ytId) {
      return {
        kind: 'iframe',
        platform: 'youtube',
        playUrl: `https://www.youtube.com/embed/${ytId}?rel=0&autoplay=1`,
        thumbnailUrl: `https://img.youtube.com/vi/${ytId}/hqdefault.jpg`,
        label: 'YouTube Video'
      };
    }

    // 2. Vimeo
    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      const numericId = [...parts].reverse().find((seg) => /^\d+$/.test(seg));
      if (numericId) {
        return {
          kind: 'iframe',
          platform: 'vimeo',
          playUrl: `https://player.vimeo.com/video/${numericId}?autoplay=1`,
          label: 'Vimeo Video'
        };
      }
    }

    // 3. Google Drive
    if (host === 'drive.google.com') {
      const dIndex = parts.indexOf('d');
      const driveId = (dIndex !== -1 ? parts[dIndex + 1] : null) || parsed.searchParams.get('id');
      if (driveId) {
        return {
          kind: 'iframe',
          platform: 'gdrive',
          playUrl: `https://drive.google.com/file/d/${driveId}/preview`,
          label: 'Google Drive Video'
        };
      }
    }

    // 4. Loom
    if (host === 'loom.com' || host.endsWith('.loom.com')) {
      if (['share', 'embed'].includes(parts[0] || '') && parts[1]) {
        return {
          kind: 'iframe',
          platform: 'loom',
          playUrl: `https://www.loom.com/embed/${parts[1]}`,
          label: 'Loom Video'
        };
      }
    }

    // 5. Cloudinary
    if (host.includes('cloudinary.com')) {
      const thumbUrl = normalized.includes('/video/upload/')
        ? normalized
            .replace('/video/upload/', '/video/upload/so_1,w_800,c_fill/')
            .replace(/\.(mp4|mov|webm|mkv|m4v)(\?.*)?$/i, '.jpg')
        : undefined;
      return {
        kind: 'video',
        platform: 'cloudinary',
        playUrl: normalized,
        thumbnailUrl: thumbUrl,
        label: 'Cloudinary Stream'
      };
    }

    // 6. Dropbox shared link -> convert to raw streamable URL
    if (host === 'dropbox.com') {
      parsed.searchParams.delete('dl');
      parsed.searchParams.set('raw', '1');
      return {
        kind: 'video',
        platform: 'direct',
        playUrl: parsed.toString(),
        label: 'Video Link'
      };
    }

    // 7. Generic Embed URL
    if (parsed.pathname.includes('/embed/') || parsed.pathname.includes('/player/')) {
      return {
        kind: 'iframe',
        platform: 'embed',
        playUrl: normalized,
        label: 'Embedded Video'
      };
    }

    // 8. Direct MP4 / WebM / CDN Video Link
    return {
      kind: 'video',
      platform: 'direct',
      playUrl: normalized,
      label: 'Video Link'
    };
  } catch {
    return {
      kind: 'video',
      platform: 'direct',
      playUrl: normalized,
      label: 'Video Link'
    };
  }
};
