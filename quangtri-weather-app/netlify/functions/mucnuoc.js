// netlify/functions/mucnuoc.js
//
// Lấy mực nước thực đo từ 2 hệ thống — KTTV (API solieu.php, giống mưa nhưng
// ten_table="mucnuoc_oday", tinhtong=0) và VRain (mucnuoc.vrain.vn, HOÀN
// TOÀN KHÁC với VRain đo mưa — tên miền, tài khoản, API riêng).
//
// KHÁC VỚI MƯA: mực nước là giá trị TỨC THỜI, không cộng dồn được. Nên ở
// đây tính "mức thay đổi" (hiện tại - giá trị Nh trước) cho từng thời đoạn,
// thay vì tổng cộng dồn.

const KTTV_BASE_URL = 'http://203.209.181.170:2018/API_TTB/JSON/solieu.php';
const WINDOWS_H = [1, 3, 6, 12, 24, 48, 72];
const MAX_WINDOW_H = 72;

// ============ 17 trạm KTTV — đã có sẵn matram + toạ độ thật (WGS84) ============
const KTTV_STATIONS = [
  { matram: '559200', name: 'Trường Sơn', lat: 17.2169, lng: 106.454 },
  { matram: '557600', name: 'Đồng Hới', lat: 17.472, lng: 106.626 },
  { matram: '556100', name: 'Lệ Thủy', lat: 17.217, lng: 106.783 },
  { matram: '555900', name: 'Tân Lâm', lat: 17.9128, lng: 106.234 },
  { matram: '555800', name: 'Tân Mỹ', lat: 17.7075, lng: 106.482 },
  { matram: '555700', name: 'Phong Nha', lat: 17.615, lng: 106.316 },
  { matram: '555500', name: 'Kiến Giang', lat: 17.117, lng: 106.75 },
  { matram: '555400', name: 'Mai Hóa', lat: 17.823, lng: 106.186 },
  { matram: '555300', name: 'Đông Tâm', lat: 17.917, lng: 106.0 },
  { matram: '555200', name: 'Đầu Mầu', lat: 16.7833, lng: 106.917 },
  { matram: '555100', name: 'Mỹ Chánh', lat: 16.6, lng: 107.267 },
  { matram: '555000', name: 'Hiền Lương', lat: 17.006, lng: 107.055 },
  { matram: '554900', name: 'Gia Vòng', lat: 16.9564, lng: 106.951 },
  { matram: '554800', name: 'Cửa Việt', lat: 16.8883, lng: 107.163 },
  { matram: '554700', name: 'Đông Hà', lat: 16.8233, lng: 107.079 },
  { matram: '554600', name: 'Thạch Hãn', lat: 16.7336, lng: 107.153 },
  { matram: '554500', name: 'Dakrong', lat: 16.6575, lng: 106.815 },
];

// ============ 16 trạm VRain mực nước — toạ độ CHÍNH THỨC do anh Hudson
// cung cấp trực tiếp (file Tọa_độ_trạm_mục_nước_Vrain.xlsx) — không qua
// tính chuyển đổi hệ toạ độ nữa, đáng tin cậy hơn bản tự convert trước đó.
// ============ 16 trạm VRain mực nước — CHÌA KHOÁ (key) phải giữ NGUYÊN VĂN
// đúng tên VRain thực sự trả về (dùng để đối chiếu dữ liệu) — KHÔNG được rút
// gọn ở đây, dù chỉ khác 1 chữ cũng làm mất trạm đó âm thầm không báo lỗi.
// Muốn hiển thị tên ngắn gọn cho người xem, dùng trường "displayName" riêng
// (an toàn để đổi tuỳ ý, không ảnh hưởng đến việc đối chiếu dữ liệu).
const VRAIN_MUCNUOC_COORDS = {
  'Cam Tuyền': { lat: 16.813958, lng: 106.990685, displayName: 'Cam Tuyền' },
  'Cây Da': { lat: 16.69245, lng: 107.29286, displayName: 'Cây Da' },
  'Cầu Bến Quan': { lat: 17.017347, lng: 106.909303, displayName: 'Bến Quan' },
  'Hàm Ninh': { lat: 17.353189, lng: 106.673588, displayName: 'Hàm Ninh' },
  'Hải Tân': { lat: 16.652225, lng: 107.317347, displayName: 'Hải Tân' },
  'NQL vận hành hồ Nam Thạch Hãn': { lat: 16.694444, lng: 107.145278, displayName: 'Hồ Nam Thạch Hãn' },
  'Quảng Thanh': { lat: 17.754514, lng: 106.392017, displayName: 'Quảng Thanh' },
  'Triệu Đại': { lat: 16.83263, lng: 107.176, displayName: 'Triệu Đại' },
  'Triệu Độ': { lat: 16.8392, lng: 107.12947, displayName: 'Triệu Độ' },
  'Trạm Thủy văn Lý Hòa': { lat: 17.632823, lng: 106.516056, displayName: 'Lý Hòa' },
  'Trạm Thủy văn Roòn': { lat: 17.893153, lng: 106.424542, displayName: 'Roòn' },
  'Trạm Thủy văn Rào Nan': { lat: 17.769464, lng: 106.188409, displayName: 'Rào Nan' },
  'Trạm thủy văn Liên Trạch': { lat: 17.6792, lng: 106.394843, displayName: 'Liên Trạch' },
  'Vĩnh Phước': { lat: 16.777778, lng: 107.120278, displayName: 'Vĩnh Phước' },
  'Đầu mối HCN Trúc Kinh': { lat: 16.879722, lng: 107.063611, displayName: 'Hồ Trúc Kinh' },
  'Đầu mối HCN Ái Tử': { lat: 16.76475, lng: 107.129889, displayName: 'Hồ Ái Tử' },
};

// ============ 2 trạm mực nước MỚI từ hệ thống vfass (quangtri.vfass.vn) —
// dùng CHUNG cơ chế đăng nhập với VRain (xác nhận qua thực tế) nhưng khác
// tên miền/tổ chức/API version — đợt bổ sung 09/2026, anh Hudson xác nhận
// tên hiển thị rút gọn. Trạm mới, CHƯA có cấp báo động chính thức — để
// trống (chưa phân cấp) cho đến khi có ngưỡng cụ thể.
const VFASS_STATIONS = [
  { id: '841697046160', displayName: 'Trường Sơn 2', lat: 17.209778, lng: 106.459639 },
  { id: '841697046673', displayName: 'Kim Ngân', lat: 17.093444, lng: 106.756306 },
];

