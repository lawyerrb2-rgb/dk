import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "../supabaseClient";

export default function CustomerPrices() {
  const [customers, setCustomers] = useState([]);
  const [iceTypes, setIceTypes] = useState([]);
  const [branches, setBranches] = useState([]);
  const [prices, setPrices] = useState({}); // "cid|iid" -> { id, price }
  const [draft, setDraft] = useState({}); // ค่าที่กำลังพิมพ์
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [branchFilter, setBranchFilter] = useState("");
  const [error, setError] = useState("");
  const [savedKey, setSavedKey] = useState("");

  async function load() {
    setLoading(true);
    const [{ data: c }, { data: t }, { data: b }, { data: p, error: pe }] = await Promise.all([
      supabase.from("customers").select("id,name,branch_id").order("name"),
      supabase.from("ice_types").select("id,name,unit,default_price").eq("is_active", true).order("created_at"),
      supabase.from("branches").select("id,name").order("name"),
      supabase.from("customer_prices").select("*"),
    ]);
    if (pe) setError("ยังไม่มีตาราง customer_prices — โปรดรันไฟล์ migration_v2_map_prices_buckets.sql ใน Supabase ก่อน");
    setCustomers(c || []);
    setIceTypes(t || []);
    setBranches(b || []);
    const map = {};
    (p || []).forEach((r) => (map[`${r.customer_id}|${r.ice_type_id}`] = { id: r.id, price: Number(r.price) }));
    setPrices(map);
    setDraft({});
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  async function commit(cid, iid) {
    const key = `${cid}|${iid}`;
    if (!(key in draft)) return;
    const raw = String(draft[key]).trim();
    const existing = prices[key];
    if (raw === "") {
      if (existing) {
        await supabase.from("customer_prices").delete().eq("id", existing.id);
        setPrices((p) => {
          const n = { ...p };
          delete n[key];
          return n;
        });
      }
    } else {
      const price = Number(raw);
      if (Number.isNaN(price) || price < 0) return;
      if (existing && existing.price === price) {
        setDraft(({ [key]: _omit, ...rest }) => rest);
        return;
      }
      const { data, error } = await supabase
        .from("customer_prices")
        .upsert({ customer_id: cid, ice_type_id: iid, price, updated_at: new Date().toISOString() }, { onConflict: "customer_id,ice_type_id" })
        .select()
        .single();
      if (error) return alert("บันทึกไม่สำเร็จ: " + error.message);
      setPrices((p) => ({ ...p, [key]: { id: data.id, price: Number(data.price) } }));
    }
    setDraft(({ [key]: _omit, ...rest }) => rest);
    setSavedKey(key);
    setTimeout(() => setSavedKey(""), 1200);
  }

  const filtered = useMemo(
    () =>
      customers.filter(
        (c) => c.name.toLowerCase().includes(search.toLowerCase()) && (!branchFilter || c.branch_id === branchFilter)
      ),
    [customers, search, branchFilter]
  );
  const branchName = (id) => branches.find((b) => b.id === id)?.name || "-";

  const specialCount = (iid) => customers.filter((c) => prices[`${c.id}|${iid}`]).length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-ink-900">ราคาขายแยกตามร้าน</h1>
        <p className="text-sm text-ink-700/60">
          กำหนดราคาน้ำแข็งแต่ละประเภทของแต่ละร้าน (ช่องว่าง = ใช้ราคามาตรฐาน) เมื่อบันทึกการขาย ระบบจะดึงราคาของร้านนั้นมาใส่ให้อัตโนมัติ
        </p>
      </div>
      {error && <div className="card p-3 text-sm text-clay-600">{error}</div>}

      <div className="flex flex-wrap gap-3 items-end">
        <input className="input max-w-xs" placeholder="ค้นหาชื่อร้าน..." value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className="input max-w-[200px]" value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)}>
          <option value="">ทุกสาขา</option>
          {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        <div className="text-xs text-ink-700/60 flex gap-3 ml-auto">
          <span><span className="inline-block w-2.5 h-2.5 rounded-sm bg-frost-200 mr-1" />ต่ำกว่ามาตรฐาน</span>
          <span><span className="inline-block w-2.5 h-2.5 rounded-sm bg-clay-500/30 mr-1" />สูงกว่ามาตรฐาน</span>
        </div>
      </div>

      <div className="card scrollbox">
        <table className="data-table">
          <thead>
            <tr>
              <th>ร้าน/ลูกค้า</th>
              <th>สาขา</th>
              {iceTypes.map((t) => (
                <th key={t.id} className="text-center">
                  <div>{t.name}</div>
                  <div className="text-[11px] font-normal text-ink-700/50">
                    มาตรฐาน {Number(t.default_price).toLocaleString()} / {t.unit} · ราคาพิเศษ {specialCount(t.id)} ร้าน
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={2 + iceTypes.length} className="text-center py-6 text-ink-700/50">กำลังโหลด...</td></tr>}
            {!loading && filtered.length === 0 && <tr><td colSpan={2 + iceTypes.length} className="text-center py-6 text-ink-700/50">ไม่พบร้านค้า</td></tr>}
            {filtered.map((c) => (
              <tr key={c.id}>
                <td className="font-medium whitespace-nowrap">{c.name}</td>
                <td className="whitespace-nowrap">{branchName(c.branch_id)}</td>
                {iceTypes.map((t) => {
                  const key = `${c.id}|${t.id}`;
                  const current = prices[key]?.price;
                  const val = key in draft ? draft[key] : current ?? "";
                  const def = Number(t.default_price);
                  const bg = current === undefined ? "" : current < def ? "bg-frost-100" : current > def ? "bg-clay-500/20" : "";
                  return (
                    <td key={t.id} className="text-center">
                      <input
                        type="number"
                        step="0.01"
                        className={`input !w-24 text-center ${bg} ${savedKey === key ? "!border-frost-500" : ""}`}
                        placeholder={String(def)}
                        value={val}
                        onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))}
                        onBlur={() => commit(c.id, t.id)}
                        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-ink-700/50">พิมพ์ราคาแล้วกด Enter หรือคลิกที่อื่นเพื่อบันทึกอัตโนมัติ · ลบตัวเลขออกเพื่อกลับไปใช้ราคามาตรฐาน</p>
    </div>
  );
}
