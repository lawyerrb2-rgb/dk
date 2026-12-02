// แปลงข้อความที่วางมา เช่น "13.7563, 100.5018" หรือลิงก์ Google Maps ให้เป็น {lat, lng}
export function parseLatLng(text) {
  if (!text) return null;
  const t = String(text);
  const patterns = [
    /@(-?\d+\.\d+),\s*(-?\d+\.\d+)/, // https://www.google.com/maps/@13.75,100.50,15z หรือ /place/.../@lat,lng
    /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/, // ลิงก์ที่ปักหมุดของ Google Maps
    /[?&]q=(-?\d+\.\d+),\s*(-?\d+\.\d+)/,
    /(-?\d+\.\d+)\s*[,\s]\s*(-?\d+\.\d+)/, // lat, lng ธรรมดา
  ];
  for (const re of patterns) {
    const m = t.match(re);
    if (m) {
      const lat = parseFloat(m[1]);
      const lng = parseFloat(m[2]);
      if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) return { lat, lng };
    }
  }
  return null;
}

export function hasCoords(o) {
  return o && o.lat !== null && o.lat !== undefined && o.lat !== "" && o.lng !== null && o.lng !== undefined && o.lng !== "";
}

// Convex hull (monotone chain) — ใช้วาดขอบเขตการส่งของแต่ละสาขา
export function convexHull(points) {
  const pts = points.map((p) => [p.lng, p.lat]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (pts.length <= 2) return pts.map(([lng, lat]) => ({ lat, lng }));
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  upper.pop();
  lower.pop();
  return lower.concat(upper).map(([lng, lat]) => ({ lat, lng }));
}

export function haversineKm(a, b) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// ลิงก์เส้นทางขับรถจริงบน Google Maps (รองรับจุดแวะประมาณ 9 จุด)
export function googleDirectionsUrl(origin, stops) {
  if (!stops.length) return null;
  const f = (p) => `${p.lat},${p.lng}`;
  const dest = stops[stops.length - 1];
  const waypoints = stops.slice(0, -1);
  let url = `https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=${f(dest)}`;
  if (origin) url += `&origin=${f(origin)}`;
  if (waypoints.length) url += `&waypoints=${waypoints.map(f).join("%7C")}`;
  return url;
}

// สีประจำสาขา
export const BRANCH_COLORS = ["#127D93", "#E8853A", "#7A4FD0", "#2E9B5B", "#D0483F", "#C99A12", "#3B6FD4", "#B24A9B"];
export function branchColor(index) {
  return BRANCH_COLORS[index % BRANCH_COLORS.length];
}