// Dakrong 2 — trạm mới lắp (19/09/2026), TOẠ ĐỘ đã có nhưng CHƯA lên hệ
// thống vfass nên chưa có mã trạm (id) thật để khớp cứng như 2 trạm trên.
// Dò tìm theo TÊN (chứa "dakrong"/"đakrông", không phân biệt dấu/hoa
// thường) trong toàn bộ phản hồi API — tự động nhận diện ngay khi trạm
// này thật sự xuất hiện, không cần sửa code thêm lần nữa. Nếu sau khi lên
// hệ thống mà vẫn không tự hiện, xin mã id thật từ Hudson và thêm thẳng
// vào VFASS_STATIONS ở trên (theo đúng mẫu 2 trạm kia) sẽ chắc chắn hơn.
// Cầu Khe Luồi, Hướng Hiệp — trạm "Dakrong 2" đã lên hệ thống vfass chính
// thức (21/09/2026), đổi tên hiển thị theo yêu cầu anh Hudson.
const VFASS_DAKRONG2 = { displayName: 'Dackrong - Plan', lat: 16.682778, lng: 106.884722 };
function laDakrong2(ten) {
  const s = String(ten || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return s.includes('khe luoi');
}

// ============ Cấp báo động / ngưỡng nguy hiểm — key dùng ĐÚNG mã trạm
// (matram cho KTTV) hoặc đúng tên đối chiếu VRain (giữ nguyên như trong
// VRAIN_MUCNUOC_COORDS, KHÔNG dùng displayName). Trạm không có entry ở đây
// = trạm hồ chứa, không phân cấp (theo đúng yêu cầu anh Hudson).
//   type 'official' — có quyết định cấp báo động chính thức (BĐI/II/III).
//   type 'custom'   — chưa có quyết định, dùng ngưỡng tự quy định thực tế.
const ALERT_THRESHOLDS = {
  // --- KTTV (key = matram) — CÓ cấp báo động chính thức ---
  '555300': { type: 'official', bd1: 7, bd2: 13, bd3: 16, luLichSu: 18.45 },        // Đông Tâm
  '555400': { type: 'official', bd1: 3, bd2: 5, bd3: 6.5, luLichSu: 9.47 },         // Mai Hóa
  '555800': { type: 'official', bd1: 1.1, bd2: 1.3, bd3: 1.5, luLichSu: 2.79 },     // Tân Mỹ
  '557600': { type: 'official', bd1: 1, bd2: 1.5, bd3: 2, luLichSu: 2.64 },         // Đồng Hới
  '555500': { type: 'official', bd1: 8, bd2: 11, bd3: 13, luLichSu: 17.71 },        // Kiến Giang
  '556100': { type: 'official', bd1: 1.2, bd2: 2.2, bd3: 2.7, luLichSu: 4.88 },     // Lệ Thủy
  '555700': { type: 'official', bd1: 3.5, bd2: 5, bd3: 6.5, luLichSu: 8.98 },       // Phong Nha
  '554900': { type: 'official', bd1: 5, bd2: 8, bd3: 11, luLichSu: 17.41 },         // Gia Vòng
  '555000': { type: 'official', bd1: 1, bd2: 2, bd3: 2.5, luLichSu: 2.96 },         // Hiền Lương
  '555200': { type: 'official', bd1: 21, bd2: 22.5, bd3: 23.5, luLichSu: 25.62 },   // Đầu Mầu
  '554700': { type: 'official', bd1: 2, bd2: 3, bd3: 4, luLichSu: 5.36 },           // Đông Hà
  '554500': { type: 'official', bd1: 29.5, bd2: 31.5, bd3: 33.5, luLichSu: 41.42 }, // Dakrong
  // Dackrong - Plan (Cầu Khe Luồi, Hướng Hiệp) — CHƯA có ngưỡng chính thức,
  // nội suy từ trạm Dakrong KTTV trừ đi 7m (anh Hudson tính toán, 21/09/2026).
  DAKRONG2_KHELUOI: { type: 'official', bd1: 22.5, bd2: 24.5, bd3: 26.5, luLichSu: 34.42 },
  '554600': { type: 'official', bd1: 3, bd2: 4.5, bd3: 6, luLichSu: 7.4 },          // Thạch Hãn
  '554800': { type: 'official', bd1: 1, bd2: 1.5, bd3: 2, luLichSu: 2.72 },         // Cửa Việt
  '555100': { type: 'official', bd1: 2.5, bd2: 4, bd3: 5.3, luLichSu: 6.81 },       // Mỹ Chánh

  // --- KTTV (key = matram) — ngưỡng tự quy định ---
  '555900': { type: 'custom', binhThuongMax: 15.0, nguyHiemMin: 18.0, luLichSu: 31.27 }, // Tân Lâm
  '559200': { type: 'custom', binhThuongMax: 21.0, nguyHiemMin: 23.0, luLichSu: 30.46 }, // Trường Sơn

  // --- VRain (key = tên đối chiếu gốc) — CÓ cấp báo động chính thức ---
  'Trạm Thủy văn Roòn': { type: 'official', bd1: 1.3, bd2: 2.1, bd3: 2.7 },
  'Trạm Thủy văn Rào Nan': { type: 'official', bd1: 28.5, bd2: 31, bd3: 33 },
  'Quảng Thanh': { type: 'official', bd1: 1.2, bd2: 2.1, bd3: 2.7, luLichSu: 3.83 },
  'Trạm Thủy văn Lý Hòa': { type: 'official', bd1: 1.2, bd2: 2, bd3: 2.6 },
  'Hàm Ninh': { type: 'official', bd1: 1.2, bd2: 2, bd3: 2.6, luLichSu: 4.48 },
  'Cầu Bến Quan': { type: 'official', bd1: 6, bd2: 7.5, bd3: 8.5, luLichSu: 13.02 }, // +2m so với gốc theo yêu cầu anh Hudson (24/09/2026, đã sửa chuaCoToaDoi từ lần trừ nhầm)
  'Hải Tân': { type: 'official', bd1: 1.8, bd2: 2.8, bd3: 3.4, luLichSu: 3.93 },

  // --- VRain (key = tên đối chiếu gốc) — ngưỡng tự quy định ---
  'Trạm thủy văn Liên Trạch': { type: 'custom', binhThuongMax: 1.5, nguyHiemMin: 2.5, luLichSu: 6.31 },
  'Cam Tuyền': { type: 'custom', binhThuongMax: 5.0, nguyHiemMin: 6.0 },
  'Vĩnh Phước': { type: 'custom', binhThuongMax: 3.0, nguyHiemMin: 4.0 },
  'Triệu Độ': { type: 'custom', binhThuongMax: 1.0, nguyHiemMin: 1.6 },
  'Triệu Đại': { type: 'custom', binhThuongMax: 1.1, nguyHiemMin: 1.7 },
  'Cây Da': { type: 'custom', binhThuongMax: 1.2, nguyHiemMin: 1.8 },

  // --- vfass (key = id trạm) — theo tính toán anh Hudson (17/09/2026):
  // Trường Sơn 2 = lấy đúng ngưỡng trạm Trường Sơn; Kim Ngân = ngưỡng Kiến
  // Giang + 4.87m.
  '841697046160': { type: 'custom', binhThuongMax: 21.0, nguyHiemMin: 23.0 }, // Trường Sơn 2 (= Trường Sơn)
  '841697046673': { type: 'official', bd1: 12.87, bd2: 15.87, bd3: 17.87 },   // Kim Ngân (= Kiến Giang + 4.87m)
};

// Thứ tự ưu tiên hiển thị: có cấp báo động chính thức -> có ngưỡng tự quy
// định -> không phân cấp (hồ chứa), theo đúng yêu cầu anh Hudson.
function alertPriority(alertInfo) {
  if (!alertInfo) return 2;
  return alertInfo.type === 'official' ? 0 : 1;
}

const VRAIN_MN_BASE_URL = 'https://mucnuoc.vrain.vn';
const VRAIN_MN_LOGIN_URL = `${VRAIN_MN_BASE_URL}/api/vwater/public/v1/login`;
const VRAIN_MN_DETAILS_URL = `${VRAIN_MN_BASE_URL}/d/vwater/private/v1/stats/details`;
// Tài khoản đăng nhập lấy từ biến môi trường Netlify (KHÔNG ghi cứng trong mã nguồn).
const VRAIN_MN_USERNAME = process.env.VRAIN_MN_USER;
const VRAIN_MN_PASSWORD = process.env.VRAIN_MN_PASS;
const VRAIN_MN_GROUP_ID = '182';

const VFASS_BASE_URL = 'https://quangtri.vfass.vn';
const VFASS_LOGIN_URL = `${VFASS_BASE_URL}/api/vrain/public/v1/login`;
const VFASS_DETAILS_URL = `${VFASS_BASE_URL}/d/vwater/private/v2/stats/details`; // từ 20/11/2026: đường dữ liệu /api/ -> /d/ (đăng nhập giữ nguyên)
const VFASS_USERNAME = process.env.VFASS_USER;
const VFASS_PASSWORD = process.env.VFASS_PASS;
const VFASS_ORG_UUID = 'f3813533-b653-4d16-945b-8359f26d6b62';

// ĐỊNH DẠNG MỚI CỦA VRAIN (từ 20/11/2026): { stations:[{id,name,...}], rows:[{t, ts, v:[...]}] }
// (v[i] là giá trị của stations[i]; null = không có số liệu). Hàm này đổi về dạng cũ
// [{ timePoint, ts, stations:[{id,name,depth}] }] để phần xử lý phía sau không phải sửa.
function statsOf(data) {
  if (data && Array.isArray(data.stats)) return data.stats; // định dạng cũ
  const st = (data && data.stations) || [];
  return ((data && data.rows) || []).map((r) => ({
    timePoint: r.t,
    ts: r.ts,
    stations: st
      .map((s, i) => ({ id: s.id, name: s.name, area: s.area, waterStationType: s.waterStationType, depth: (r.v || [])[i] }))
      .filter((x) => x.depth !== null && x.depth !== undefined),
  }));
}

// Gọi API dữ liệu vfass. Nếu đường mới /d/ trả 404 thì thử lại đường cũ /api/ (phòng khi vfass chưa đổi hết).
async function vfassGet(url, init) {
  const res = await fetchWithTimeout(url, init, 8000);
  if (res.status === 404 && url.includes('/d/vwater/')) {
    return fetchWithTimeout(url.replace('/d/vwater/', '/api/vwater/'), init, 8000);
  }
  return res;
}
function vnNow() {
  return new Date(Date.now() + 7 * 3600 * 1000);
}
function fmtVN(d) {
  return d.toISOString().slice(0, 19).replace('T', ' ');
}
function fetchWithTimeout(url, opts = {}, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { ...opts, signal: controller.signal }).finally(() => clearTimeout(timer));
}

