// Video sizes. The short side gets `short` pixels: wide 1080p is 1920x1080,
// a 1080p reel is 1080x1920.
export const FORMATS = { wide: '16:9', youtube: '16:9', reel: '9:16', story: '9:16', tiktok: '9:16', shorts: '9:16', feed: '4:5', portrait: '4:5', square: '1:1' };

const even = (n) => Math.round(n / 2) * 2; // video encoders need even sizes

export function frameSize(format = 'wide', short = 1080, exact) {
  short = even(short);
  if (exact) {
    const m = String(exact).match(/^(\d+)x(\d+)$/i);
    if (!m) throw new Error('Size must look like 1080x1920');
    return [even(+m[1]), even(+m[2])];
  }
  const ratio = FORMATS[format] || format;
  const [rw, rh] = String(ratio).split(':').map(Number);
  if (!rw || !rh) throw new Error(`Unknown format "${format}". Try: ${Object.keys(FORMATS).join(', ')} or a ratio like 4:5`);
  return rw >= rh ? [even((short * rw) / rh), short] : [short, even((short * rh) / rw)];
}
