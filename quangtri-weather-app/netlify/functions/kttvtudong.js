// netlify/functions/kttvtudong.js
//
// Trạm đo gió + hải văn tự động trên kttvtudong.com (hiện có: CẢNG QUẢNG TRẠCH 1, Mũi Độc, Hòn La).
//
// Trang web không có API REST công khai; hàm làm đúng như trình duyệt:
//   1) GET  /admin  -> cookie phiên + các ô ẩn của ASP.NET WebForms (__VIEWSTATE, ...).
//   2) POST /admin  -> đăng nhập (ctl29$username, ctl29$password, ctl29$butSigns) -> 302 + cookie "prweb".
//   3a) Số liệu 10 phút (gió + hải văn): mở wss://.../kttvtudong?view=detail, nhận {msg:"connected"},
//       gửi {"Ctr":"LogDetail","Message":<sid trạm>,"Times":<mốc 10 phút hiện tại, giây UTC>} ->
//       máy chủ trả các gói {msg:"logdetail", data:[{ data:[{ts, se, v}] }]} cho 48 mốc (8 giờ) kết thúc ở "Times".
//       (Đây là đúng cách trang chi tiết /kttv/detail.m/view?sid=503 nạp bảng số liệu — file kWeb.KTTVDetail.js.)
//   3b) Biểu đồ: POST /kttv/ajax/report/{tocdogio|huonggio|mucnuochaivan}?hour=N, form `sdid` = mã thiết bị.
//
// Quy ước thời gian: `ts` (giây) và các mốc `l` là GIỜ VIỆT NAM ghi như giờ UTC -> trừ 7 giờ ra UTC thật.
// Giá trị dạng mốc thời gian (TGXH*, 10 chữ số) đã là UTC thật (giây). v <= -9999 là "không có số liệu".
//
// Tài khoản đăng nhập KHÔNG để trong mã: đặt 2 biến môi trường trên Netlify
//   KTTVTUDONG_USER, KTTVTUDONG_PASS
// Biến tùy chọn KTTVTUDONG_BASE (mặc định https://kttvtudong.com) chỉ dùng khi thử nghiệm.
//
// Trả về (JSON):
//   (mặc định)            mảng trạm [{ id, name, fullName, viTri, coords, t, gio:{...}, haiVan:{...} }] — giá trị mới
//                         nhất của từng cảm biến trong 8 giờ qua; thiếu = null. Lỗi -> { error }.
//   ?loai=bang&hour=24    bảng 10 phút: { hour, rows:[{ t (ms UTC thật), ff, dd, ..., hs, hmax, tp, vTP, dirTP, h, ... }] }
//   ?loai=gio&hour=24     chuỗi gió 10 phút: { hour, points:[{ t, v (m/s), d (độ) }] }
//   ?loai=hoagio&hour=24  hoa gió: { hour, bins:[...], rows:[{ huong, v:[% theo từng cấp] }] }
//   ?loai=mucnuoc&hour=24 mực nước biển 30 phút: { hour, points:[{ t, v (cm) }] }

import WebSocket from 'ws';
import XLSX from 'xlsx';
import { getStore } from '@netlify/blobs';

const BASE = (process.env.KTTVTUDONG_BASE || 'https://kttvtudong.com').replace(/\/+$/, '');
const WS_DETAIL_URL = `${BASE.replace(/^http/i, 'ws')}/kttvtudong?view=detail`;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36';
const CACHE_MS = 2 * 60 * 1000; // kết quả giữ 2 phút — nhiều người xem cũng chỉ gọi nguồn 1 lần/2 phút
const WS_TOTAL_MS = 7500; // tối đa cho riêng lượt mở WebSocket
const HAN_CHOT_MS = 8600; // ngân sách của một lần lấy số liệu (đăng nhập + mở trang + WebSocket); hàm tự cắt ở HAN_CHOT_MS + 0,4 giây, Netlify cắt ở ~10 giây
const WINDOW_SEC = 48 * 600; // mỗi lần LogDetail cho 48 mốc x 10 phút = 8 giờ
const GIO_CHO_PHEP = [6, 12, 24];

// ---- Danh sách trạm: mã thiết bị và mã cảm biến (đã đối chiếu với thẻ trên trang lúc 16:10–16:30 04/12/2026) ----
const TRAM = [
  {
    id: 'kttvtudong_503',
    sid: 503, // mã trang chi tiết: /kttv/detail.m/view?sid=503
    name: 'Cảng Quảng Trạch 1',
    nhan: 'Hòn La', // nhãn ngắn dưới biểu tượng trên bản đồ
    fullName: 'CẢNG QUẢNG TRẠCH 1',
    viTri: 'Mũi Độc, Hòn La, Quảng Trị',
    lat: 17.940772,
    lng: 106.515897,
    gio: {
      thietBi: '2524',
      cb: { ff: 10025, dd: 10026, fxfx2m: 10027, dxdx2m: 10028, tgxh2m: 10029, fxfx2s: 10030, dxdx2s: 10031, tgxh2s: 10032 },
      laGio: ['tgxh2m', 'tgxh2s'], // các khóa là mốc thời gian (giây UTC thật)
    },
    haiVan: {
      thietBi: '2525',
      // h: mực nước biển (cm) · hs: độ cao sóng có nghĩa (m) · tp: chu kỳ sóng (s) · hmax: độ cao sóng lớn nhất (m)
      // vTP, dirTP: vận tốc (m/s) và hướng (độ) DÒNG CHẢY theo chú thích của trang · ac: ắc quy (V) · tamNhin: tầm nhìn xa (m)
      cb: { h: 10033, hs: 10034, tp: 10035, hmax: 10036, vTP: 10037, dirTP: 10038, ac: 10042, tamNhin: 10058 },
      laGio: [],
    },
  },
];