// Phân tích thời gian VRain — dữ liệu thô có thể là epoch (ms/s) hoặc chuỗi
// nhiều định dạng khác nhau. Đã xác nhận qua log thật: hệ mực nước VRain trả
// về dạng "HH:mm DD/MM" (KHÔNG có năm, giờ:phút trước, ngày/tháng sau — khác
// hẳn định dạng chuẩn) — cần tự suy ra năm (dùng năm hiện tại, đủ an toàn vì
// khoảng lấy dữ liệu chỉ trải dài vài ngày gần đây, không lệch năm).
function parseVrainTimestamp(tRaw) {
  if (tRaw == null) return NaN;
  if (typeof tRaw === 'number') {
    return tRaw > 10 ** 11 ? tRaw : tRaw * 1000; // ms nếu số lớn, ngược chuaCoToaDoi coi là giây
  }
  const s = String(tRaw).trim();
  if (/^\d{9,16}$/.test(s)) {
    const n = Number(s);
    return n > 10 ** 11 ? n : n * 1000;
  }
  // "2026-11-18T20:00:00" (trường "ts" của VRain từ 20/11/2026) là giờ Việt Nam, không có múi giờ.
  const mISO = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(s);
  if (mISO) return Date.UTC(+mISO[1], +mISO[2] - 1, +mISO[3], +mISO[4], +mISO[5], +(mISO[6] || 0)) - 7 * 3600 * 1000;
  const mHM = /^(\d{1,2}):(\d{2})\s+(\d{1,2})\/(\d{1,2})$/.exec(s);
  if (mHM) {
    const [, hh, mm, dd, mo] = mHM;
    const year = new Date().getFullYear();
    // Dựng mốc UTC từ giờ VN local (VN = UTC+7) — trừ 7 giờ để ra đúng UTC.
    return Date.UTC(year, Number(mo) - 1, Number(dd), Number(hh), Number(mm)) - 7 * 3600 * 1000;
  }
  const t = new Date(s.replace(' ', 'T')).getTime();
  return Number.isFinite(t) ? t : NaN;
}

