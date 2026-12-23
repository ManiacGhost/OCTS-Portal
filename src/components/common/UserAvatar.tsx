import React from 'react';
import { UserPersona } from '../../types';

/** A user's photo, or their initial on their avatar colour when they have no photo. */
export const UserAvatar: React.FC<{
  user: Pick<UserPersona, 'name' | 'avatarBg' | 'avatarUrl'>;
  /** Tailwind size and text classes, e.g. "w-8 h-8 text-[13px]" */
  className?: string;
}> = ({ user, className = 'w-8 h-8 text-[13px]' }) =>
  user.avatarUrl ? (
    <img src={user.avatarUrl} alt="" className={`${className} rounded-full object-cover shrink-0 bg-slate-100`} />
  ) : (
    <div aria-hidden className={`${className} rounded-full ${user.avatarBg || 'bg-navy-600'} text-white flex items-center justify-center font-semibold shrink-0`}>
      {(user.name || '?').trim().charAt(0).toUpperCase()}
    </div>
  );

/**
 * Read an image file and return it as a small square JPEG data URL (centre crop), ready to save as a profile photo.
 * Rejects files that are not images, larger than 10 MB, or that the browser cannot read.
 */
export async function toAvatarDataUrl(file: File, size = 256): Promise<string> {
  if (!/^image\/(jpeg|png|webp|gif|bmp|avif)$/i.test(file.type)) throw new Error('Choose a JPEG, PNG, WebP or GIF image.');
  if (file.size > 10 * 1024 * 1024) throw new Error('That image is over 10 MB. Choose a smaller one.');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("That image couldn't be read. Try another one."));
      i.src = url;
    });
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx || !side) throw new Error("That image couldn't be read. Try another one.");
    ctx.fillStyle = '#ffffff'; // transparent PNGs get a white background
    ctx.fillRect(0, 0, size, size);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size);
    return canvas.toDataURL('image/jpeg', 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}
