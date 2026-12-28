// Synthetic, seeded "busy photograph" used only to stress-test logos (explorations and docs previews). It is generated, not a licensed photo.
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function photoSvg(width = 1600, height = 900, seed = 7) {
  const rnd = mulberry32(seed);
  const horizon = Math.round(height * 0.58);
  const parts = [];
  parts.push(`<defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b3a7a"/><stop offset="0.45" stop-color="#c2528f"/><stop offset="0.8" stop-color="#f29a5b"/><stop offset="1" stop-color="#ffd08a"/></linearGradient>
    <linearGradient id="road" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4a3f56"/><stop offset="1" stop-color="#1c1a26"/></linearGradient>
    <filter id="b4" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="4"/></filter>
    <filter id="b9" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="9"/></filter>
    <filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="${seed}" result="n"/><feColorMatrix in="n" type="saturate" values="0"/></filter>
  </defs>`);
  parts.push(`<rect width="${width}" height="${height}" fill="url(#sky)"/>`);
  const tones = ['#5b4a78', '#3f3a63', '#2a2848'];
  tones.forEach((tone, layer) => {
    let x = -20;
    while (x < width) {
      const w = 50 + rnd() * 130;
      const h = (0.18 + rnd() * 0.3) * height * (1 - layer * 0.12) + layer * 40;
      const y = horizon - h;
      parts.push(`<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${(h + 4).toFixed(1)}" fill="${tone}"/>`);
      if (layer > 0) {
        for (let wy = y + 14; wy < horizon - 10; wy += 22) {
          for (let wx = x + 8; wx < x + w - 14; wx += 20) {
            if (rnd() < 0.42) parts.push(`<rect x="${wx.toFixed(1)}" y="${wy.toFixed(1)}" width="9" height="12" fill="${rnd() < 0.8 ? '#ffd27a' : '#fff1c4'}" opacity="${(0.55 + rnd() * 0.45).toFixed(2)}"/>`);
          }
        }
      }
      x += w + rnd() * 6;
    }
  });
  parts.push(`<rect y="${horizon}" width="${width}" height="${height - horizon}" fill="url(#road)"/>`);
  for (let i = 0; i < 70; i++) {
    const x = rnd() * width;
    const y = horizon + 6 + rnd() * (height - horizon);
    parts.push(`<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${(10 + rnd() * 70).toFixed(1)}" height="${(2 + rnd() * 5).toFixed(1)}" fill="${rnd() < 0.5 ? '#ffb86b' : '#ff6f91'}" opacity="${(0.25 + rnd() * 0.5).toFixed(2)}"/>`);
  }
  const hues = ['#ffd27a', '#ff7aa8', '#7ad7ff', '#b8f36b', '#ffffff', '#ff9a5a'];
  for (let i = 0; i < 46; i++) {
    const r = 10 + rnd() * 38;
    parts.push(`<circle cx="${(rnd() * width).toFixed(1)}" cy="${(rnd() * height * 0.9).toFixed(1)}" r="${r.toFixed(1)}" fill="${hues[Math.floor(rnd() * hues.length)]}" opacity="${(0.25 + rnd() * 0.5).toFixed(2)}" filter="url(#${rnd() < 0.5 ? 'b4' : 'b9'})"/>`);
  }
  parts.push(`<rect width="${width}" height="${height}" filter="url(#grain)" opacity="0.22"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${parts.join('')}</svg>`;
}