// ============ KTTV ============
async function fetchKttvStation(station) {
  const end = vnNow();
  const start = new Date(end.getTime() - (MAX_WINDOW_H + 1) * 3600 * 1000);
  const url = `${KTTV_BASE_URL}?matram=${station.matram}&ten_table=mucnuoc_oday&sophut=60&tinhtong=0`
    + `&thoigianbd='${fmtVN(start)}'&thoigiankt='${fmtVN(end)}'`;
  try {
    const res = await fetchWithTimeout(url, {}, 8000);
    if (!res.ok) return null;
    const js = await res.json();
    if (!Array.isArray(js) || js.length === 0) return null;
    // time -> value (Solieu), sắp theo thời gian tăng dần
    const series = js
      .map((r) => ({ t: new Date(`${r.Thoigian_SL}Z`.replace(' ', 'T')).getTime() - 7 * 3600 * 1000, v: parseFloat(r.Solieu) }))
      .filter((r) => Number.isFinite(r.v))
      .sort((a, b) => a.t - b.t);

    // Lấy thêm giá trị 10 phút gần nhất — CHỈ để "hiện tại" tươi hơn trên
    // popup bản đồ, không thay cả chuỗi lịch sử (bảng số liệu vẫn theo giờ).
    try {
      const start10p = new Date(end.getTime() - 3 * 3600 * 1000);
      const url10p = `${KTTV_BASE_URL}?matram=${station.matram}&ten_table=mucnuoc_oday&sophut=10&tinhtong=0`
        + `&thoigianbd='${fmtVN(start10p)}'&thoigiankt='${fmtVN(end)}'`;
      const res10p = await fetchWithTimeout(url10p, {}, 6000);
      if (res10p.ok) {
        const js10p = await res10p.json();
        if (Array.isArray(js10p) && js10p.length > 0) {
          const gan_nhat = js10p
            .map((r) => ({ t: new Date(`${r.Thoigian_SL}Z`.replace(' ', 'T')).getTime() - 7 * 3600 * 1000, v: parseFloat(r.Solieu) }))
            .filter((r) => Number.isFinite(r.v))
            .sort((a, b) => a.t - b.t)
            .pop();
          if (gan_nhat && (series.length === 0 || gan_nhat.t >= series[series.length - 1].t)) {
            series.push(gan_nhat);
          }
        }
      }
    } catch (e) {
      console.error(`[mucnuoc][kttv] Lỗi lấy giá trị 10 phút cho ${station.name} (không nghiêm trọng):`, e.message);
    }

    return buildStationResult(station.name, station.lat, station.lng, `kttv_${station.matram}`, series, ALERT_THRESHOLDS[station.matram] || null);
  } catch (e) {
    return null;
  }
}

// ============ VRain mực nước (đăng nhập + lấy 1 lượt cho toàn bộ nhóm trạm) ============
async function vrainMnLogin() {
  if (!VRAIN_MN_USERNAME || !VRAIN_MN_PASSWORD) throw new Error('Thiếu biến môi trường VRAIN_MN_USER / VRAIN_MN_PASS trên Netlify');
  // Gửi ĐẦY ĐỦ header giống hệt bản Python gốc đã chạy được — server VRain
  // có vẻ kiểm tra các header này (thiếu là bị từ chối 400).
  const res = await fetchWithTimeout(VRAIN_MN_LOGIN_URL, {
    method: 'POST',
    headers: {
      'accept': 'application/json, text/plain, */*',
      'content-type': 'application/json;charset=UTF-8',
      'origin': VRAIN_MN_BASE_URL,
      'referer': `${VRAIN_MN_BASE_URL}/home/${VRAIN_MN_GROUP_ID}/details`,
      'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      'x-vrain-user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
    },
    body: JSON.stringify({ username: VRAIN_MN_USERNAME, password: VRAIN_MN_PASSWORD }),
  }, 8000);
  if (!res.ok) {
    const bodyText = await res.text().catch(() => '');
    throw new Error(`VRain mực nước đăng nhập lỗi HTTP ${res.status} - ${bodyText.slice(0, 200)}`);
  }
  // Đọc cookie sid — thử cả 2 cách vì môi trường Node/Netlify có thể khác
  // nhau cách trả về header set-cookie (1 chuỗi hay nhiều dòng).
  let setCookieRaw = '';
  if (typeof res.headers.getSetCookie === 'function') {
    setCookieRaw = res.headers.getSetCookie().join('; ');
  } else {
    setCookieRaw = res.headers.get('set-cookie') || '';
  }
  const m = /sid=([^;]+)/.exec(setCookieRaw);
  if (m) return m[1];
  const body = await res.json().catch(() => ({}));
  const sid = body.sid || body.token || body?.data?.sid;
  if (!sid) throw new Error('VRain mực nước đăng nhập không trả về sid');
  return sid;
}

function vrainValueFromStation(st) {
  for (const key of ['depth', 'value', 'level', 'muc', 'water']) {
    if (st[key] != null) return parseFloat(st[key]);
  }
  for (const k of Object.keys(st)) {
    const lk = k.toLowerCase();
    if (['depth', 'value', 'level', 'muc', 'water'].some((x) => lk.includes(x))) {
      const v = parseFloat(st[k]);
      if (Number.isFinite(v)) return v;
    }
  }
  return null;
}

