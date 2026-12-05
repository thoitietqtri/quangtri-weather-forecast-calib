// netlify/functions/kttvtudong.js
//
// Trạm đo gió + hải văn tự động trên kttvtudong.com (hiện có: CẢNG QUẢNG TRẠCH 1, Mũi Độc, Hòn La).
//
// Trang web này nạp số liệu "Bảng tin" qua WebSocket, không có API REST công khai. Cách lấy
// (làm đúng như trình duyệt):
//   1) GET  /admin  -> lấy cookie phiên + các ô ẩn của ASP.NET WebForms (__VIEWSTATE, ...).
//   2) POST /admin  -> đăng nhập (ctl29$username, ctl29$password, ctl29$butSigns) -> 302 + cookie "prweb".
//   3) Mở wss://.../api/crm/connect kèm cookie, gửi {"Ctr":"Online",...} rồi {"Ctr":"Home",...}
//      -> máy chủ trả gói "hometb" đầu tiên: mảng các thiết bị { id, data:[{ts, se, v, t}] }.
//   4) Lấy đúng 2 thiết bị của trạm: 2524 (gió) và 2525 (hải văn), ghép theo mã cảm biến `se`.
//
// Quy ước thời gian: `ts` (giây) là GIỜ VIỆT NAM ghi như giờ UTC -> trừ 7 giờ ra mili-giây UTC thật.
// Các cảm biến TGXH* (t = 3) lưu thẳng mốc UTC thật (giây).
//
// Tài khoản đăng nhập KHÔNG để trong mã: đặt 2 biến môi trường trên Netlify
//   KTTVTUDONG_USER, KTTVTUDONG_PASS
// Biến tùy chọn KTTVTUDONG_BASE (mặc định https://kttvtudong.com) chỉ dùng khi thử nghiệm.
//
// Trả về:
//   (mặc định)         mảng các trạm [{ id, name, fullName, viTri, coords, t, gio:{...}, haiVan:{...} }];
//                      giá trị thiếu = null. Lỗi -> { error } (app bỏ qua, không hiện trạm).
//   ?loai=gio&hour=24  chuỗi gió 10 phút: { hour, points:[{ t (ms UTC thật), v (m/s), d (độ) }] }
//   ?loai=hoagio&hour=24 hoa gió: { hour, bins:[tên cấp tốc độ], rows:[{ huong, v:[% theo từng cấp] }] }
//
// Hai nhánh ?loai= gọi các yêu cầu biểu đồ của trang (POST /kttv/ajax/report/tocdogio | huonggio,
// form `sdid` = mã thiết bị gió, query `hour` = số giờ), dùng chung phiên đăng nhập ở trên.

import WebSocket from 'ws';

const BASE = (process.env.KTTVTUDONG_BASE || 'https://kttvtudong.com').replace(/\/+$/, '');
const WS_URL = `${BASE.replace(/^http/i, 'ws')}/api/crm/connect`;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36';
const CACHE_MS = 2 * 60 * 1000; // kết quả giữ 2 phút — nhiều người xem cũng chỉ gọi nguồn 1 lần/2 phút
const WS_TIMEOUT_MS = 8000;

// ---- Danh sách trạm: mã thiết bị và mã cảm biến (đã đối chiếu với thẻ trên trang lúc 16:10–16:30 04/12/2026) ----
const TRAM = [
  {
    id: 'kttvtudong_503',
    sid: 503, // mã trang chi tiết: /kttv/detail.m/view?sid=503
    name: 'Cảng Quảng Trạch 1',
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
      cb: { h: 10033, hs: 10034, tp: 10035, hmax: 10036, vTP: 10037, dirTP: 10038, ac: 10042, tamNhin: 10058 },
      laGio: [],
    },
  },
];

let cookieCache = ''; // cookie phiên dùng lại giữa các lần gọi (khi function còn "ấm")
let ketQuaCache = { at: 0, data: null };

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

// Mở WebSocket, trả về mảng thiết bị của gói "hometb" đầu tiên; hết hạn/chưa đăng nhập -> reject.
function layGoiHome(cookie) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(WS_URL, { headers: { Cookie: cookie, Origin: BASE, 'User-Agent': UA } });
    let xong = false;
    const ketThuc = (fn, v) => {
      if (xong) return;
      xong = true;
      clearTimeout(timer);
      try { ws.terminate(); } catch { /* bỏ qua */ }
      fn(v);
    };
    const timer = setTimeout(() => ketThuc(reject, new Error('kttvtudong: hết thời gian chờ số liệu (có thể phiên đăng nhập đã hết hạn)')), WS_TIMEOUT_MS);
    // Trình duyệt gửi "Online" rồi "Home"; không chắc máy chủ có gói báo "đã kết nối" nên gửi Home ngay
    // khi có gói đầu tiên hoặc sau 400 ms (tùy cái nào tới trước).
    let daGuiHome = false;
    const guiHome = () => {
      if (daGuiHome || ws.readyState !== WebSocket.OPEN) return;
      daGuiHome = true;
      ws.send(JSON.stringify({ Ctr: 'Home', Message: '', Times: 0 }));
    };
    ws.on('open', () => {
      ws.send(JSON.stringify({ Ctr: 'Online', Message: `${BASE}/kttv` }));
      setTimeout(guiHome, 400);
    });
    ws.on('message', (buf) => {
      let m;
      try { m = JSON.parse(buf.toString()); } catch { return; }
      if (m.msg === 'hometb' && Array.isArray(m.data) && m.data.length && m.data[0] && Array.isArray(m.data[0].data)) {
        ketThuc(resolve, m.data); // gói đầy đủ (các gói sau chỉ là cập nhật lẻ từng cảm biến)
      } else {
        guiHome();
      }
    });
    ws.on('error', (e) => ketThuc(reject, e));
    ws.on('close', () => ketThuc(reject, new Error('kttvtudong: kết nối bị đóng trước khi có số liệu')));
  });
}

