import React, { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { parseLatLng, hasCoords } from "../utils/geo";

export const pinIcon = (color = "#127D93", label = "") =>
  L.divIcon({
    className: "",
    html: `<div style="width:26px;height:26px;border-radius:50% 50% 50% 0;background:${color};transform:rotate(-45deg);border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4);display:flex;align-items:center;justify-content:center"><span style="transform:rotate(45deg);color:#fff;font-size:11px;font-weight:600">${label}</span></div>`,
    iconSize: [26, 26],
    iconAnchor: [13, 26],
    popupAnchor: [0, -24],
  });

export const TILE_URL = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
export const TILE_ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

function PickerModal({ initial, onSelect, onClose }) {
  const mapEl = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const [point, setPoint] = useState(initial);

  useEffect(() => {
    const has = hasCoords(initial);
    const map = L.map(mapEl.current).setView(has ? [Number(initial.lat), Number(initial.lng)] : [13.7563, 100.5018], has ? 16 : 7);
    L.tileLayer(TILE_URL, { attribution: TILE_ATTR, maxZoom: 19 }).addTo(map);
    mapRef.current = map;

    function place(lat, lng) {
      if (markerRef.current) markerRef.current.setLatLng([lat, lng]);
      else markerRef.current = L.marker([lat, lng], { icon: pinIcon() }).addTo(map);
      setPoint({ lat, lng });
    }
    if (has) place(Number(initial.lat), Number(initial.lng));
    map.on("click", (e) => place(e.latlng.lat, e.latlng.lng));

    if (!has && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition((pos) => map.setView([pos.coords.latitude, pos.coords.longitude], 14), () => {}, { timeout: 4000 });
    }
    return () => map.remove();
    // eslint-disable-next-line
  }, []);

  return (
    <div className="fixed inset-0 bg-black/50 z-[2000] flex items-center justify-center p-4">
      <div className="card w-full max-w-2xl p-4">
        <div className="flex items-center justify-between mb-2">
          <h3 className="font-semibold text-ink-900">คลิกบนแผนที่เพื่อปักหมุด</h3>
          <button onClick={onClose} className="text-ink-700/50 hover:text-ink-900">✕</button>
        </div>
        <div ref={mapEl} style={{ height: 380, borderRadius: 8 }} />
        <div className="flex items-center justify-between mt-3 gap-2">
          <span className="text-sm text-ink-700/70">
            {point && hasCoords(point) ? `${Number(point.lat).toFixed(6)}, ${Number(point.lng).toFixed(6)}` : "ยังไม่ได้เลือกตำแหน่ง"}
          </span>
          <div className="flex gap-2">
            <button className="btn btn-ghost" onClick={onClose}>ยกเลิก</button>
            <button className="btn btn-primary" disabled={!point || !hasCoords(point)} onClick={() => onSelect(point)}>ใช้ตำแหน่งนี้</button>
          </div>
        </div>
      </div>
    </div>
  );
}

// value: { lat, lng } (string หรือ number) / onChange({lat, lng})
export default function LocationField({ value, onChange }) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [paste, setPaste] = useState("");
  const [msg, setMsg] = useState("");

  function set(lat, lng) {
    onChange({ lat: Number(lat).toFixed(7), lng: Number(lng).toFixed(7) });
  }

  function handlePaste(text) {
    setPaste(text);
    const p = parseLatLng(text);
    if (p) {
      set(p.lat, p.lng);
      setMsg("อ่านพิกัดได้แล้ว ✓");
    } else {
      setMsg(text ? "อ่านพิกัดไม่ได้ (ลิงก์ย่อ maps.app.goo.gl อ่านไม่ได้ ให้เปิดลิงก์แล้วคัดลอก URL เต็ม หรือพิมพ์ lat, lng)" : "");
    }
  }

  function useMyLocation() {
    if (!navigator.geolocation) return setMsg("เบราว์เซอร์นี้ไม่รองรับการระบุตำแหน่ง");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        set(pos.coords.latitude, pos.coords.longitude);
        setMsg("ใช้ตำแหน่งปัจจุบันแล้ว ✓");
      },
      () => setMsg("ไม่สามารถอ่านตำแหน่งได้ (ตรวจสอบสิทธิ์ตำแหน่งของเบราว์เซอร์)")
    );
  }

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="field-label">ละติจูด (Lat)</label>
          <input className="input" value={value.lat ?? ""} onChange={(e) => onChange({ ...value, lat: e.target.value })} placeholder="13.7563" />
        </div>
        <div>
          <label className="field-label">ลองจิจูด (Lng)</label>
          <input className="input" value={value.lng ?? ""} onChange={(e) => onChange({ ...value, lng: e.target.value })} placeholder="100.5018" />
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-ghost" onClick={() => setPickerOpen(true)}>📍 ปักหมุดบนแผนที่</button>
        <button type="button" className="btn btn-ghost" onClick={useMyLocation}>🎯 ใช้ตำแหน่งปัจจุบัน</button>
        {hasCoords(value) && (
          <button type="button" className="btn btn-ghost" onClick={() => onChange({ lat: "", lng: "" })}>ล้างพิกัด</button>
        )}
      </div>
      <input
        className="input"
        placeholder="วางลิงก์ Google Maps หรือพิกัด เช่น 13.7563, 100.5018"
        value={paste}
        onChange={(e) => handlePaste(e.target.value)}
      />
      {msg && <p className="text-xs text-ink-700/60">{msg}</p>}
      {pickerOpen && (
        <PickerModal
          initial={value}
          onClose={() => setPickerOpen(false)}
          onSelect={(p) => {
            set(p.lat, p.lng);
            setPickerOpen(false);
          }}
        />
      )}
    </div>
  );
}