let nhatKyCuoi = null; // nhật ký (mốc thời gian từng bước) của lần lấy số liệu gần nhất, kèm vào thông báo lỗi để dò
let cookieCache = ''; // cookie phiên dùng lại giữa các lần gọi (khi function còn "ấm")
const boNho = new Map(); // khóa -> { at, data }

function docCache(khoa, ms) {
  const c = boNho.get(khoa);
  return c && Date.now() - c.at < ms ? c.data : null;
}

function gomCookie(res, jar) {
  const raws = typeof res.headers.getSetCookie === 'function'
    ? res.headers.getSetCookie()
    : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')] : []);
  for (const raw of raws) {
    const m = /^\s*([^=;\s]+)=([^;]*)/.exec(raw);
    if (m) jar[m[1]] = m[2];
  }
}
const jarToHeader = (jar) => Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');

// Đọc các thẻ <input> trong trang đăng nhập ASP.NET.
function docInputs(html) {
  const out = [];
  for (const m of html.matchAll(/<input\b[^>]*>/gi)) {
    const tag = m[0];
    const attr = (n) => {
      const r = new RegExp(`\\b${n}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i').exec(tag);
      return r ? (r[2] ?? r[3] ?? '') : null;
    };
    const name = attr('name');
    if (!name) continue;
    out.push({ name, type: (attr('type') || 'text').toLowerCase(), value: attr('value') || '' });
  }
  return out;
}
const giaiMaHtml = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

async function dangNhap() {
  const user = process.env.KTTVTUDONG_USER;
  const pass = process.env.KTTVTUDONG_PASS;
  if (!user || !pass) throw new Error('Chưa đặt biến môi trường KTTVTUDONG_USER / KTTVTUDONG_PASS');

  const jar = {};
  const r1 = await fetch(`${BASE}/admin`, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(8000) });
  if (!r1.ok) throw new Error(`kttvtudong: mở trang đăng nhập lỗi HTTP ${r1.status}`);
  gomCookie(r1, jar);
  const inputs = docInputs(await r1.text());

  const body = new URLSearchParams();
  for (const i of inputs) if (i.type === 'hidden') body.set(i.name, giaiMaHtml(i.value)); // __VIEWSTATE, __VIEWSTATEGENERATOR, ...
  const ten = inputs.find((i) => /(^|\$)username$/i.test(i.name)) || { name: 'ctl29$username' };
  const mk = inputs.find((i) => /(^|\$)password$/i.test(i.name)) || { name: 'ctl29$password' };
  const nut = inputs.find((i) => /(^|\$)butSigns$/i.test(i.name)) || { name: 'ctl29$butSigns', value: 'Đăng nhập' };
  body.set(ten.name, user);
  body.set(mk.name, pass);
  body.set(nut.name, nut.value || 'Đăng nhập');

  const r2 = await fetch(`${BASE}/admin`, {
    method: 'POST',
    redirect: 'manual',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      cookie: jarToHeader(jar),
      origin: BASE,
      referer: `${BASE}/admin`,
      'user-agent': UA,
    },
    body: body.toString(),
    signal: AbortSignal.timeout(8000),
  });
  gomCookie(r2, jar);
  if (r2.status !== 302 || !jar.prweb) throw new Error(`kttvtudong: đăng nhập không thành công (HTTP ${r2.status}) — kiểm tra tài khoản`);
  return jarToHeader(jar);
}

// Chạy `viec(cookie)`; nếu lỗi (phiên hết hạn...) thì đăng nhập lại và chạy thêm 1 lần.
async function voiPhien(viec) {
  const t0 = Date.now();
  if (cookieCache) {
    try { return await viec(cookieCache); } catch (e) {
      cookieCache = '';
      // Lần đầu đã chạy quá lâu (máy chủ im lặng) thì không còn giờ để đăng nhập lại và chạy thêm lượt nữa: Netlify cắt hàm ở ~10 giây.
      if (Date.now() - t0 > 3500) throw e;
    }
  }
  cookieCache = await dangNhap();
  return viec(cookieCache);
}

const soHoc = (v) => {
  if (v === '' || v == null) return null;
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : null;
};

// ---------------- Số liệu 10 phút qua WebSocket (LogDetail) ----------------
// Trả về { rows, stat }: rows là Map mốc UTC thật (giây) -> { [mã cảm biến]: chuỗi giá trị };
// stat là thông tin chẩn đoán (số gói nhận, thời điểm từng gói, mốc cũ/mới nhất...).
// Máy chủ có thể trả số liệu thành NHIỀU gói, gói sau có khi tới chậm hơn 1 giây -> chờ im lặng 2 giây mới kết thúc.
// Giai đoạn 1 chỉ xin cửa sổ mới nhất (8 giờ); giai đoạn 2 (nếu cần 12/24 giờ) xin các cửa sổ cũ hơn cùng lúc.
const IM_LANG_MS = 2000;
const CHO_GOI_DAU_MS = 4000;

function layLogDetail(cookie, sid, mocKetThuc, tongMs = WS_TOTAL_MS) {
  return new Promise((resolve, reject) => {
    const rows = new Map();
    const t0 = Date.now();
    const stat = { times: mocKetThuc, msgs: 0, tin: [] };
    const ws = new WebSocket(WS_DETAIL_URL, { headers: { Cookie: cookie, Origin: BASE, 'User-Agent': UA } });
    let xong = false;
    let giaiDoan = 0;
    let tYen = null;
    let daGui = false;
    const ketQua = () => {
      const ks = [...rows.keys()];
      stat.ms = Date.now() - t0;
      stat.mocCuNhat = ks.length ? Math.min(...ks) * 1000 : null;
      stat.mocMoiNhat = ks.length ? Math.max(...ks) * 1000 : null;
      stat.soMoc = ks.length;
      return { rows, stat };
    };
    const ketThuc = (fn, v) => {
      if (xong) return;
      xong = true;
      clearTimeout(tTong);
      clearTimeout(tYen);
      try { ws.terminate(); } catch { /* bỏ qua */ }
      fn(v);
    };
    // Hết giờ chung: có số liệu thì trả phần đã nhận, chưa có gì thì báo lỗi.
    const tTong = setTimeout(() => (rows.size
      ? ketThuc(resolve, ketQua())
      : ketThuc(reject, new Error('kttvtudong: hết thời gian chờ số liệu (máy chủ chưa trả lời kịp, hoặc phiên đăng nhập đã hết hạn)'))), tongMs);

    const guiGiaiDoan = () => {
      daGui = true;
      const ds = giaiDoan === 0 ? [mocKetThuc[0]] : mocKetThuc.slice(1);
      for (const T of ds) ws.send(JSON.stringify({ Ctr: 'LogDetail', Message: sid, Times: T }));
      clearTimeout(tYen);
      tYen = setTimeout(xongGiaiDoan, giaiDoan === 0 ? tongMs : CHO_GOI_DAU_MS); // gói đầu có thể tới chậm: chờ hết ngân sách; giai đoạn 2 không có số liệu thì đừng chờ mãi
    };
    const xongGiaiDoan = () => {
      giaiDoan++;
      if (giaiDoan === 1 && mocKetThuc.length > 1) guiGiaiDoan();
      else ketThuc(resolve, ketQua());
    };

    ws.on('open', () => setTimeout(() => { if (!daGui && !xong) guiGiaiDoan(); }, 1000)); // phòng khi máy chủ không báo "connected"
    ws.on('message', (buf) => {
      let m;
      try { m = JSON.parse(buf.toString()); } catch { return; }
      if (m.msg === 'connected') {
        if (!daGui) guiGiaiDoan();
      } else if ((m.msg === 'logdetail' || m.msg === 'logdetaildemo') && Array.isArray(m.data)) {
        // Trang gốc xử lý CẢ HAI loại gói: 'logdetail' (số liệu đã ghi nhật ký; ts và mốc giờ lệch +7 giờ so với epoch thật)
        // và 'logdetaildemo' (số liệu mới nhất chưa vào nhật ký, trang tô đỏ; ts đã là epoch thật, giá trị mốc giờ lệch +7 giờ).
        const demo = m.msg === 'logdetaildemo';
        if (demo) stat.demo = (stat.demo || 0) + 1; else stat.msgs++;
        if (stat.tin.length < 30) stat.tin.push([demo ? 'd' : 'l', Date.now() - t0]);
        for (const d of m.data) {
          for (const c of (d && d.data) || []) {
            if (c.v == null || c.v === '' || !(parseFloat(c.v) > -9999)) continue; // -9999 = không có số liệu
            const slot = parseInt(c.ts, 10) - (demo ? 0 : 7 * 3600);
            let r = rows.get(slot);
            if (!r) { r = {}; rows.set(slot, r); }
            const khoa = String(c.se);
            if (demo && r[khoa] !== undefined) continue; // số liệu đã ghi nhật ký được ưu tiên hơn số liệu tạm
            let v = String(c.v);
            if (demo && v.length >= 10) v = String(parseInt(v, 10) - 7 * 3600); // mốc giờ: về epoch thật như gói 'logdetail'
            r[khoa] = v;
          }
        }
        clearTimeout(tYen);
        tYen = setTimeout(xongGiaiDoan, IM_LANG_MS);
      }
    });
    ws.on('error', (e) => ketThuc(reject, e));
    ws.on('close', () => (rows.size || stat.msgs || stat.demo ? ketThuc(resolve, ketQua()) : ketThuc(reject, new Error('kttvtudong: kết nối bị đóng trước khi có số liệu'))));
  });
}

// ---------------- Số liệu 10 phút qua tệp Excel (nút "Export" của trang chi tiết) ----------------
// Trang có nút Export: POST /kttvtudong?v=excel1day&sid=<sid> với ô ngày `fd`, `td` (yyyy-mm-dd) -> tệp .xlsx, mỗi hàng 10 phút,
// cột 1 = thời gian (số ngày kiểu Excel, GIỜ VIỆT NAM), cột 2–17 = 16 cảm biến theo đúng thứ tự gio.cb rồi haiVan.cb.
// Đây là yêu cầu HTTP thường (đo thực tế ~0,5–1,7 giây cho 1–2 ngày), có đủ gió, sóng, dòng chảy, tầm nhìn xa — nhanh và ổn định hơn WebSocket.
const serialSangGiay = (v) => Math.round((v - 25569) * 86400 - 7 * 3600); // số ngày Excel (giờ VN) -> giây UTC thật

async function layExcel(cookie, soCuaSo, msToiDa) {
  const t0 = Date.now();
  const tram = TRAM[0];
  const bayGio = Date.now() + 7 * 3600 * 1000; // "đồng hồ" giờ VN
  const ngay = (ms) => new Date(ms).toISOString().slice(0, 10);
  const fd = ngay(bayGio - soCuaSo * 8 * 3600 * 1000);
  const td = ngay(bayGio);
  const res = await fetch(`${BASE}/kttvtudong?v=excel1day&sid=${tram.sid}`, {
    method: 'POST',
    redirect: 'manual',
    headers: { cookie, 'content-type': 'application/x-www-form-urlencoded', 'user-agent': UA, origin: BASE, referer: `${BASE}/kttv/detail.m/view?sid=${tram.sid}` },
    body: new URLSearchParams({ fd, td }).toString(),
    signal: AbortSignal.timeout(msToiDa),
  });
  if (res.status >= 300 && res.status < 400) throw new Error('kttvtudong: phiên hết hạn (xuất Excel chuyển hướng về đăng nhập)');
  if (!res.ok) throw new Error(`kttvtudong: xuất Excel HTTP ${res.status}`);
  const kieu = res.headers.get('content-type') || '';
  if (!/spreadsheet|excel|octet-stream/i.test(kieu)) throw new Error('kttvtudong: phiên hết hạn (xuất Excel trả về trang web, không phải tệp)');
  const buf = Buffer.from(await res.arrayBuffer());
  const wb = XLSX.read(buf, { type: 'buffer' });
  const aoa = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: null });
  const cot = [...Object.values(tram.gio.cb), ...Object.values(tram.haiVan.cb)]; // mã cảm biến theo thứ tự cột 2..17
  const laMoc = new Set([...tram.gio.laGio.map((k) => tram.gio.cb[k]), ...tram.haiVan.laGio.map((k) => tram.haiVan.cb[k])]);
  if (aoa.length < 2 || String(aoa[0][1] || '').trim().toLowerCase() !== 'ff' || aoa[0].length < cot.length + 1) {
    throw new Error('kttvtudong: tệp Excel không đúng dạng (cột khác dự kiến)');
  }
  const rows = new Map();
  for (const hang of aoa.slice(1)) {
    const tg = Number(hang[0]);
    if (!Number.isFinite(tg)) continue;
    const slot = Math.round(serialSangGiay(tg) / 600) * 600;
    if (slot > Math.floor(Date.now() / 1000)) continue; // tệp luôn kèm hàng của mốc 10 phút CHƯA TỚI (lặp lại số liệu mốc trước): bỏ để không hiện giờ đo ở tương lai
    const r = {};
    cot.forEach((se, i) => {
      const v = hang[i + 1];
      if (v == null || v === '' || !(parseFloat(v) > -9999)) return;
      r[String(se)] = laMoc.has(se) ? String(serialSangGiay(Number(v))) : String(v); // cột mốc thời gian: về giây UTC thật như gói WebSocket
    });
    if (Object.keys(r).length) rows.set(slot, r);
  }
  const ks = [...rows.keys()];
  const ms = Date.now() - t0;
  return {
    rows,
    stat: { nguon: 'excel', times: [], msgs: 0, tin: [], ms, bytes: buf.length, ngay: [fd, td], soMoc: ks.length, mocCuNhat: ks.length ? Math.min(...ks) * 1000 : null, mocMoiNhat: ks.length ? Math.max(...ks) * 1000 : null },
  };
}

// Mở trang chi tiết trạm bằng HTTP như trình duyệt rồi mới mở WebSocket: máy chủ kttvtudong chỉ nạp số liệu mới nhất cho phiên
// khi phiên "xem trang" (nếu bỏ bước này, LogDetail của phiên đã đăng nhập đứng yên ở số liệu lúc đăng nhập).
// Trang cũng có sẵn `var localtime = ...` (mốc thời gian của máy chủ) — dùng đúng mốc đó làm `Times`.
async function layTrang(cookie, sid) {
  const t0 = Date.now();
  let res;
  try {
    res = await fetch(`${BASE}/kttv/detail.m/view?sid=${sid}`, {
      redirect: 'manual',
      headers: { cookie, 'user-agent': UA, referer: `${BASE}/kttv` },
      signal: AbortSignal.timeout(3500),
    });
  } catch {
    return { localtime: null, status: 0, ms: Date.now() - t0, cookie }; // quá giờ/lỗi mạng: vẫn đi tiếp bằng mốc tính từ đồng hồ
  }
  if (res.status >= 300 && res.status < 400) throw new Error('kttvtudong: phiên hết hạn (trang chi tiết chuyển hướng về đăng nhập)');
  // Trình duyệt giữ mọi cookie mà trang đặt thêm/đổi (ví dụ kValidate, phiên) và gửi lại khi mở WebSocket -> làm giống vậy.
  const jar = Object.fromEntries(cookie.split(/;\s*/).filter(Boolean).map((c) => { const i = c.indexOf('='); return [c.slice(0, i), c.slice(i + 1)]; }));
  gomCookie(res, jar);
  const cookieMoi = jarToHeader(jar);
  const html = res.ok ? await res.text().catch(() => '') : '';
  const m = /var\s+localtime\s*=\s*(\d+)/.exec(html);
  return { localtime: m ? parseInt(m[1], 10) : null, status: res.status, ms: Date.now() - t0, cookie: cookieMoi, doiCookie: cookieMoi !== cookie };
}

const CU_PHUT_LAM_MOI_PHIEN = 45; // số liệu mới nhất cũ hơn ngần này phút -> lần gọi sau đăng nhập lại phiên mới

async function layBang(soCuaSo, ngan = {}) {
  const wsMs = ngan.wsMs || WS_TOTAL_MS; // ngân sách riêng của một lượt WebSocket (hàm chạy theo lịch được 30 giây nên cho dài hơn)
  const chotMs = ngan.chotMs || HAN_CHOT_MS;
  const khoa = `bang|${soCuaSo}`;
  const c = ngan.boCache ? null : docCache(khoa, CACHE_MS);
  if (c) return c;
  const sid = TRAM[0].sid;
  const tBatDau = Date.now();
  const nhatKy = [];
  const ghi = (s) => nhatKy.push([Date.now() - tBatDau, s]);
  nhatKyCuoi = { khoa, luc: new Date().toISOString(), nhatKy };
  const kq = await voiPhien(async (cookie) => {
    ghi('có phiên');
    // Nguồn chính: tệp Excel (HTTP, nhanh). Lỗi/trống thì dùng WebSocket như cũ; riêng "phiên hết hạn" ném lên để đăng nhập lại.
    try {
      const rx = await layExcel(cookie, soCuaSo, Math.max(2500, Math.min(5000, chotMs - (Date.now() - tBatDau))));
      ghi(`excel xong: ${rx.stat.soMoc} mốc, ${rx.stat.ms} ms, ${rx.stat.bytes} byte`);
      if (rx.rows.size) return rx;
      ghi('excel không có hàng số liệu nào');
    } catch (e) {
      ghi(`excel lỗi: ${e && e.message}`);
      if (e && /phiên hết hạn/.test(e.message)) throw e;
    }
    const mocDongHo = Math.ceil(Date.now() / 1000 / 600) * 600;
    const lapMoc = (mocTren) => Array.from({ length: soCuaSo }, (_, k) => mocTren - k * WINDOW_SEC);
    const tomTat = (r) => ({ soMoc: r.stat.soMoc, moiNhat: r.stat.mocMoiNhat, msgs: r.stat.msgs, demo: r.stat.demo || 0, ms: r.stat.ms });
    // Cách A: mở trang chi tiết như trình duyệt (nhận cookie + mốc `localtime` của máy chủ) rồi mới mở WebSocket.
    const cachA = async () => {
      const trang = await layTrang(cookie, sid);
      ghi(`trang ${trang.status} localtime=${trang.localtime} doiCookie=${!!trang.doiCookie}`);
      const conLai = Math.max(3000, Math.min(wsMs, chotMs - (Date.now() - tBatDau)));
      const r = await layLogDetail(trang.cookie, sid, lapMoc(trang.localtime || mocDongHo), conLai);
      r.stat.trang = { localtime: trang.localtime, status: trang.status, ms: trang.ms, doiCookie: !!trang.doiCookie };
      return r;
    };
    // Cách B: mở WebSocket ngay (cách của các bản đầu).
    const cachB = () => layLogDetail(cookie, sid, lapMoc(mocDongHo), wsMs);
    // Chạy song song; khi một cách đã có số liệu thì chỉ chờ cách kia thêm tối đa 2,5 giây (khỏi kéo dài khi một cách bị im lặng).
    const kqCach = {};
    await new Promise((xong) => {
      let daCho = false;
      let dem = 0;
      const chay = (khoa, p) => p.then((v) => { kqCach[khoa] = { status: 'fulfilled', value: v }; }, (e) => { kqCach[khoa] = { status: 'rejected', reason: e }; })
        .then(() => {
          dem++;
          const k = kqCach[khoa];
          if (k.status === 'fulfilled' && k.value.rows.size > 0 && !daCho) { daCho = true; setTimeout(xong, 2500); }
          if (dem === 2) xong();
        });
      chay('A', cachA().then((r) => { ghi(`A xong: ${r.stat.soMoc} mốc, gói ${r.stat.msgs}/${r.stat.demo || 0}`); return r; }, (e) => { ghi(`A lỗi: ${e && e.message}`); throw e; }));
      chay('B', cachB().then((r) => { ghi(`B xong: ${r.stat.soMoc} mốc, gói ${r.stat.msgs}/${r.stat.demo || 0}`); return r; }, (e) => { ghi(`B lỗi: ${e && e.message}`); throw e; }));
    });
    const a = kqCach.A || { status: 'rejected', reason: 'chưa xong khi cách kia đã có số liệu' };
    const b = kqCach.B || { status: 'rejected', reason: 'chưa xong khi cách kia đã có số liệu' };
    const tot = [a, b].filter((x) => x.status === 'fulfilled' && x.value.rows.size > 0).map((x) => x.value);
    if (!tot.length) {
      // không cách nào có số liệu: ném lỗi (phiên có thể đã hỏng -> voiPhien đăng nhập lại)
      const loi = (a.status === 'rejected' && a.reason) || (b.status === 'rejected' && b.reason) || new Error('kttvtudong: không có số liệu từ cả hai cách');
      throw loi;
    }
    // chọn cách có mốc mới nhất; bằng nhau thì ưu tiên cách A
    const chon = tot.length === 2 && tot[1].stat.mocMoiNhat > tot[0].stat.mocMoiNhat ? tot[1] : tot[0];
    chon.stat.so = {
      A: a.status === 'fulfilled' ? tomTat(a.value) : String(a.reason && a.reason.message || a.reason),
      B: b.status === 'fulfilled' ? tomTat(b.value) : String(b.reason && b.reason.message || b.reason),
      chon: chon === (a.status === 'fulfilled' ? a.value : null) ? 'A' : 'B',
    };
    return chon;
  });
  if (kq.rows.size === 0) {
    // Máy chủ không trả dòng số liệu nào: đừng cho lọt xuống làm "trạm biến mất" — dùng lại lần lấy tốt gần nhất, không có thì báo lỗi rõ.
    cookieCache = ''; // lần sau đăng nhập lại phiên mới
    const cu = boNho.get(khoa);
    if (cu && cu.data.rows.size) return cu.data;
    throw new Error(`kttvtudong: máy chủ không trả số liệu nhật ký (chi tiết: ${JSON.stringify(kq.stat.so || kq.stat.trang)}, gói: ${kq.stat.msgs}/${kq.stat.demo || 0}, ${kq.stat.ms} ms)`);
  }
  // Nếu số liệu vẫn quá cũ so với giờ hiện tại: bỏ phiên đang dùng, lần gọi kế tiếp sẽ đăng nhập lại phiên mới.
  if (kq.stat.mocMoiNhat && Date.now() - kq.stat.mocMoiNhat > CU_PHUT_LAM_MOI_PHIEN * 60000) cookieCache = '';
  boNho.set(khoa, { at: Date.now(), data: kq });
  return kq;
}

// Đổi Map(mốc -> {mã cảm biến: chuỗi}) thành hàng đặt tên: { t (ms UTC thật), ff, dd, ..., h, hs, ... }.
function hangBang(rows, tram) {
  const cau = [...Object.entries(tram.gio.cb).map(([k, se]) => [k, se, tram.gio.laGio.includes(k)]),
    ...Object.entries(tram.haiVan.cb).map(([k, se]) => [k, se, tram.haiVan.laGio.includes(k)])];
  const out = [];
  for (const [slot, r] of rows) {
    const h = { t: slot * 1000 };
    let co = false;
    for (const [khoa, se, laMoc] of cau) {
      let v = soHoc(r[String(se)]);
      if (v != null && laMoc) v = Math.round(v) * 1000; // mốc thời gian: giây UTC thật -> mili-giây
      h[khoa] = v;
      if (v != null) co = true;
    }
    if (co) out.push(h);
  }
  return out.sort((a, b) => b.t - a.t); // mới nhất trước
}

// ---------------- Kho Blobs: bản sao dự phòng do hàm chạy theo lịch (kttv-thu-thap.mjs) cất mỗi 10 phút ----------------
// App lấy số liệu trực tiếp trước (tệp Excel của trang, ~0,5–2 giây). Nếu trực tiếp lỗi hoặc quá 6,5 giây (máy chủ kttvtudong
// chậm/im lặng) thì dùng bản trong kho: trạm vẫn hiện, popup tự cảnh báo khi số liệu cũ. Hàm lịch được 30 giây nên chịu chờ lâu hơn.
const KHO_TEN = 'kttvtudong';
const KHO_KHOA = 'nhat-ky-10-phut';
const KHO_GIU_GIO = 26; // giữ số liệu bao lâu trong kho (đủ cho bảng 24 giờ)

const moKho = () => globalThis.__KTTV_KHO__ || getStore({ name: KHO_TEN, consistency: 'strong' }); // __KTTV_KHO__ chỉ dùng khi thử nghiệm

async function docKho() {
  try {
    const d = await moKho().get(KHO_KHOA, { type: 'json' });
    return d && Array.isArray(d.rows) && d.rows.length ? d : null;
  } catch { return null; } // ngoài môi trường Netlify, hoặc Blobs lỗi -> coi như kho trống
}

// Gộp số liệu mới vào kho (mốc mới ghi đè mốc cũ, giữ KHO_GIU_GIO giờ gần nhất). Trả { soMoc, cuNhat (giây) }.
async function ghiKho(rowsMoi, stat) {
  const cu = await docKho();
  const m = new Map(cu ? cu.rows : []);
  for (const [slot, r] of rowsMoi) m.set(slot, { ...(m.get(slot) || {}), ...r });
  const tu = Math.floor(Date.now() / 1000) - KHO_GIU_GIO * 3600;
  const rows = [...m.entries()].filter(([slot]) => slot >= tu).sort((a, b) => a[0] - b[0]);
  await moKho().setJSON(KHO_KHOA, { capNhat: Date.now(), rows, stat });
  return { soMoc: rows.length, cuNhat: rows.length ? rows[0][0] : null };
}

// Đổi bản trong kho về dạng { rows: Map, stat } như layBang, chỉ lấy `soCuaSo` cửa sổ 8 giờ tính từ mốc mới nhất.
function tuKho(d, soCuaSo) {
  const moiNhat = d.rows[d.rows.length - 1][0];
  const rows = new Map(d.rows.filter(([slot]) => slot >= moiNhat - soCuaSo * WINDOW_SEC));
  return { rows, stat: { ...(d.stat || {}), nguon: 'kho', capNhat: d.capNhat, soMoc: rows.size, mocMoiNhat: moiNhat * 1000 } };
}

// Lấy trực tiếp (tối đa 6,5 giây); lỗi/quá giờ thì quay về bản trong kho (nếu có), không có thì báo lỗi gốc.
async function layBangUuTien(soCuaSo) {
  try { return await Promise.race([layBang(soCuaSo), quaGio(6500)]); } catch (e) {
    const d = await docKho();
    if (d) return tuKho(d, soCuaSo);
    throw e;
  }
}

// Việc của hàm chạy theo lịch (kttv-thu-thap.mjs): lấy số liệu với ngân sách dài (tối đa ~27 giây) và cất vào kho.
// Bước 1: cửa sổ mới nhất (8 giờ) — lưu ngay. Bước 2 (chỉ khi kho chưa đủ 24 giờ và còn thời gian): xin thêm các cửa sổ cũ.
export async function thuThap() {
  const t0 = Date.now();
  const tom = { luc: new Date(t0).toISOString(), buoc: [] };
  const k1 = await layBang(1, { wsMs: 13000, chotMs: 14000, boCache: true });
  let kho = await ghiKho(k1.rows, k1.stat);
  tom.buoc.push({ b: 1, ms: Date.now() - t0, moiNhat: k1.stat.mocMoiNhat, goi: `${k1.stat.msgs}/${k1.stat.demo || 0}`, so: k1.stat.so && k1.stat.so.chon });
  const conLai = 27000 - (Date.now() - t0);
  const thieu = kho.cuNhat == null || kho.cuNhat > Math.floor(Date.now() / 1000) - 23 * 3600;
  if (thieu && conLai > 7000) {
    try {
      const k3 = await layBang(3, { wsMs: Math.min(14000, conLai - 3000), chotMs: conLai - 2500, boCache: true });
      kho = await ghiKho(k3.rows, k3.stat);
      tom.buoc.push({ b: 3, ms: Date.now() - t0, moiNhat: k3.stat.mocMoiNhat, goi: `${k3.stat.msgs}/${k3.stat.demo || 0}` });
    } catch (e) {
      tom.buoc.push({ b: 3, ms: Date.now() - t0, loi: e && e.message });
    }
  }
  tom.kho = kho;
  return tom;
}

// Giá trị MỚI NHẤT của từng cảm biến (sóng 30 phút/số liệu nên không phải mốc nào cũng có).
async function layTatCa() {
  const khoa = 'tatca';
  const c = docCache(khoa, CACHE_MS);
  if (c) return c;
  const { rows, stat } = await layBangUuTien(1);
  const out = [];
  for (const t of TRAM) {
    const hang = hangBang(rows, t); // mới nhất trước
    if (!hang.length) continue; // thiết bị không trả số liệu -> ẩn trạm (như các trạm khác)
    const moiNhat = (khoaCb) => { for (const h of hang) if (h[khoaCb] != null) return h[khoaCb]; return null; };
    const lay = (cb) => Object.fromEntries(Object.keys(cb).map((k) => [k, moiNhat(k)]));
    const hangGio = hang.find((h) => h.ff != null) || hang[0];
    out.push({
      id: t.id,
      name: t.name,
      nhan: t.nhan,
      fullName: t.fullName,
      viTri: t.viTri,
      coords: { lat: t.lat, lng: t.lng },
      t: hangGio.t, // mili-giây UTC thật của mốc số liệu gió mới nhất
      gio: lay(t.gio.cb),
      haiVan: lay(t.haiVan.cb),
      chuanDoan: stat, // gói nhận, mốc cũ/mới nhất... để dò lỗi khi số liệu chậm
    });
  }
  boNho.set(khoa, { at: Date.now(), data: out });
  return out;
}

// ---------------- Biểu đồ: các yêu cầu POST của trang (cần cookie đăng nhập) ----------------
const BAO_CAO_CACHE_MS = 3 * 60 * 1000;

async function postBaoCao(loai, hour, sdid, cookie) {
  const res = await fetch(`${BASE}/kttv/ajax/report/${loai}?hour=${hour}`, {
    method: 'POST',
    redirect: 'manual',
    headers: {
      'content-type': 'application/x-www-form-urlencoded; charset=UTF-8',
      cookie,
      origin: BASE,
      referer: `${BASE}/kttv/detail.m/view?sid=${TRAM[0].sid}`,
      'x-requested-with': 'XMLHttpRequest',
      'user-agent': UA,
    },
    body: new URLSearchParams({ sdid }).toString(),
    signal: AbortSignal.timeout(10000),
  });
  if (res.status !== 200) throw new Error(`HTTP ${res.status}`); // 302 về trang đăng nhập = phiên hết hạn
  return res.text();
}

async function layBaoCao(loai, hour, sdid, doc) {
  const khoa = `${loai}|${sdid}|${hour}`;
  const c = docCache(khoa, BAO_CAO_CACHE_MS);
  if (c) return c;
  const data = await voiPhien(async (cookie) => doc(await postBaoCao(loai, hour, sdid, cookie)));
  boNho.set(khoa, { at: Date.now(), data });
  return data;
}

// tocdogio: {"err":0,...,"data":[{"name":"Tốc độ gió","l":[ms...],"data":[[tốc độ, hướng],...]}]}
function docTocDoGio(text) {
  const j = JSON.parse(text);
  const g = j && j.data && j.data[0];
  if (!g || !Array.isArray(g.l) || !Array.isArray(g.data)) throw new Error('tocdogio: dữ liệu không đúng dạng');
  const points = [];
  for (let i = 0; i < g.l.length; i++) {
    const d = g.data[i];
    if (!Array.isArray(d)) continue;
    points.push({ t: Number(g.l[i]) - 7 * 3600 * 1000, v: soHoc(d[0]), d: soHoc(d[1]) });
  }
  return points;
}

// mucnuochaivan: {"err":0,...,"data":[{"name":"Mực nước","l":null,"data":[[ms, cm],...]}]}
function docMucNuoc(text) {
  const j = JSON.parse(text);
  const g = j && j.data && j.data[0];
  if (!g || !Array.isArray(g.data)) throw new Error('mucnuochaivan: dữ liệu không đúng dạng');
  return g.data.filter((p) => Array.isArray(p)).map((p) => ({ t: Number(p[0]) - 7 * 3600 * 1000, v: soHoc(p[1]) }));
}

// huonggio: CSV  "Category","< 0.5 m/s","0.5-2 m/s",...  rồi các hàng "N",0,0,44.44,... (% theo cấp tốc độ)
function docHoaGio(text) {
  const dong = text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim().split(/\r?\n/).filter(Boolean);
  const cat = (l) => l.match(/"[^"]*"|[^,]+/g).map((x) => x.replace(/^"|"$/g, '').trim());
  if (dong.length < 2 || !/^category$/i.test(cat(dong[0])[0])) throw new Error('huonggio: dữ liệu không đúng dạng');
  const bins = cat(dong[0]).slice(1);
  const rows = dong.slice(1).map((l) => {
    const c = cat(l);
    return { huong: c[0], v: c.slice(1).map((x) => soHoc(x) ?? 0) };
  });
  return { bins, rows };
}

async function xuLyLoai(loai, hourTho) {
  let hour = parseInt(hourTho, 10);
  if (!GIO_CHO_PHEP.includes(hour)) hour = 24;
  const tram = TRAM[0];
  if (loai === 'gio') return { hour, points: await layBaoCao('tocdogio', hour, tram.gio.thietBi, docTocDoGio) };
  if (loai === 'hoagio') return { hour, ...(await layBaoCao('huonggio', hour, tram.gio.thietBi, docHoaGio)) };
  if (loai === 'mucnuoc') return { hour, points: await layBaoCao('mucnuochaivan', hour, tram.haiVan.thietBi, docMucNuoc) };
  // loai === 'bang': mỗi lần LogDetail là 8 giờ -> 6 giờ: 1 lần, 12 giờ: 2 lần, 24 giờ: 3 lần
  // Song song: lần xin nhiều cửa sổ (12/24 giờ) và lần xin cửa sổ mới nhất (thường đã có sẵn trong bộ nhớ đệm từ popup)
  // để nếu lần nhiều cửa sổ hụt/quá giờ thì vẫn còn số liệu gần nhất để hiển thị.
  const n = Math.ceil(hour / 8);
  const [kqN, kq1] = await Promise.allSettled([layBangUuTien(n), n > 1 ? layBangUuTien(1) : Promise.resolve(null)]);
  const a = kqN.status === 'fulfilled' ? kqN.value : null;
  const b = kq1.status === 'fulfilled' ? kq1.value : null;
  if (!a && !b) throw kqN.reason;
  const tu = Date.now() - hour * 3600 * 1000;
  const coSongHoacDong = (ds) => ds.some((h) => h.hs != null || h.vTP != null || h.tamNhin != null);
  let ds = a ? hangBang(a.rows, tram).filter((h) => h.t >= tu) : [];
  let ganNhat = false;
  if (!coSongHoacDong(ds)) { // không có số liệu hải văn trong khoảng giờ đã chọn -> trả số liệu gần nhất (không lọc theo giờ)
    const nguon = b || a;
    ds = hangBang(nguon.rows, tram);
    ganNhat = true;
  }
  return { hour, ganNhat, rows: ds, chuanDoan: (a || b).stat };
}

const phanHoi = (status, body, cache) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Cache-Control': cache },
});

// Hạn chót chung: Netlify cắt hàm ở ~10 giây và trả lỗi không có chữ "error" -> app chỉ hiện "Không tải được số liệu".
// Tự cắt ở 9 giây để luôn trả JSON có lý do và nhật ký chẩn đoán.
const quaGio = (ms) => new Promise((_, tu) => setTimeout(() => tu(new Error('kttvtudong: quá thời gian xử lý (máy chủ kttvtudong trả lời chậm hoặc không trả lời)')), ms));

export default async (req) => {
  const q = req && req.url ? new URL(req.url).searchParams : new URLSearchParams();
  const loai = q.get('loai');
  try {
    if (['bang', 'gio', 'hoagio', 'mucnuoc'].includes(loai)) {
      return phanHoi(200, await Promise.race([xuLyLoai(loai, q.get('hour')), quaGio(HAN_CHOT_MS + 400)]), 'public, max-age=180');
    }
    return phanHoi(200, await Promise.race([layTatCa(), quaGio(HAN_CHOT_MS + 400)]), 'public, max-age=120');
  } catch (e) {
    console.error('[kttvtudong] Lỗi:', e.message, JSON.stringify(nhatKyCuoi));
    // Trạm đã có số liệu tốt trước đó (dù hết hạn bộ nhớ đệm): vẫn trả để bản đồ không mất trạm; popup tự cảnh báo số liệu cũ.
    const cu = !loai && boNho.get('tatca');
    if (cu && cu.data && cu.data.length) return phanHoi(200, cu.data, 'no-store');
    return phanHoi(502, { error: e.message, chuanDoan: nhatKyCuoi }, 'no-store');
  }
};
