import React, { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { supabase } from "../supabaseClient";
import { pinIcon, TILE_URL, TILE_ATTR } from "../components/LocationField";
import { convexHull, haversineKm, googleDirectionsUrl, branchColor, hasCoords } from "../utils/geo";

const NO_BRANCH_COLOR = "#7B8A94";
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));

export default function MapPage() {
  const mapEl = useRef(null);
  const mapRef = useRef(null);
  const layers = useRef({});

  const [branches, setBranches] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [txs, setTxs] = useState([]);
  const [loading, setLoading] = useState(true);

  const [branchFilter, setBranchFilter] = useState("");
  const [showZones, setShowZones] = useState(true);
  const [showRadius, setShowRadius] = useState(true);
  const [route, setRoute] = useState([]); // customer ids ตามลำดับการส่ง
  const [originBranch, setOriginBranch] = useState("");

  useEffect(() => {
    async function load() {
      const [{ data: b }, { data: c }, { data: t }] = await Promise.all([
        supabase.from("branches").select("*").order("created_at"),
        supabase.from("customers").select("*").order("name"),
        supabase.from("bucket_transactions").select("customer_id,size_liters,quantity,tx_type"),
      ]);
      setBranches(b || []);
      setCustomers(c || []);
      setTxs(t || []);
      setLoading(false);
    }
    load();
  }, []);

  const colorOf = useMemo(() => {
    const m = {};
    branches.forEach((b, i) => (m[b.id] = branchColor(i)));
    return (id) => m[id] || NO_BRANCH_COLOR;
  }, [branches]);

  const holdings = useMemo(() => {
    const m = {};
    txs.forEach((t) => {
      m[t.customer_id] = m[t.customer_id] || {};
      const sign = t.tx_type === "lend" ? 1 : -1;
      m[t.customer_id][t.size_liters] = (m[t.customer_id][t.size_liters] || 0) + sign * t.quantity;
    });
    return m;
  }, [txs]);

  const visibleCustomers = useMemo(
    () => customers.filter((c) => hasCoords(c) && (!branchFilter || c.branch_id === branchFilter)),
    [customers, branchFilter]
  );
  const missingCoords = customers.filter((c) => !hasCoords(c) && (!branchFilter || c.branch_id === branchFilter)).length;
  const custById = useMemo(() => Object.fromEntries(customers.map((c) => [c.id, c])), [customers]);
  const branchById = useMemo(() => Object.fromEntries(branches.map((b) => [b.id, b])), [branches]);

  // สร้างแผนที่ครั้งเดียว
  useEffect(() => {
    const map = L.map(mapEl.current).setView([13.7563, 100.5018], 7);
    L.tileLayer(TILE_URL, { attribution: TILE_ATTR, maxZoom: 19 }).addTo(map);
    layers.current = {
      zones: L.layerGroup().addTo(map),
      markers: L.layerGroup().addTo(map),
      route: L.layerGroup().addTo(map),
    };
    mapRef.current = map;
    return () => map.remove();
  }, []);

  function holdingText(cid) {
    const h = holdings[cid];
    if (!h) return "ไม่มี";
    const parts = Object.entries(h)
      .filter(([, q]) => q > 0)
      .sort(([a], [b]) => Number(a) - Number(b))
      .map(([size, q]) => `${size}L × ${q}`);
    return parts.length ? parts.join(", ") : "ไม่มี";
  }

  // วาดหมุด + ขอบเขต
  useEffect(() => {
    const map = mapRef.current;
    if (!map || loading) return;
    const { markers, zones } = layers.current;
    markers.clearLayers();
    zones.clearLayers();
    const bounds = [];

    const shownBranches = branches.filter((b) => hasCoords(b) && (!branchFilter || b.id === branchFilter));
    shownBranches.forEach((b) => {
      const color = colorOf(b.id);
      const pos = [Number(b.lat), Number(b.lng)];
      bounds.push(pos);
      L.marker(pos, {
        icon: L.divIcon({
          className: "",
          html: `<div style="background:${color};color:#fff;border:2px solid #fff;border-radius:6px;padding:2px 6px;font-size:12px;font-weight:600;white-space:nowrap;box-shadow:0 1px 4px rgba(0,0,0,.4)">🏢 ${esc(b.name)}</div>`,
          iconAnchor: [20, 14],
        }),
        zIndexOffset: 1000,
      })
        .bindPopup(`<b>สาขา ${esc(b.name)}</b><br/>${esc(b.address)}<br/>${esc(b.phone)}`)
        .addTo(markers);
      if (showRadius && b.delivery_radius_km) {
        L.circle(pos, {
          radius: Number(b.delivery_radius_km) * 1000,
          color,
          weight: 1.5,
          dashArray: "6 6",
          fillOpacity: 0.04,
        })
          .bindTooltip(`รัศมีส่ง ${b.delivery_radius_km} กม. — ${esc(b.name)}`, { sticky: true })
          .addTo(zones);
      }
    });

    visibleCustomers.forEach((c) => {
      const pos = [Number(c.lat), Number(c.lng)];
      bounds.push(pos);
      const br = branchById[c.branch_id];
      const el = document.createElement("div");
      el.style.minWidth = "180px";
      el.innerHTML = `<b>${esc(c.name)}</b><br/>
        <span style="color:#555">สาขา: ${br ? esc(br.name) : "ไม่ระบุ"}</span><br/>
        ${c.phone ? "โทร. " + esc(c.phone) + "<br/>" : ""}
        ${c.address ? esc(c.address) + "<br/>" : ""}
        <span>🪣 ถังที่ยืม: ${holdingText(c.id)}</span><br/>`;
      const btn = document.createElement("button");
      btn.textContent = "+ เพิ่มในเส้นทางส่ง";
      btn.style.cssText = "margin-top:6px;background:#127D93;color:#fff;border-radius:6px;padding:4px 10px;font-size:12px";
      btn.onclick = () => setRoute((r) => (r.includes(c.id) ? r : [...r, c.id]));
      el.appendChild(btn);
      L.marker(pos, { icon: pinIcon(colorOf(c.branch_id)) }).bindPopup(el).bindTooltip(esc(c.name)).addTo(markers);
    });

    if (showZones) {
      const groups = {};
      visibleCustomers.forEach((c) => {
        const key = c.branch_id || "none";
        (groups[key] = groups[key] || []).push({ lat: Number(c.lat), lng: Number(c.lng) });
      });
      Object.entries(groups).forEach(([key, pts]) => {
        const br = branchById[key];
        const all = br && hasCoords(br) ? [...pts, { lat: Number(br.lat), lng: Number(br.lng) }] : pts;
        if (all.length < 3) return;
        const hull = convexHull(all).map((p) => [p.lat, p.lng]);
        const color = colorOf(key === "none" ? null : key);
        L.polygon(hull, { color, weight: 2, fillColor: color, fillOpacity: 0.12 })
          .bindTooltip(`ขอบเขตส่ง: ${br ? esc(br.name) : "ไม่ระบุสาขา"} (${pts.length} ร้าน)`, { sticky: true })
          .addTo(zones);
      });
    }

    if (bounds.length) map.fitBounds(bounds, { padding: [40, 40], maxZoom: 15 });
    // eslint-disable-next-line
  }, [branches, visibleCustomers, branchFilter, showZones, showRadius, loading, holdings]);

  const originPoint = useMemo(() => {
    const b = branchById[originBranch];
    return b && hasCoords(b) ? { lat: Number(b.lat), lng: Number(b.lng) } : null;
  }, [originBranch, branchById]);

  const routeStops = useMemo(
    () => route.map((id) => custById[id]).filter((c) => c && hasCoords(c)).map((c) => ({ id: c.id, name: c.name, lat: Number(c.lat), lng: Number(c.lng) })),
    [route, custById]
  );

  // วาดเส้นทาง
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const g = layers.current.route;
    g.clearLayers();
    const pts = [...(originPoint ? [originPoint] : []), ...routeStops].map((p) => [p.lat, p.lng]);
    if (pts.length >= 2) L.polyline(pts, { color: "#D0483F", weight: 4, opacity: 0.85, dashArray: "2 8" }).addTo(g);
    routeStops.forEach((s, i) => {
      L.marker([s.lat, s.lng], { icon: pinIcon("#D0483F", String(i + 1)), zIndexOffset: 2000 }).addTo(g);
    });
  }, [routeStops, originPoint]);

  const totalKm = useMemo(() => {
    const pts = [...(originPoint ? [originPoint] : []), ...routeStops];
    let d = 0;
    for (let i = 1; i < pts.length; i++) d += haversineKm(pts[i - 1], pts[i]);
    return d;
  }, [routeStops, originPoint]);

  function addAllNearest() {
    const start = originPoint || (branchFilter && branchById[branchFilter] && hasCoords(branchById[branchFilter]) ? { lat: Number(branchById[branchFilter].lat), lng: Number(branchById[branchFilter].lng) } : null);
    const remaining = visibleCustomers.filter((c) => !route.includes(c.id)).map((c) => ({ id: c.id, lat: Number(c.lat), lng: Number(c.lng) }));
    if (!remaining.length) return;
    let cur = start || remaining[0];
    const ordered = [];
    if (!start) {
      ordered.push(remaining.shift().id);
    }
    while (remaining.length) {
      let bi = 0;
      let bd = Infinity;
      remaining.forEach((r, i) => {
        const d = haversineKm(cur, r);
        if (d < bd) {
          bd = d;
          bi = i;
        }
      });
      cur = remaining.splice(bi, 1)[0];
      ordered.push(cur.id);
    }
    setRoute((r) => [...r, ...ordered]);
  }

  function move(i, dir) {
    setRoute((r) => {
      const j = i + dir;
      if (j < 0 || j >= r.length) return r;
      const n = [...r];
      [n[i], n[j]] = [n[j], n[i]];
      return n;
    });
  }

  const gUrl = googleDirectionsUrl(originPoint, routeStops);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-ink-900">แผนที่ร้านค้า & เส้นทางส่ง</h1>
        <p className="text-sm text-ink-700/60">ดูตำแหน่งร้านแยกสีตามสาขา ขอบเขตการส่ง และวางแผนเส้นทางส่งสินค้า</p>
      </div>

      <div className="card p-3 flex flex-wrap items-end gap-4">
        <div>
          <label className="field-label">สาขา</label>
          <select className="input" value={branchFilter} onChange={(e) => { setBranchFilter(e.target.value); if (e.target.value) setOriginBranch(e.target.value); }}>
            <option value="">ทุกสาขา</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={showZones} onChange={(e) => setShowZones(e.target.checked)} /> ขอบเขตส่ง (พื้นที่ครอบคลุมร้านค้า)
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={showRadius} onChange={(e) => setShowRadius(e.target.checked)} /> รัศมีส่งของสาขา
        </label>
        <div className="flex flex-wrap gap-3 text-xs ml-auto">
          {branches.map((b, i) => (
            <span key={b.id} className="flex items-center gap-1">
              <span style={{ background: branchColor(i) }} className="inline-block w-3 h-3 rounded-full" />
              {b.name} ({customers.filter((c) => c.branch_id === b.id && hasCoords(c)).length})
            </span>
          ))}
          <span className="flex items-center gap-1"><span style={{ background: NO_BRANCH_COLOR }} className="inline-block w-3 h-3 rounded-full" />ไม่ระบุสาขา</span>
        </div>
      </div>

      {missingCoords > 0 && (
        <p className="text-xs text-clay-600">มีลูกค้า {missingCoords} ร้านที่ยังไม่ได้ระบุพิกัด (ไปเพิ่มได้ที่หน้า "ลูกค้า/ร้านค้า")</p>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="card p-1">
          <div ref={mapEl} style={{ height: 620, borderRadius: 8 }} />
        </div>

        <div className="card p-4 space-y-3 h-fit">
          <h2 className="font-semibold text-sm text-ink-900">🚚 วางแผนเส้นทางส่ง</h2>
          <div>
            <label className="field-label">จุดเริ่มต้น (สาขา)</label>
            <select className="input" value={originBranch} onChange={(e) => setOriginBranch(e.target.value)}>
              <option value="">— ไม่กำหนด —</option>
              {branches.filter(hasCoords).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </div>
          <p className="text-xs text-ink-700/60">คลิกหมุดร้านบนแผนที่ แล้วกด "+ เพิ่มในเส้นทางส่ง" หรือใช้ปุ่มด้านล่าง</p>
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-ghost !py-1.5 text-xs" onClick={addAllNearest}>เพิ่มทุกร้านที่แสดง (เรียงใกล้สุด)</button>
            <button className="btn btn-danger !py-1.5 text-xs" onClick={() => setRoute([])}>ล้างเส้นทาง</button>
          </div>

          <ol className="space-y-1 max-h-72 overflow-y-auto">
            {routeStops.map((s, i) => (
              <li key={s.id} className="flex items-center gap-2 text-sm border border-ink-800/10 rounded-md px-2 py-1">
                <span className="w-5 h-5 rounded-full bg-[#D0483F] text-white text-[11px] flex items-center justify-center">{i + 1}</span>
                <span className="flex-1 truncate">{s.name}</span>
                <button className="text-ink-700/50 hover:text-ink-900" onClick={() => move(i, -1)}>↑</button>
                <button className="text-ink-700/50 hover:text-ink-900" onClick={() => move(i, 1)}>↓</button>
                <button className="text-clay-600" onClick={() => setRoute((r) => r.filter((id) => id !== s.id))}>✕</button>
              </li>
            ))}
            {routeStops.length === 0 && <li className="text-sm text-ink-700/40 text-center py-3">ยังไม่มีจุดส่ง</li>}
          </ol>

          {routeStops.length > 0 && (
            <div className="text-sm border-t border-ink-800/10 pt-3 space-y-2">
              <div>ระยะทางตรงโดยประมาณ: <b>{totalKm.toFixed(1)} กม.</b></div>
              <p className="text-[11px] text-ink-700/50">เส้นประบนแผนที่คือเส้นตรงตามลำดับจุด ส่วนเส้นทางถนนจริงให้กดเปิดใน Google Maps</p>
              {gUrl && (
                <a href={gUrl} target="_blank" rel="noreferrer" className="btn btn-primary w-full justify-center">
                  เปิดเส้นทางขับรถใน Google Maps
                </a>
              )}
              {routeStops.length > 10 && (
                <p className="text-[11px] text-clay-600">Google Maps รับจุดแวะได้ประมาณ 10 จุดต่อครั้ง ถ้ามากกว่านี้ให้แบ่งเป็นหลายเที่ยว</p>
              )}
            </div>
          )}
        </div>
      </div>
      {loading && <p className="text-sm text-ink-700/50">กำลังโหลดข้อมูล...</p>}
    </div>
  );
}