// Chuẩn hoá tên trạm để so khớp MỀM DẺO — tránh lỗi khớp CHÍNH XÁC TUYỆT
// ĐỐI (đã gây mất trạm "Rào Nan" vì tên API thật trả về khác đôi chút so
// với khoá trong VRAIN_MUCNUOC_COORDS).
function chuanHoaTenTramMN(raw) {
  let s = String(raw).replace(/Đ/g, 'D').replace(/đ/g, 'd');
  s = s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  s = s.replace(/\b(tram|thuy\s*van|thuy\s*dien|dau\s*moi|ho|dap|cau)\b/g, ' ');
  s = s.replace(/[^a-z0-9]+/g, ' ').trim();
  return s;
}
function timSeriesMemDeo(seriesByName, matchName) {
  if (seriesByName[matchName]) return seriesByName[matchName];
  const target = chuanHoaTenTramMN(matchName);
  if (!target) return null;
  for (const [tenThat, series] of Object.entries(seriesByName)) {
    const chuanHoa = chuanHoaTenTramMN(tenThat);
    if (chuanHoa && (chuanHoa === target || chuanHoa.includes(target) || target.includes(chuanHoa))) {
      return series;
    }
  }
  return null;
}

async function fetchVrainMnAll() {
  const sid = await vrainMnLogin();
  const end = vnNow();
  const start = new Date(end.getTime() - (MAX_WINDOW_H + 1) * 3600 * 1000);
  const dateFrom = fmtVN(start).slice(0, 10);
  const dateTo = fmtVN(end).slice(0, 10);
  const url = `${VRAIN_MN_DETAILS_URL}?groupID=${VRAIN_MN_GROUP_ID}&from=${dateFrom}&to=${dateTo}&interval=1&sid=${sid}`; // từ 20/11/2026: đường /d/ và tham số interval=1 (1 giờ)
  const vrMnInit = {
    headers: {
      Cookie: `sid=${sid}`,
      'accept': 'application/json, text/plain, */*',
      'referer': `${VRAIN_MN_BASE_URL}/home/${VRAIN_MN_GROUP_ID}/details`,
      'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      'x-vrain-user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
    },
  };
  const res = await fetchWithTimeout(url, vrMnInit, 8000);
  if (!res.ok) throw new Error(`VRain mực nước lấy dữ liệu lỗi HTTP ${res.status}`);
  const data = await res.json();
  // VRain có thể chia trang (hiện next luôn null) — nếu next khác null thì lấy tiếp và nối các dòng.
  let nextMn = data && data.next;
  for (let page = 1; nextMn != null && nextMn !== '' && Array.isArray(data.rows) && page < 10; page += 1) {
    const u = /^\d+$/.test(String(nextMn)) ? `${url}&offset=${nextMn}` : new URL(String(nextMn), VRAIN_MN_BASE_URL).href;
    const r2 = await fetchWithTimeout(u, vrMnInit, 8000);
    if (!r2.ok) break;
    const d2 = await r2.json();
    data.rows.push(...(d2.rows || []));
    nextMn = d2.next;
  }

  // Log chẩn đoán — xem cấu trúc dữ liệu thật trả về (chỉ log 1 lần rút gọn,
  // không log toàn bộ vì có thể rất dài).
  console.log('[mucnuoc][debug] Kiểu dữ liệu trả về:', Array.isArray(data) ? 'array' : typeof data);
  console.log('[mucnuoc][debug] Các khoá cấp 1 (nếu là object):', typeof data === 'object' && !Array.isArray(data) ? Object.keys(data) : 'N/A');
  console.log('[mucnuoc][debug] 1000 ký tự đầu của response:', JSON.stringify(data).slice(0, 1000));

  // seriesByName: tên trạm -> mảng {t, v}
  const seriesByName = {};
  const entries = Array.isArray(data) ? data : (Array.isArray(data?.rows) ? statsOf(data) : (data?.data || data?.stats || []));
  console.log('[mucnuoc][debug] Số entries (theo thời điểm) tìm được:', entries.length);
  if (entries.length > 0) {
    const first = entries[0];
    const { stations, ...firstWithoutStations } = first || {};
    console.log('[mucnuoc][debug] Các khoá của 1 entry:', Object.keys(first || {}));
    console.log('[mucnuoc][debug] Nội dung entry (đã bỏ mảng stations cho ngắn):', JSON.stringify(firstWithoutStations));
  }
  for (const ent of entries) {
    if (!ent || typeof ent !== 'object') continue;
    const tRaw = ent.ts || ent.timePoint || ent.timestamp || ent.time || ent.date;
    const t = parseVrainTimestamp(tRaw);
    if (!Number.isFinite(t)) continue;
    const stations = ent.stations || ent.stationsList || [];
    for (const st of stations) {
      if (!st || typeof st !== 'object') continue;
      const name = (st.stationName || st.name || st.station || '').trim();
      if (!name) continue;
      const v = vrainValueFromStation(st);
      if (v == null || !Number.isFinite(v) || v <= -900) continue; // -999 là mã lỗi/thiếu dữ liệu
      if (!seriesByName[name]) seriesByName[name] = [];
      seriesByName[name].push({ t, v });
    }
  }
  console.log('[mucnuoc][debug] Tên trạm tìm được trong dữ liệu (tối đa 20):', Object.keys(seriesByName).slice(0, 20));
  console.log('[mucnuoc][debug] Tên trạm mong đợi (trong VRAIN_MUCNUOC_COORDS):', Object.keys(VRAIN_MUCNUOC_COORDS));

  // Lấy thêm 1 lượt riêng theo 10 phút — CHỈ để "hiện tại" tươi hơn trên
  // popup bản đồ, không thay cả chuỗi lịch sử (bảng số liệu vẫn theo giờ).
  const seriesByName10p = {};
  try {
    const url10p = `${VRAIN_MN_DETAILS_URL}?groupID=${VRAIN_MN_GROUP_ID}&from=${dateTo}&to=${dateTo}&i=_10m&sid=${sid}`;
    const res10p = await fetchWithTimeout(url10p, {
      headers: {
        Cookie: `sid=${sid}`,
        'accept': 'application/json, text/plain, */*',
        'referer': `${VRAIN_MN_BASE_URL}/home/${VRAIN_MN_GROUP_ID}/details`,
        'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
        'x-vrain-user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      },
    }, 8000);
    if (res10p.ok) {
      const data10p = await res10p.json();
      const entries10p = Array.isArray(data10p) ? data10p : (Array.isArray(data10p?.rows) ? statsOf(data10p) : (data10p?.data || data10p?.stats || []));
      for (const ent of entries10p) {
        if (!ent || typeof ent !== 'object') continue;
        const tRaw = ent.ts || ent.timePoint || ent.timestamp || ent.time || ent.date;
        const t = parseVrainTimestamp(tRaw);
        if (!Number.isFinite(t)) continue;
        const stations10p = ent.stations || ent.stationsList || [];
        for (const st of stations10p) {
          if (!st || typeof st !== 'object') continue;
          const name = (st.stationName || st.name || st.station || '').trim();
          if (!name) continue;
          const v = vrainValueFromStation(st);
          if (v == null || !Number.isFinite(v) || v <= -900) continue;
          if (!seriesByName10p[name] || t > seriesByName10p[name].t) seriesByName10p[name] = { t, v };
        }
      }
    }
  } catch (e) {
    console.error('[mucnuoc][vrain-mn] Lỗi lấy giá trị 10 phút (không nghiêm trọng, vẫn dùng dữ liệu giờ):', e.message);
  }

  const results = [];
  for (const [matchName, coords] of Object.entries(VRAIN_MUCNUOC_COORDS)) {
    const series = (timSeriesMemDeo(seriesByName, matchName) || []).sort((a, b) => a.t - b.t);
    if (series.length === 0) continue;
    // Tìm giá trị 10 phút gần nhất khớp mềm dẻo với đúng trạm này
    const targetChuan = chuanHoaTenTramMN(matchName);
    let diem10p = null;
    for (const [tenThat, diem] of Object.entries(seriesByName10p)) {
      const chuanHoa = chuanHoaTenTramMN(tenThat);
      if (chuanHoa && targetChuan && (chuanHoa === targetChuan || chuanHoa.includes(targetChuan) || targetChuan.includes(chuanHoa))) {
        diem10p = diem;
        break;
      }
    }
    if (diem10p && diem10p.t >= series[series.length - 1].t) {
      series.push(diem10p);
    }
    // Đối chiếu dùng matchName (tên gốc VRain) — hiển thị dùng displayName
    // (tên ngắn gọn) nếu có, không có thì fallback về tên gốc.
    results.push(buildStationResult(coords.displayName || matchName, coords.lat, coords.lng, `vrain_mn_${matchName}`, series, ALERT_THRESHOLDS[matchName] || null));
  }
  return results;
}

// ============ Dựng kết quả 1 trạm: trả về NGUYÊN chuỗi thời gian (không rút
// gọn thành mức thay đổi) — để hiển thị dạng bảng hàng=giờ, cột=trạm giống
// đúng kiểu bảng Python cũ (mucnuoc_wide.xlsx). Mức thay đổi cho icon bản đồ
// sẽ tự tính ở phía frontend từ chính chuỗi này.
// ============ vfass (đăng nhập chung cơ chế VRain, khác domain/tổ chức) ============
async function vfassLogin() {
  if (!VFASS_USERNAME || !VFASS_PASSWORD) throw new Error('Thiếu biến môi trường VFASS_USER / VFASS_PASS trên Netlify');
  const res = await fetchWithTimeout(VFASS_LOGIN_URL, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      referer: `${VFASS_BASE_URL}/main/detail/vfass`,
      'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
    },
    body: JSON.stringify({ username: VFASS_USERNAME, password: VFASS_PASSWORD }),
  }, 8000);
  if (!res.ok) throw new Error(`vfass đăng nhập lỗi HTTP ${res.status}`);
  let setCookieRaw = '';
  if (typeof res.headers.getSetCookie === 'function') {
    setCookieRaw = res.headers.getSetCookie().join('; ');
  } else {
    setCookieRaw = res.headers.get('set-cookie') || '';
  }
  const m = /sid=([^;]+)/.exec(setCookieRaw);
  if (!m) throw new Error('vfass đăng nhập không trả về sid');
  return m[1];
}

