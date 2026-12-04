import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "../supabaseClient";

export const BUCKET_SIZES = [100, 120, 150, 200, 300, 450];

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

const emptyForm = { tx_date: todayStr(), customer_id: "", size_liters: 100, quantity: "1", tx_type: "lend", note: "" };

export default function Buckets() {
  const [customers, setCustomers] = useState([]);
  const [branches, setBranches] = useState([]);
  const [txs, setTxs] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [branchFilter, setBranchFilter] = useState("");
  const [onlyHolding, setOnlyHolding] = useState(true);
  const [historyCustomer, setHistoryCustomer] = useState("");

  async function load() {
    setLoading(true);
    const [{ data: c }, { data: b }, { data: t, error: te }] = await Promise.all([
      supabase.from("customers").select("id,name,branch_id").order("name"),
      supabase.from("branches").select("id,name").order("name"),
      supabase.from("bucket_transactions").select("*, customers(name)").order("tx_date", { ascending: false }).order("created_at", { ascending: false }),
    ]);
    if (te) setError("ยังไม่มีตาราง bucket_transactions — โปรดรันไฟล์ migration_v2_map_prices_buckets.sql ใน Supabase ก่อน");
    setCustomers(c || []);
    setBranches(b || []);
    setTxs(t || []);
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  // ยอดคงค้างต่อร้านต่อขนาด
  const holdings = useMemo(() => {
    const m = {};
    txs.forEach((t) => {
      m[t.customer_id] = m[t.customer_id] || {};
      const sign = t.tx_type === "lend" ? 1 : -1;
      m[t.customer_id][t.size_liters] = (m[t.customer_id][t.size_liters] || 0) + sign * t.quantity;
    });
    return m;
  }, [txs]);

  const rowTotal = (cid) => BUCKET_SIZES.reduce((s, size) => s + (holdings[cid]?.[size] || 0), 0);

  const rows = useMemo(
    () =>
      customers.filter(
        (c) =>
          c.name.toLowerCase().includes(search.toLowerCase()) &&
          (!branchFilter || c.branch_id === branchFilter) &&
          (!onlyHolding || rowTotal(c.id) !== 0)
      ),
    // eslint-disable-next-line
    [customers, search, branchFilter, onlyHolding, holdings]
  );

  const sizeTotals = useMemo(() => {
    const totals = {};
    BUCKET_SIZES.forEach((size) => {
      totals[size] = customers
        .filter((c) => !branchFilter || c.branch_id === branchFilter)
        .reduce((s, c) => s + (holdings[c.id]?.[size] || 0), 0);
    });
    return totals;
  }, [customers, holdings, branchFilter]);
  const grandTotal = BUCKET_SIZES.reduce((s, size) => s + sizeTotals[size], 0);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!form.customer_id) return;
    const qty = parseInt(form.quantity, 10);
    if (!qty || qty <= 0) return;
    if (form.tx_type === "return") {
      const have = holdings[form.customer_id]?.[form.size_liters] || 0;
      if (qty > have && !confirm(`ร้านนี้มีถัง ${form.size_liters} ลิตร คงค้างเพียง ${have} ใบ แต่คุณกำลังบันทึกรับคืน ${qty} ใบ ต้องการบันทึกต่อหรือไม่?`)) return;
    }
    const { error } = await supabase.from("bucket_transactions").insert({
      tx_date: form.tx_date,
      customer_id: form.customer_id,
      size_liters: Number(form.size_liters),
      quantity: qty,
      tx_type: form.tx_type,
      note: form.note,
    });
    if (error) return alert("บันทึกไม่สำเร็จ: " + error.message);
    setForm({ ...emptyForm, tx_date: form.tx_date, tx_type: form.tx_type });
    load();
  }

  async function remove(id) {
    if (!confirm("ยืนยันการลบรายการนี้? (ยอดคงค้างจะถูกคำนวณใหม่)")) return;
    await supabase.from("bucket_transactions").delete().eq("id", id);
    load();
  }

  const history = txs.filter((t) => !historyCustomer || t.customer_id === historyCustomer);
  const branchName = (id) => branches.find((b) => b.id === id)?.name || "-";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-ink-900">ถังน้ำแข็งที่ให้ร้านค้ายืม</h1>
        <p className="text-sm text-ink-700/60">บันทึกการลงถัง/รับคืน แยกตามขนาด ระบบคำนวณยอดคงค้างของแต่ละร้านให้อัตโนมัติ</p>
      </div>
      {error && <div className="card p-3 text-sm text-clay-600">{error}</div>}

      <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-6">
        {BUCKET_SIZES.map((size) => (
          <div key={size} className="card p-4">
            <div className="text-xs text-ink-700/50">ถัง {size} ลิตร</div>
            <div className="text-2xl font-semibold text-ink-900">{sizeTotals[size]}</div>
            <div className="text-[11px] text-ink-700/40">ใบที่อยู่กับร้านค้า</div>
          </div>
        ))}
        <div className="card p-4 bg-frost-50 border-frost-200">
          <div className="text-xs text-frost-600">รวมทุกขนาด</div>
          <div className="text-2xl font-semibold text-frost-600">{grandTotal}</div>
          <div className="text-[11px] text-ink-700/40">ใบ</div>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="card p-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div>
          <label className="field-label">วันที่</label>
          <input type="date" className="input" value={form.tx_date} onChange={(e) => setForm({ ...form, tx_date: e.target.value })} required />
        </div>
        <div className="lg:col-span-2">
          <label className="field-label">ร้านค้า/ลูกค้า *</label>
          <select className="input" value={form.customer_id} onChange={(e) => setForm({ ...form, customer_id: e.target.value })} required>
            <option value="">เลือกร้าน</option>
            {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div>
          <label className="field-label">รายการ</label>
          <select className="input" value={form.tx_type} onChange={(e) => setForm({ ...form, tx_type: e.target.value })}>
            <option value="lend">ลงถัง (ให้ยืม)</option>
            <option value="return">รับถังคืน</option>
          </select>
        </div>
        <div>
          <label className="field-label">ขนาด (ลิตร)</label>
          <select className="input" value={form.size_liters} onChange={(e) => setForm({ ...form, size_liters: Number(e.target.value) })}>
            {BUCKET_SIZES.map((s) => <option key={s} value={s}>{s} ลิตร</option>)}
          </select>
        </div>
        <div>
          <label className="field-label">จำนวน (ใบ)</label>
          <input type="number" min="1" step="1" className="input" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} required />
        </div>
        <div className="sm:col-span-2 lg:col-span-4">
          <label className="field-label">หมายเหตุ</label>
          <input className="input" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
        </div>
        <div className="sm:col-span-1 lg:col-span-2 flex items-end">
          <button className={`btn ${form.tx_type === "lend" ? "btn-primary" : "btn-ghost"}`}>
            {form.tx_type === "lend" ? "+ บันทึกการลงถัง" : "บันทึกรับถังคืน"}
          </button>
        </div>
      </form>

      <div>
        <div className="flex flex-wrap items-end gap-3 mb-2">
          <h2 className="font-medium text-sm text-ink-900 mr-2">ยอดถังคงค้างแยกตามร้าน</h2>
          <input className="input max-w-[220px]" placeholder="ค้นหาร้าน..." value={search} onChange={(e) => setSearch(e.target.value)} />
          <select className="input max-w-[180px]" value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)}>
            <option value="">ทุกสาขา</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={onlyHolding} onChange={(e) => setOnlyHolding(e.target.checked)} /> เฉพาะร้านที่มีถังอยู่
          </label>
        </div>
        <div className="card scrollbox">
          <table className="data-table">
            <thead>
              <tr>
                <th>ร้าน/ลูกค้า</th>
                <th>สาขา</th>
                {BUCKET_SIZES.map((s) => <th key={s} className="text-center">{s} ล.</th>)}
                <th className="text-center">รวม (ใบ)</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {loading && <tr><td colSpan={4 + BUCKET_SIZES.length} className="text-center py-6 text-ink-700/50">กำลังโหลด...</td></tr>}
              {!loading && rows.length === 0 && <tr><td colSpan={4 + BUCKET_SIZES.length} className="text-center py-6 text-ink-700/50">ไม่มีข้อมูล</td></tr>}
              {rows.map((c) => (
                <tr key={c.id}>
                  <td className="font-medium whitespace-nowrap">{c.name}</td>
                  <td className="whitespace-nowrap">{branchName(c.branch_id)}</td>
                  {BUCKET_SIZES.map((s) => {
                    const q = holdings[c.id]?.[s] || 0;
                    return (
                      <td key={s} className={`text-center ${q < 0 ? "text-clay-600 font-semibold" : q === 0 ? "text-ink-700/30" : ""}`}>
                        {q}
                      </td>
                    );
                  })}
                  <td className="text-center font-semibold text-frost-600">{rowTotal(c.id)}</td>
                  <td className="text-right">
                    <button className="btn btn-ghost !px-2 !py-1" onClick={() => setHistoryCustomer(c.id)}>ดูประวัติ</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-[11px] text-ink-700/40 mt-1">ตัวเลขสีส้มติดลบ = บันทึกรับคืนมากกว่าที่ลงไป ควรตรวจสอบประวัติ</p>
      </div>

      <div>
        <div className="flex items-center gap-3 mb-2">
          <h2 className="font-medium text-sm text-ink-900">ประวัติการลงถัง/รับคืน</h2>
          {historyCustomer && (
            <button className="btn btn-ghost !py-1 text-xs" onClick={() => setHistoryCustomer("")}>
              แสดงทุกร้าน ✕
            </button>
          )}
        </div>
        <div className="card scrollbox">
          <table className="data-table">
            <thead>
              <tr>
                <th>วันที่</th>
                <th>ร้าน</th>
                <th>รายการ</th>
                <th>ขนาด</th>
                <th>จำนวน</th>
                <th>หมายเหตุ</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {history.length === 0 && <tr><td colSpan={7} className="text-center py-6 text-ink-700/50">ยังไม่มีรายการ</td></tr>}
              {history.slice(0, 200).map((t) => (
                <tr key={t.id}>
                  <td>{t.tx_date}</td>
                  <td>{t.customers?.name}</td>
                  <td>
                    <span className={`text-xs px-2 py-1 rounded-full ${t.tx_type === "lend" ? "bg-frost-100 text-frost-600" : "bg-clay-500/10 text-clay-600"}`}>
                      {t.tx_type === "lend" ? "ลงถัง" : "รับคืน"}
                    </span>
                  </td>
                  <td>{t.size_liters} ลิตร</td>
                  <td>{t.quantity} ใบ</td>
                  <td className="text-ink-700/60">{t.note}</td>
                  <td className="text-right">
                    <button className="btn btn-danger !px-2 !py-1" onClick={() => remove(t.id)}>ลบ</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
