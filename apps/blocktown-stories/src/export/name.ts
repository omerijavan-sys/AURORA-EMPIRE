/** A name nobody has used before: the title, the size and the moment it was made. */
export function fileName(title: string, width: number, extension: string, now = new Date()): string {
  const slug = title.normalize('NFKD').replace(/[^\w\s-]/g, '').trim().toLowerCase().replace(/[\s_-]+/g, '-').slice(0, 50).replace(/-$/, '') || 'story';
  const two = (n: number) => String(n).padStart(2, '0');
  return `blocktown-${slug}-${width}p-${now.getFullYear()}${two(now.getMonth() + 1)}${two(now.getDate())}-${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}.${extension}`;
}