async function fetchVfassAll() {
  const sid = await vfassLogin();
  const end = vnNow();
  // Lấy lùi 73 giờ như VRain. Trước đây chỉ lấy "hôm nay" (from = to = hôm nay) nên sau 0h chưa có mốc giờ nào
  // trong ngày -> chuỗi rỗng -> 3 trạm vfass biến mất khỏi bản đồ cho tới khi có mốc giờ đầu tiên.
  const start = new Date(end.getTime() - (MAX_WINDOW_H + 1) * 3600 * 1000);
  const dateFrom = fmtVN(start).slice(0, 10);
  const dateTo = fmtVN(end).slice(0, 10);
  const url = `${VFASS_DETAILS_URL}?from=${dateFrom}&to=${dateTo}&i=_1h&interval=1`;

  const res = await vfassGet(url, {
    headers: {
      accept: 'application/json, text/plain, */*',
      referer: `${VFASS_BASE_URL}/main/detail/vfass`,
      'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      'x-org-uuid': VFASS_ORG_UUID,
      'x-vrain-user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      cookie: `sid=${sid}`,
    },
  });
  if (!res.ok) throw new Error(`vfass lấy dữ liệu lỗi HTTP ${res.status}`);
  const data = await res.json();

  const idCanLay = new Set(VFASS_STATIONS.map((s) => s.id));
  const seriesById = {};
  let dakrong2Id = null; // mã trạm thật của Dakrong 2, phát hiện được thì gán vào đây
  for (const ent of statsOf(data)) {
    const tRaw = ent.ts || ent.timePoint || ent.timestamp || ent.time || ent.date;
    let t = parseVrainTimestamp(tRaw);
    if (!Number.isFinite(t)) t = vnNow().getTime() - 7 * 3600 * 1000; // dự phòng — coi như giá trị hiện tại nếu không tìm được mốc thời gian trong dữ liệu
    for (const st of ent.stations || []) {
      if (!st) continue;
      const laDR2 = laDakrong2(st.name);
      if (laDR2) dakrong2Id = String(st.id);
      if (!idCanLay.has(String(st.id)) && !laDR2) continue;
      const v = parseFloat(st.depth);
      if (!Number.isFinite(v) || v <= -900) continue; // -999 = mã lỗi/thiếu dữ liệu
      const key = String(st.id);
      if (!seriesById[key]) seriesById[key] = [];
      seriesById[key].push({ t, v });
    }
  }

  // Lấy thêm 1 lượt riêng theo 10 phút — CHỈ dùng để lấy giá trị "hiện tại"
  // tươi hơn cho popup bản đồ, không thay cả chuỗi lịch sử (bảng số liệu
  // vẫn giữ nguyên theo giờ như trước).
  const gia10pGanNhat = {};
  try {
    const url10p = `${VFASS_DETAILS_URL}?from=${dateTo}&to=${dateTo}&i=_10m`; // giá trị 10 phút chỉ cần trong ngày
    const res10p = await vfassGet(url10p, {
      headers: {
        accept: 'application/json, text/plain, */*',
        referer: `${VFASS_BASE_URL}/main/detail/vfass`,
        'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
        'x-org-uuid': VFASS_ORG_UUID,
        'x-vrain-user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
        cookie: `sid=${sid}`,
      },
    });
    if (res10p.ok) {
      const data10p = await res10p.json();
      for (const ent of statsOf(data10p)) {
        const tRaw = ent.ts || ent.timePoint || ent.timestamp || ent.time || ent.date;
        let t = parseVrainTimestamp(tRaw);
        if (!Number.isFinite(t)) t = vnNow().getTime() - 7 * 3600 * 1000;
        for (const st of ent.stations || []) {
          if (!st) continue;
          const key = idCanLay.has(String(st.id)) || laDakrong2(st.name) ? String(st.id) : null;
          if (!key) continue;
          const v = parseFloat(st.depth);
          if (!Number.isFinite(v) || v <= -900) continue;
          if (!gia10pGanNhat[key] || t > gia10pGanNhat[key].t) gia10pGanNhat[key] = { t, v };
        }
      }
    }
  } catch (e) {
    console.error('[mucnuoc][vfass] Lỗi lấy giá trị 10 phút (không nghiêm trọng, vẫn dùng dữ liệu giờ):', e.message);
  }

  const results = [];
  for (const s of VFASS_STATIONS) {
    const series = (seriesById[s.id] || []).sort((a, b) => a.t - b.t);
    if (series.length === 0) continue;
    const moi10p = gia10pGanNhat[s.id];
    if (moi10p && (series.length === 0 || moi10p.t >= series[series.length - 1].t)) {
      series.push(moi10p); // thêm/ghi đè điểm cuối bằng giá trị 10 phút tươi hơn
    }
    results.push(buildStationResult(s.displayName, s.lat, s.lng, `vrain_vfass_${s.id}`, series, ALERT_THRESHOLDS[s.id] || null));
  }
  if (dakrong2Id) {
    const series = (seriesById[dakrong2Id] || []).sort((a, b) => a.t - b.t);
    const moi10pDR2 = gia10pGanNhat[dakrong2Id];
    if (moi10pDR2 && (series.length === 0 || moi10pDR2.t >= series[series.length - 1].t)) {
      series.push(moi10pDR2);
    }
    if (series.length > 0) {
      results.push(buildStationResult(VFASS_DAKRONG2.displayName, VFASS_DAKRONG2.lat, VFASS_DAKRONG2.lng, `vrain_vfass_${dakrong2Id}`, series, ALERT_THRESHOLDS.DAKRONG2_KHELUOI));
    }
  }
  return results;
}

