import { useEffect, useMemo, useState } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import './MucNuocTable.css'; // dùng chung khung/bảng với các cửa sổ số liệu khác
import './HaiVanHonLa.css';

// Cửa sổ "Hải văn Cảng Hòn La" (trạm Cảng Quảng Trạch 1 — kttvtudong.com).
// Các tab: Gió, Hoa gió, Sóng, Dòng chảy, Tầm nhìn xa, Mực nước biển. Số liệu lấy từ function `kttvtudong`
// (?loai=gio | hoagio | bang | mucnuoc). Trạm không có cảm biến hướng sóng nên không có "hoa sóng":
// cột "Hướng Dir TP" của trang gốc là hướng DÒNG CHẢY (xem tab Dòng chảy).

const TABS = [
  { id: 'gio', nhan: '🌬️ Gió', loai: 'gio' },
  { id: 'hoagio', nhan: '🧭 Hoa gió', loai: 'hoagio' },
  { id: 'song', nhan: '🌊 Sóng', loai: 'bang' },
  { id: 'dongchay', nhan: '↗️ Dòng chảy', loai: 'bang' },
  { id: 'tamnhin', nhan: '👁️ Tầm nhìn xa', loai: 'bang' },
  { id: 'mucnuoc', nhan: '📏 Mực nước biển', loai: 'mucnuoc' },
];
const GIO_CHON = [6, 12, 24];

function formatTime(t) {
  const d = new Date(t + 7 * 3600 * 1000); // dịch sang giờ VN trước khi đọc, tránh hiện giờ UTC
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}
const fmt = (v, n = 1) => (v == null ? '—' : Number(v).toFixed(n).replace('.', ','));

// Cấp gió (thang Beaufort) từ tốc độ m/s — cùng ngưỡng với marker trên bản đồ.
function capGio(v) {
  if (v == null) return null;
  const nguong = [0.3, 1.6, 3.4, 5.5, 8.0, 10.8, 13.9, 17.2, 20.8, 24.5, 28.5, 32.7];
  let c = 0;
  while (c < nguong.length && v >= nguong[c]) c++;
  return c;
}
function mauCap(cap) {
  if (cap == null) return '#9E9E9E';
  if (cap <= 3) return '#1976D2';
  if (cap <= 5) return '#F9A825';
  if (cap <= 7) return '#EF6C00';
  return '#D32F2F';
}
const HUONG_8 = ['Bắc', 'Đông Bắc', 'Đông', 'Đông Nam', 'Nam', 'Tây Nam', 'Tây', 'Tây Bắc'];
function huongText(deg) {
  if (deg == null) return '—';
  return `${HUONG_8[Math.round((((deg % 360) + 360) % 360) / 45) % 8]} (${Math.round(deg)}°)`;
}