const soHoc = (v) => {
  if (v === '' || v == null) return null;
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : null;
};

// Ghép giá trị của 1 thiết bị theo bảng mã cảm biến; trả { giaTri, ts }.
function ghepThietBi(goiTheoThietBi, cauHinh) {
  const dsCb = goiTheoThietBi.get(cauHinh.thietBi) || [];
  const theoSe = new Map(dsCb.map((c) => [String(c.se), c]));
  const giaTri = {};
  let ts = null;
  for (const [khoa, se] of Object.entries(cauHinh.cb)) {
    const c = theoSe.get(String(se));
    let v = c ? soHoc(c.v) : null;
    if (c && ts == null && c.ts) ts = Number(c.ts);
    if (v != null && cauHinh.laGio.includes(khoa)) v = Math.round(v) * 1000; // giây UTC thật -> mili-giây
    giaTri[khoa] = v;
  }
  return { giaTri, ts };
}

function dungKetQua(goi) {
  const theoThietBi = new Map(goi.map((d) => [String(d.id), d.data || []]));
  const out = [];
  for (const t of TRAM) {
    const g = ghepThietBi(theoThietBi, t.gio);
    const h = ghepThietBi(theoThietBi, t.haiVan);
    const ts = g.ts ?? h.ts;
    const coSo = Object.values(g.giaTri).concat(Object.values(h.giaTri)).some((v) => v != null);
    if (!coSo) continue; // thiết bị không trả số liệu -> ẩn trạm (như các trạm khác)
    out.push({
      id: t.id,
      name: t.name,
      fullName: t.fullName,
      viTri: t.viTri,
      coords: { lat: t.lat, lng: t.lng },
      t: ts != null ? (ts - 7 * 3600) * 1000 : null, // mili-giây UTC thật của mốc số liệu
      gio: g.giaTri,
      haiVan: h.giaTri,
    });
  }
  return out;
}

// ---- Lịch sử gió: các yêu cầu biểu đồ của trang (POST, cần cookie đăng nhập) ----
const HOUR_CHO_PHEP = [6, 12, 24];
const baoCaoCache = new Map(); // `${loai}|${hour}` -> { at, data }
const BAO_CAO_CACHE_MS = 3 * 60 * 1000;

async function postBaoCao(loai, hour, cookie) {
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
    body: new URLSearchParams({ sdid: TRAM[0].gio.thietBi }).toString(),
    signal: AbortSignal.timeout(10000),
  });
  if (res.status !== 200) throw new Error(`HTTP ${res.status}`); // 302 về trang đăng nhập = phiên hết hạn
  return res.text();
}

// Gọi 1 báo cáo; nếu phản hồi không đúng dạng (phiên hết hạn) thì đăng nhập lại, thử thêm 1 lần.
async function layBaoCao(loai, hour, doc) {
  const khoa = `${loai}|${hour}`;
  const c = baoCaoCache.get(khoa);
  if (c && Date.now() - c.at < BAO_CAO_CACHE_MS) return c.data;
  const thu = async () => doc(await postBaoCao(loai, hour, cookieCache));
  let data;
  try {
    if (!cookieCache) throw new Error('chưa có phiên');
    data = await thu();
  } catch {
    cookieCache = await dangNhap();
    data = await thu();
  }
  baoCaoCache.set(khoa, { at: Date.now(), data });
  return data;
}

// tocdogio: {"err":0,...,"data":[{"name":"Tốc độ gió","l":[ms...],"data":[[tốc độ, hướng],...]}]}
// `l` là giờ VN ghi như UTC (mili-giây) -> trừ 7 giờ ra mốc UTC thật.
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

async function xuLyBaoCao(loai, hourTho) {
  let hour = parseInt(hourTho, 10);
  if (!HOUR_CHO_PHEP.includes(hour)) hour = 24;
  if (loai === 'gio') return { hour, points: await layBaoCao('tocdogio', hour, docTocDoGio) };
  return { hour, ...(await layBaoCao('huonggio', hour, docHoaGio)) };
}

async function layTatCa() {
  if (ketQuaCache.data && Date.now() - ketQuaCache.at < CACHE_MS) return ketQuaCache.data;
  let goi;
  if (cookieCache) {
    try { goi = await layGoiHome(cookieCache); } catch { cookieCache = ''; } // cookie cũ hết hạn -> đăng nhập lại
  }
  if (!goi) {
    cookieCache = await dangNhap();
    goi = await layGoiHome(cookieCache);
  }
  const data = dungKetQua(goi);
  ketQuaCache = { at: Date.now(), data };
  return data;
}

const rep = (status, body, cache) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Cache-Control': cache },
});

export default async (req) => {
  try {
    const q = req && req.url ? new URL(req.url).searchParams : new URLSearchParams();
    const loai = q.get('loai');
    if (loai === 'gio' || loai === 'hoagio') return rep(200, await xuLyBaoCao(loai, q.get('hour')), 'public, max-age=180');
    return rep(200, await layTatCa(), 'public, max-age=120');
  } catch (e) {
    console.error('[kttvtudong] Lỗi:', e.message);
    return rep(502, { error: e.message }, 'no-store');
  }
};