// ============ Tháp báo lũ (hệ thống vfass, loại flood_3m) — 17/11/2026 ============
// Giá trị là ĐỘ SÂU NGẬP (m, thang 0–3 m), KHÁC cao trình mực nước, nên chỉ trả về
// qua đường riêng `?loai=thap` — response mặc định của hàm này không đổi nên bảng,
// biểu đồ và trợ lý đang dùng không bị ảnh hưởng. Toạ độ (WGS84) do anh Hudson cung cấp
// (file Thapbaolu.txt). Trạm có `id` thì khớp theo mã; trạm chưa có `id` (chưa thấy trong
// danh sách vfass đã xuất) khớp theo tên (`khoaTen` — đã bỏ dấu, chữ thường).
const THAP_BAO_LU = [
  { id: '841699625660', name: 'Tân Hóa', fullName: 'Tháp báo lũ xã Tân Hóa', viTri: 'xã Kim Phú', lat: 17.773333, lng: 106.038833 },
  { id: null, khoaTen: 'truong long', name: 'Trường Long', fullName: 'Thôn Trường Long, Tân Gianh', viTri: 'xã Tân Gianh', lat: 17.767778, lng: 106.303472 },
  { id: '841699625661', name: 'Duy Ninh', fullName: 'Tháp báo lũ xã Duy Ninh', viTri: 'xã Ninh Châu', lat: 17.353611, lng: 106.670833 },
  { id: '841699625663', name: 'Kiến Giang', fullName: 'Tháp báo lũ thị trấn Kiến Giang', viTri: 'xã Lệ Thủy', lat: 17.223333, lng: 106.786389 },
  { id: null, khoaTen: 'thon 3 kim ngan', name: 'Thôn 3 Kim Ngân', fullName: 'Thôn 3, Kim Ngân', viTri: 'xã Kim Ngân', lat: 17.223333, lng: 106.671333 },
  { id: null, khoaTen: 'sa nam', name: 'Sa Nam', fullName: 'Thôn Sa Nam, Vĩnh Linh', viTri: 'xã Vĩnh Linh', lat: 17.04418, lng: 106.987485 },
  { id: null, khoaTen: 'tien an', name: 'Tiên An', fullName: 'Tiên An, Vĩnh Thủy', viTri: 'xã Vĩnh Thủy', lat: 16.973722, lng: 107.036611 },
  { id: '841698320029', name: 'Bến Hải', fullName: 'Tháp báo lũ Bến Hải', viTri: 'xã Bến Hải', lat: 16.980292, lng: 107.054925 },
  { id: '841698249030', name: 'Ái Tử', fullName: 'Tháp báo lũ Ái Tử', viTri: 'xã Ái Tử', lat: 16.787931, lng: 107.147014 },
  { id: '841699005194', name: 'Đại Thượng Hạ', fullName: 'Thôn Đại Thượng Hạ (Triệu Long)', viTri: 'xã Ái Tử', lat: 16.792194, lng: 107.160917 },
  { id: '841699005187', name: 'Khu phố 5', fullName: 'Khu phố 5, phường 2, TX Quảng Trị', viTri: 'phường Quảng Trị', lat: 16.754528, lng: 107.196944 },
  { id: '841699007985', name: 'Thượng Nguyên', fullName: 'Thôn Thượng Nguyên (Hải Lâm)', viTri: 'xã Hải Lăng', lat: 16.68225, lng: 107.225917 },
  { id: '841699245312', name: 'Nam Hải Lăng', fullName: 'Tháp báo lũ Nam Hải Lăng', viTri: 'xã Nam Hải Lăng', lat: 16.684272, lng: 107.336619 },
];