// ---------- Tab Gió ----------
function TabGio({ data }) {
  const diem = useMemo(() => [...(data.points || [])].filter((p) => p.v != null).sort((a, b) => a.t - b.t), [data]);
  const chart = useMemo(() => diem.map((p) => ({ time: formatTime(p.t), v: p.v, d: p.d })), [diem]);
  const moiNhat = useMemo(() => [...diem].reverse(), [diem]);
  if (diem.length === 0) return <div className="hvhl-note">Chưa có số liệu gió trong khoảng thời gian này.</div>;
  return (
    <>
      <div className="hvhl-chart">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chart} margin={{ top: 10, right: 20, left: 0, bottom: 40 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.15)" />
            <XAxis dataKey="time" angle={-45} textAnchor="end" height={60} interval="preserveStartEnd" minTickGap={24} tick={{ fontSize: 10, fill: '#fff' }} stroke="rgba(255,255,255,0.4)" />
            <YAxis domain={[0, (max) => Math.max(5, Math.ceil(max))]} tick={{ fontSize: 11, fill: '#fff' }} stroke="rgba(255,255,255,0.4)" tickFormatter={(v) => `${v}`} width={36} label={{ value: 'm/s', position: 'insideTopLeft', fill: '#cfd8e3', fontSize: 10 }} />
            <Tooltip
              contentStyle={{ background: '#0D1B2A', border: '1px solid #1565C0', color: '#fff' }}
              formatter={(v, _n, item) => [`${fmt(v, 2)} m/s – ${huongText(item.payload.d)}`, 'Gió']}
            />
            <Line type="monotone" dataKey="v" stroke="#42A5F5" strokeWidth={2} dot={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="hvhl-table-wrap">
        <table className="mucnuoc-table hvhl-table">
          <thead>
            <tr><th>Thời gian (giờ VN)</th><th>Tốc độ (m/s)</th><th>Cấp gió</th><th>Hướng</th></tr>
          </thead>
          <tbody>
            {moiNhat.map((p) => {
              const cap = capGio(p.v);
              return (
                <tr key={p.t}>
                  <td>{formatTime(p.t)}</td>
                  <td style={{ background: mauCap(cap) }}>{fmt(p.v, 2)}</td>
                  <td>{cap ?? '—'}</td>
                  <td>{huongText(p.d)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

// ---------- Tab Hoa gió ----------
// 16 hướng, N ở trên cùng, quay theo chiều kim đồng hồ; mỗi cánh xếp chồng theo cấp tốc độ.
const MAU_BIN = ['#90CAF9', '#42A5F5', '#26A69A', '#9CCC65', '#FDD835', '#FB8C00', '#D32F2F'];
const GOC_16 = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
const TEN_HUONG_VI = { N: 'Bắc', NNE: 'Bắc Đông Bắc', NE: 'Đông Bắc', ENE: 'Đông Đông Bắc', E: 'Đông', ESE: 'Đông Đông Nam', SE: 'Đông Nam', SSE: 'Nam Đông Nam', S: 'Nam', SSW: 'Nam Tây Nam', SW: 'Tây Nam', WSW: 'Tây Tây Nam', W: 'Tây', WNW: 'Tây Tây Bắc', NW: 'Tây Bắc', NNW: 'Bắc Tây Bắc' };

function toaDo(cx, cy, r, gocDo) { // gocDo: 0 = hướng lên trên, tăng theo chiều kim đồng hồ
  const a = (gocDo * Math.PI) / 180;
  return [cx + r * Math.sin(a), cy - r * Math.cos(a)];
}
function canh(cx, cy, r0, r1, g0, g1) {
  const [x1, y1] = toaDo(cx, cy, r1, g0);
  const [x2, y2] = toaDo(cx, cy, r1, g1);
  const [x3, y3] = toaDo(cx, cy, r0, g1);
  const [x4, y4] = toaDo(cx, cy, r0, g0);
  return `M${x1},${y1} A${r1},${r1} 0 0 1 ${x2},${y2} L${x3},${y3} A${r0},${r0} 0 0 0 ${x4},${y4} Z`;
}

function TabHoaGio({ data }) {
  const { bins = [], rows = [] } = data;
  const theoHuong = useMemo(() => {
    const m = new Map(rows.map((r) => [r.huong, r.v]));
    return GOC_16.map((h) => ({ huong: h, v: m.get(h) || bins.map(() => 0) }));
  }, [rows, bins]);
  const tong = theoHuong.map((r) => r.v.reduce((a, b) => a + b, 0));
  const tongTatCa = tong.reduce((a, b) => a + b, 0);
  const maxTong = Math.max(...tong, 0);
  if (!bins.length || tongTatCa <= 0) return <div className="hvhl-note">Chưa có số liệu hoa gió trong khoảng thời gian này.</div>;

  const buoc = maxTong > 40 ? 20 : maxTong > 20 ? 10 : 5; // khoảng cách vòng tròn (%)
  const rMaxPct = Math.ceil(maxTong / buoc) * buoc;
  const R = 130, cx = 170, cy = 170;
  const rr = (pct) => (pct / rMaxPct) * R;
  const chuDao = tong.indexOf(maxTong);
  const vong = [];
  for (let p = buoc; p <= rMaxPct; p += buoc) vong.push(p);

  return (
    <div className="hvhl-rose-box">
      <svg viewBox="0 0 340 340" className="hvhl-rose" role="img" aria-label="Hoa gió">
        {vong.map((p) => (
          <g key={p}>
            <circle cx={cx} cy={cy} r={rr(p)} fill="none" stroke="rgba(255,255,255,0.25)" strokeDasharray="3 3" />
            <text x={toaDo(cx, cy, rr(p), 11.25)[0]} y={toaDo(cx, cy, rr(p), 11.25)[1]} fontSize="9" fill="#cfd8e3">{p}%</text>
          </g>
        ))}
        {GOC_16.map((h, i) => {
          const [x, y] = toaDo(cx, cy, R, i * 22.5);
          return <line key={h} x1={cx} y1={cy} x2={x} y2={y} stroke="rgba(255,255,255,0.12)" />;
        })}
        {theoHuong.map((r, i) => {
          let cum = 0;
          return r.v.map((val, k) => {
            if (!(val > 0)) return null;
            const r0 = rr(cum);
            cum += val;
            const r1 = rr(cum);
            const g = i * 22.5;
            return <path key={`${r.huong}-${k}`} d={canh(cx, cy, r0, r1, g - 8.5, g + 8.5)} fill={MAU_BIN[k % MAU_BIN.length]} stroke="#0D1B2A" strokeWidth="0.6"><title>{`${r.huong}: ${bins[k]} – ${fmt(val, 2)}%`}</title></path>;
          });
        })}
        {GOC_16.map((h, i) => {
          const [x, y] = toaDo(cx, cy, R + 14, i * 22.5);
          const chinh = i % 4 === 0;
          return <text key={h} x={x} y={y + 3} textAnchor="middle" fontSize={chinh ? 12 : 9} fontWeight={chinh ? 700 : 400} fill="#fff">{h}</text>;
        })}
      </svg>
      <div className="hvhl-rose-info">
        <div className="hvhl-legend">
          {bins.map((b, k) => (
            <span key={b}><i style={{ background: MAU_BIN[k % MAU_BIN.length] }} />{b}</span>
          ))}
        </div>
        <div className="hvhl-note hvhl-note--tight">
          Hướng chủ đạo: <b>{GOC_16[chuDao]}</b> ({TEN_HUONG_VI[GOC_16[chuDao]]}) – {fmt(maxTong, 1)}% số lần đo.
          Độ dài cánh là tần suất (%) theo hướng gió, chia màu theo cấp tốc độ.
        </div>
      </div>
    </div>
  );
}

// ---------- Khung biểu đồ + bảng dùng chung cho Sóng / Dòng chảy / Mực nước biển ----------
// diem: [{ t, ...}] tăng dần theo thời gian; duong: [{ khoa, ten, mau }]; cot: [{ ten, lay(p) -> chữ }]
function BieuDoBang({ diem, duong, donVi, cot, trong }) {
  const chart = useMemo(() => diem.map((p) => ({ ...p, time: formatTime(p.t) })), [diem]);
  const moiNhat = useMemo(() => [...diem].reverse(), [diem]);
  if (diem.length === 0) return <div className="hvhl-note">{trong}</div>;
  return (
    <>
      <div className="hvhl-chart">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chart} margin={{ top: 10, right: 20, left: 0, bottom: 40 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.15)" />
            <XAxis dataKey="time" angle={-45} textAnchor="end" height={60} interval="preserveStartEnd" minTickGap={24} tick={{ fontSize: 10, fill: '#fff' }} stroke="rgba(255,255,255,0.4)" />
            <YAxis domain={['auto', 'auto']} tick={{ fontSize: 11, fill: '#fff' }} stroke="rgba(255,255,255,0.4)" width={42} label={{ value: donVi, position: 'insideTopLeft', fill: '#cfd8e3', fontSize: 10 }} />
            <Tooltip contentStyle={{ background: '#0D1B2A', border: '1px solid #1565C0', color: '#fff' }} formatter={(v, n) => [`${fmt(v, 2)} ${donVi}`, n]} />
            {duong.map((d) => (
              <Line key={d.khoa} type="monotone" dataKey={d.khoa} name={d.ten} stroke={d.mau} strokeWidth={2} dot={false} connectNulls isAnimationActive={false} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="hvhl-table-wrap">
        <table className="mucnuoc-table hvhl-table">
          <thead>
            <tr><th>Thời gian (giờ VN)</th>{cot.map((c) => <th key={c.ten}>{c.ten}</th>)}</tr>
          </thead>
          <tbody>
            {moiNhat.map((p) => (
              <tr key={p.t}>
                <td>{formatTime(p.t)}</td>
                {cot.map((c) => <td key={c.ten}>{c.lay(p)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

const tangDan = (rows, khoa) => [...(rows || [])].filter((p) => p[khoa] != null).sort((a, b) => a.t - b.t);

// Trạng thái biển theo độ cao sóng (thang Douglas) — cùng ngưỡng với popup trên bản đồ.
function trangThaiSong(hs) {
  if (hs == null) return '—';
  if (hs === 0) return 'Biển lặng';
  const ds = [[0.1, 'Lặng sóng'], [0.5, 'Gợn sóng'], [1.25, 'Sóng nhẹ'], [2.5, 'Sóng vừa'], [4, 'Sóng lớn'], [6, 'Sóng rất lớn'], [9, 'Sóng cực lớn'], [14, 'Sóng dữ dội']];
  for (const [max, ten] of ds) if (hs < max) return ten;
  return 'Biển đặc biệt dữ dội';
}

function TabSong({ data }) {
  const diem = useMemo(() => tangDan(data.rows, 'hs'), [data]);
  return (
    <BieuDoBang
      diem={diem}
      donVi="m"
      duong={[{ khoa: 'hs', ten: 'Độ cao sóng', mau: '#42A5F5' }, { khoa: 'hmax', ten: 'Độ cao sóng max', mau: '#EF5350' }]}
      cot={[
        { ten: 'Độ cao sóng (m)', lay: (p) => fmt(p.hs, 3) },
        { ten: 'Độ cao sóng max (m)', lay: (p) => fmt(p.hmax, 3) },
        { ten: 'Chu kỳ sóng (s)', lay: (p) => fmt(p.tp, 1) },
        { ten: 'Trạng thái biển', lay: (p) => trangThaiSong(p.hs) },
      ]}
      trong="Chưa có số liệu sóng trong khoảng thời gian này (sóng đo 30 phút một số liệu)."
    />
  );
}

function TabDongChay({ data }) {
  const diem = useMemo(() => tangDan(data.rows, 'vTP'), [data]);
  return (
    <>
      <BieuDoBang
        diem={diem}
        donVi="m/s"
        duong={[{ khoa: 'vTP', ten: 'Vận tốc dòng chảy', mau: '#26A69A' }]}
        cot={[
          { ten: 'Vận tốc (m/s)', lay: (p) => fmt(p.vTP, 3) },
          { ten: 'Hướng', lay: (p) => huongText(p.dirTP) },
        ]}
        trong="Chưa có số liệu dòng chảy trong khoảng thời gian này."
      />
      <div className="hvhl-note hvhl-note--tight">Theo chú thích cột "Vận tốc TP / Hướng Dir TP" của trang kttvtudong.com: vận tốc và hướng dòng chảy (trạm không đo hướng sóng).</div>
    </>
  );
}

function TabTamNhin({ data }) {
  // Trang gốc ghi tầm nhìn xa theo mét; biểu đồ vẽ theo km cho dễ đọc.
  const diem = useMemo(() => tangDan(data.rows, 'tamNhin').map((p) => ({ ...p, km: p.tamNhin / 1000 })), [data]);
  return (
    <BieuDoBang
      diem={diem}
      donVi="km"
      duong={[{ khoa: 'km', ten: 'Tầm nhìn xa', mau: '#FDD835' }]}
      cot={[
        { ten: 'Tầm nhìn xa (km)', lay: (p) => fmt(p.km, 1) },
        { ten: 'Tầm nhìn xa (m)', lay: (p) => fmt(p.tamNhin, 0) },
      ]}
      trong="Chưa có số liệu tầm nhìn xa trong khoảng thời gian này."
    />
  );
}

function TabMucNuoc({ data }) {
  const diem = useMemo(() => [...(data.points || [])].filter((p) => p.v != null).sort((a, b) => a.t - b.t), [data]);
  return (
    <BieuDoBang
      diem={diem}
      donVi="cm"
      duong={[{ khoa: 'v', ten: 'Mực nước biển', mau: '#42A5F5' }]}
      cot={[{ ten: 'Mực nước biển (cm)', lay: (p) => fmt(p.v, 0) }]}
      trong="Chưa có số liệu mực nước biển trong khoảng thời gian này."
    />
  );
}

// ---------- Cửa sổ ----------
export default function HaiVanHonLa({ onClose }) {
  const [tab, setTab] = useState('gio');
  const [gio, setGio] = useState(24);
  const [kho, setKho] = useState({}); // `${loai}|${gio}` -> dữ liệu
  const [loi, setLoi] = useState(null);
  const loai = TABS.find((t) => t.id === tab).loai;
  const khoa = `${loai}|${gio}`;
  const data = kho[khoa];

  useEffect(() => {
    if (kho[khoa]) return undefined;
    let huy = false;
    setLoi(null);
    fetch(`/.netlify/functions/kttvtudong?loai=${loai}&hour=${gio}`)
      .then((r) => r.json())
      .then((j) => {
        if (huy) return;
        if (j && j.error) throw new Error(j.error);
        setKho((k) => ({ ...k, [khoa]: j }));
      })
      .catch((e) => { if (!huy) setLoi(e.message || 'Không tải được số liệu'); });
    return () => { huy = true; };
  }, [khoa]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="mucnuoc-table-overlay" onClick={onClose}>
      <div className="mucnuoc-table-panel" onClick={(e) => e.stopPropagation()}>
        <div className="mucnuoc-table-header">
          <h3>🌊 Hải văn Cảng Hòn La (Cảng Quảng Trạch 1)</h3>
          <button className="mucnuoc-table-close" onClick={onClose} aria-label="Đóng">✕</button>
        </div>
        <div className="hvhl-bar">
          <div className="hvhl-tabs">
            {TABS.map((t) => (
              <button key={t.id} className={t.id === tab ? 'on' : ''} onClick={() => setTab(t.id)}>{t.nhan}</button>
            ))}
          </div>
          <div className="hvhl-hours">
            {GIO_CHON.map((h) => (
              <button key={h} className={h === gio ? 'on' : ''} onClick={() => setGio(h)}>{h} giờ</button>
            ))}
          </div>
        </div>
        <div className="hvhl-body">
          {loi ? <div className="hvhl-note hvhl-note--err">⚠️ {loi}</div>
            : !data ? <div className="hvhl-note">⏳ Đang tải số liệu...</div>
              : tab === 'gio' ? <TabGio data={data} />
                : tab === 'hoagio' ? <TabHoaGio data={data} />
                  : tab === 'song' ? <TabSong data={data} />
                    : tab === 'dongchay' ? <TabDongChay data={data} />
                      : tab === 'tamnhin' ? <TabTamNhin data={data} />
                        : <TabMucNuoc data={data} />}
          {data && data.ganNhat && ['song', 'dongchay', 'tamnhin'].includes(tab) && (
            <div className="hvhl-note hvhl-note--tight">
              ⚠️ Chưa có số liệu trong {gio} giờ qua (số liệu mới nhất của trạm
              {data.rows && data.rows.length ? ` lúc ${formatTime(Math.max(...data.rows.map((r) => r.t)))}` : ''}), bảng bên trên hiển thị số liệu gần nhất.
            </div>
          )}
          <div className="hvhl-note hvhl-note--tight">
            Nguồn: kttvtudong.com – trạm Cảng Quảng Trạch 1 (Mũi Độc, Hòn La). Tham khảo – không thay thế bản tin chính thức của Đài KTTV tỉnh Quảng Trị.
          </div>
        </div>
      </div>
    </div>
  );
}