function khoaTenThap(raw) {
  return String(raw || '').replace(/Đ/g, 'D').replace(/đ/g, 'd').normalize('NFKD')
    .replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

// Trả về chỉ số trong THAP_BAO_LU của trạm vfass `st`, hoặc -1 nếu không phải tháp cần lấy.
function timThapBaoLu(st) {
  const id = String(st.id);
  let i = THAP_BAO_LU.findIndex((t) => t.id === id);
  if (i >= 0) return i;
  const loai = st.waterStationType;
  if (loai && loai !== 'flood_3m') return -1;
  const ten = khoaTenThap(st.name);
  return THAP_BAO_LU.findIndex((t) => !t.id && t.khoaTen && ten.includes(t.khoaTen));
}

async function fetchThapBaoLuAll() {
  const sid = await vfassLogin();
  const end = vnNow();
  const start = new Date(end.getTime() - (MAX_WINDOW_H + 1) * 3600 * 1000);
  const dateFrom = fmtVN(start).slice(0, 10);
  const dateTo = fmtVN(end).slice(0, 10);
  const headers = {
    accept: 'application/json, text/plain, */*',
    referer: `${VFASS_BASE_URL}/main/detail/vfass`,
    'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
    'x-org-uuid': VFASS_ORG_UUID,
    'x-vrain-user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
    cookie: `sid=${sid}`,
  };
  const layChuoi = async (url, chiLayMoiNhat) => {
    const res = await vfassGet(url, { headers });
    if (!res.ok) throw new Error(`vfass tháp báo lũ lỗi HTTP ${res.status}`);
    const data = await res.json();
    const out = {}; // chỉ số tháp -> mảng {t, v}
    const lạ = new Set(); // tên trạm loại flood_3m có trong API nhưng chưa có toạ độ — để ghi log
    for (const ent of statsOf(data)) {
      let t = parseVrainTimestamp(ent.ts || ent.timePoint || ent.timestamp || ent.time || ent.date);
      if (!Number.isFinite(t)) t = vnNow().getTime() - 7 * 3600 * 1000;
      for (const st of ent.stations || []) {
        if (!st) continue;
        const i = timThapBaoLu(st);
        if (i < 0) { if (st.waterStationType === 'flood_3m') lạ.add(`${st.id}:${st.name}`); continue; }
        const v = parseFloat(st.depth);
        if (!Number.isFinite(v) || v <= -900) continue; // -999 = thiếu số liệu
        if (!out[i]) out[i] = [];
        out[i].push({ t, v });
      }
    }
    if (!chiLayMoiNhat && lạ.size) console.log('[mucnuoc][thap] flood_3m chưa có toạ độ:', [...lạ].join(' | '));
    return out;
  };
  const theoGio = await layChuoi(`${VFASS_DETAILS_URL}?from=${dateFrom}&to=${dateTo}&i=_1h&interval=1`, false);
  let theo10p = {};
  try {
    theo10p = await layChuoi(`${VFASS_DETAILS_URL}?from=${dateTo}&to=${dateTo}&i=_10m`, true);
  } catch (e) {
    console.error('[mucnuoc][thap] Lỗi lấy giá trị 10 phút (không nghiêm trọng):', e.message);
  }

  const results = [];
  THAP_BAO_LU.forEach((th, i) => {
    const series = (theoGio[i] || []).sort((a, b) => a.t - b.t);
    const moi = (theo10p[i] || []).sort((a, b) => a.t - b.t).pop();
    if (moi && (series.length === 0 || moi.t >= series[series.length - 1].t)) series.push(moi);
    if (series.length === 0) return; // chưa có số liệu (-999) -> ẩn, giống các trạm khác
    const kq = buildStationResult(th.name, th.lat, th.lng, `thap_${th.id || th.khoaTen}`, series, null);
    if (kq) results.push({ ...kq, loai: 'thap_bao_lu', fullName: th.fullName, viTri: th.viTri });
  });
  console.log(`[mucnuoc][thap] ${results.length}/${THAP_BAO_LU.length} tháp có số liệu`);
  return results;
}

function buildStationResult(name, lat, lng, id, series, alertInfo = null) {
  if (series.length === 0) return null;
  return {
    id, name, coords: { lat, lng }, alertInfo,
    series: series.map((p) => ({ t: p.t, v: Math.round(p.v * 100) / 100 })),
  };
}

export default async (req) => {
  try {
    // Đường riêng cho tháp báo lũ (độ sâu ngập) — không lẫn vào danh sách trạm mực nước.
    if (req && new URL(req.url).searchParams.get('loai') === 'thap') {
      const thap = await fetchThapBaoLuAll();
      return new Response(JSON.stringify(thap), {
        status: 200,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      });
    }
    const kttvResults = await Promise.all(KTTV_STATIONS.map((s) => fetchKttvStation(s)));
    let vrainResults = [];
    try {
      vrainResults = await fetchVrainMnAll();
    } catch (e) {
      console.error('[mucnuoc] Lỗi VRain mực nước:', e.message);
    }
    let vfassResults = [];
    try {
      vfassResults = await fetchVfassAll();
    } catch (e) {
      console.error('[mucnuoc] Lỗi vfass:', e.message);
    }

    const stations = [...kttvResults.filter(Boolean), ...vrainResults.filter(Boolean), ...vfassResults.filter(Boolean)]
      .sort((a, b) => alertPriority(a.alertInfo) - alertPriority(b.alertInfo));
    return new Response(JSON.stringify(stations), {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
    });
  } catch (e) {
    console.error('[mucnuoc] Lỗi:', e);
    return new Response(JSON.stringify({ error: e.message }), { status: 500 });
  }
};
