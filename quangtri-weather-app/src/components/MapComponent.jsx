import { useEffect, useState, useRef } from 'react';
import { MapContainer, TileLayer, GeoJSON, Popup, Marker, ImageOverlay, Pane, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import './MapComponent.css';
import CustomSelect from './CustomSelect';
import WeatherChart from './WeatherChart';
import { getRainStations } from '../services/rainfall';
import RainTable from './RainTable';
import ForecastTable from './ForecastTable';
import MucNuocTable from './MucNuocTable';
import ThapBaoLuTable from './ThapBaoLuTable';
import HaiVanHonLa from './HaiVanHonLa';
import MucNuocChart from './MucNuocChart';
import MucNuocHienHanh from './MucNuocHienHanh';
import RainHourlyTable from './RainHourlyTable';
import RainHourlyChart from './RainHourlyChart';
import MuaThoiDoanChart from './MuaThoiDoanChart';
import DuBaoMucNuoc from './DuBaoMucNuoc';
import VisitCounter, { ThongKeTruyCap } from './VisitCounter';
import InstallButton from './InstallButton';
import TroLyAI from './TroLyAI';
import GopY from './GopY';

// Icon nét mảnh cho menu (SVG nhúng, dạng đường viền, theo màu chữ)
const MENU_ICON = {
  mua: <><path d="M4 14.9A7 7 0 1 1 15.7 8h1.8a4.5 4.5 0 0 1 2.5 8.2" /><path d="M8 14v6" /><path d="M12 16v6" /><path d="M16 14v6" /></>,
  dongho: <><circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" /></>,
  cot: <><rect x="3" y="14" width="4" height="7" rx="1" /><rect x="10" y="9" width="4" height="12" rx="1" /><rect x="17" y="3" width="4" height="18" rx="1" /></>,
  duong: <><path d="M3 3v16a2 2 0 0 0 2 2h16" /><path d="m7 15 4-4 3 3 6-6" /><path d="M16 8h4v4" /></>,
  giot: <path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z" />,
  dongHoDo: <><circle cx="12" cy="12" r="9.5" strokeDasharray="2 3.2" /><circle cx="12" cy="12" r="2" /><path d="m13.4 10.6 3-3" /></>,
  mayNang: <><path d="M12 2v2" /><path d="m4.9 4.9 1.4 1.4" /><path d="M20 12h2" /><path d="m19.1 4.9-1.4 1.4" /><path d="M15.9 12.7a4 4 0 0 0-5.9-4.2" /><path d="M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6z" /></>,
  song: <><path d="M2 6c.6.5 1.2 1 2.5 1C7 7 7 5 9.5 5c2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1" /><path d="M2 12c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1" /><path d="M2 18c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1" /></>,
  hoi: <><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22z" /><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3" /><path d="M12 17h.01" /></>,
};
function MenuIcon({ ten }) {
  return (
    <svg className="menu-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor"
         strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {MENU_ICON[ten]}
    </svg>
  );
}

function getCanhBao(tmax, tmin, wind, rain) {
  const warnings = [];
  if (tmax >= 38) warnings.push({ text: '🔥 Cảnh báo nắng nóng gay gắt', color: '#cc0000' });
  else if (tmax >= 35) warnings.push({ text: '☀️ Cảnh báo nắng nóng', color: '#ff6600' });
  if (tmin < 13) warnings.push({ text: '🥶 Cảnh báo rét hại', color: '#0000cc' });
  else if (tmin < 15) warnings.push({ text: '❄️ Cảnh báo rét đậm', color: '#3399ff' });
  if (wind > 16) warnings.push({ text: '🌊 Cảnh báo gió mạnh, sóng lớn trên biển', color: '#6600cc' });
  if (rain > 200) warnings.push({ text: '🌊 Cảnh báo sạt lở đất, ngập lụt vùng trũng thấp và hạ du các sông', color: '#cc0066' });
  else if (rain > 100) warnings.push({ text: '⚠️ Cảnh báo sạt lở đất', color: '#cc6600' });
  return warnings;
}

function createLabelIcon(name) {
  return L.divIcon({
    className: '',
    html: `<div style="font-size:10px;font-weight:bold;color:#000;text-shadow:-1px -1px 0 #fff,1px -1px 0 #fff,-1px 1px 0 #fff,1px 1px 0 #fff;white-space:nowrap;pointer-events:none;text-align:center;">${name}</div>`,
    iconAnchor: [0, 0],
  });
}

// Khung chữ nhật của bản đồ: bao trọn địa bàn tỉnh Quảng Trị (gồm đảo Cồn Cỏ), không kéo ra ngoài khung được.
const KHUNG_BAN_DO = [[15.8, 104.8], [18.6, 108.6]]; // [Tây Nam, Đông Bắc]
function GioiHanBanDo() {
  const map = useMap();
  useEffect(() => {
    const khung = L.latLngBounds(KHUNG_BAN_DO);
    const capNhat = () => {
      map.setMaxBounds(khung);
      // Thu nhỏ tối đa tới mức chiều ngang màn hình vừa bằng chiều ngang khung (không thấy gì ngoài khung theo chiều ngang)
      const rongKhung = map.project(khung.getNorthEast(), 0).x - map.project(khung.getSouthWest(), 0).x;
      map.setMinZoom(Math.log2(map.getSize().x / rongKhung));
      map.panInsideBounds(khung, { animate: false });
    };
    capNhat();
    map.on('resize', capNhat);
    return () => { map.off('resize', capNhat); };
  }, [map]);
  return null;
}

function createIslandIcon(name) {
  return L.divIcon({
    className: '',
    html: `<div style="font-size:13px;font-weight:bold;color:#cc0000;text-shadow:-1px -1px 0 #fff,1px -1px 0 #fff,-1px 1px 0 #fff,1px 1px 0 #fff;white-space:nowrap;pointer-events:none;text-align:center;background:rgba(255,255,255,0.7);padding:3px 6px;border-radius:4px;border:1.5px solid #cc0000;">🇻🇳 ${name}</div>`,
    iconAnchor: [60, 10],
  });
}

// Icon marker trạm đo mưa real-time — giọt nước xanh + nhãn tên trạm (đồng
// bộ hình ảnh với dự án satloluquetkhesanh).
// Phân cấp màu theo tổng mưa 24h — trả về { color, blink }.
//   = 0mm            → xám
//   >0  – <25mm       → xanh nước biển
//   25 – 50mm         → xanh lá
//   >50 – <100mm      → cam
//   >=100mm           → đỏ + nhấp nháy
function rainLevel(mm24h) {
  const v = Number(mm24h) || 0;
  if (v <= 0) return { color: '#9E9E9E', blink: false };
  if (v < 25) return { color: '#1565C0', blink: false };
  if (v <= 50) return { color: '#2E7D32', blink: false };
  if (v < 100) return { color: '#EF6C00', blink: false };
  return { color: '#D32F2F', blink: true };
}

function rainIcon(name, mm24h) {
  const { color, blink } = rainLevel(mm24h);
  const circleClass = `rain-marker__circle${blink ? ' rain-marker__circle--blink' : ''}`;
  return L.divIcon({
    className: 'rain-marker',
    html: `<div class="rain-marker__wrap">
      <span class="${circleClass}" style="background:${color}"><svg viewBox="0 0 24 24" width="16" height="16" fill="#fff"><path d="M12 2C12 2 5 11 5 15.5A7 7 0 0 0 19 15.5C19 11 12 2 12 2Z"/></svg></span>
      <span class="rain-marker__label" style="background:${color}">${name}</span>
    </div>`,
    iconSize: [110, 48],
    iconAnchor: [55, 15],
  });
}

// Trạm mưa cập nhật lại sau mỗi khoảng thời gian này (mili-giây).
const RAIN_REFRESH_MS = 10 * 60 * 1000;

// ============ Icon marker trạm mực nước ============
// Tự tính "hiện tại" (điểm cuối chuỗi) + "mức thay đổi 24h" từ chính chuỗi
// thời gian trả về — không có ngưỡng "báo động" cố định như mưa, nên dùng
// XU HƯỚNG biến động (tăng nhanh/chậm) làm tín hiệu màu:
//   giảm/không đổi   → xanh dương (ổn định)
//   tăng 0 - 0.5m     → xanh lá
//   tăng 0.5 - 1m     → vàng
//   tăng > 1m          → đỏ
function mucNuocSummary(series) {
  if (!series || series.length === 0) return { current: null, change24h: null };
  const sorted = [...series].sort((a, b) => a.t - b.t);
  const current = sorted[sorted.length - 1].v;
  const nowT = sorted[sorted.length - 1].t;
  const target = nowT - 24 * 3600 * 1000;
  let best = null; let bestDiff = Infinity;
  for (const p of sorted) {
    const diff = Math.abs(p.t - target);
    if (diff < bestDiff) { bestDiff = diff; best = p; }
  }
  const change24h = best && bestDiff <= 40 * 60 * 1000 ? Math.round((current - best.v) * 100) / 100 : null;
  return { current, change24h };
}

// Tô màu mực nước theo cấp báo động — khác hẳn cách tô mưa (mưa dùng chung
// 1 ngưỡng cho mọi trạm; mực nước phụ thuộc cao độ nền địa hình từng sông
// nên PHẢI so với đúng ngưỡng riêng của từng trạm):
//   - Trạm có cấp báo động chính thức (BĐI/II/III): 4 mức — dưới BĐI (an
//     toàn) / BĐI-BĐII (cấp 1) / BĐII-BĐIII (cấp 2) / từ BĐIII (cấp 3, cao
//     nhất).
//   - Trạm chỉ có ngưỡng tự quy định (bình thường/cảnh báo/nguy hiểm): 3 mức.
//   - Trạm không phân cấp (hồ chứa, chưa có ngưỡng nào) -> màu xám trung
//     tính, không suy diễn mức nguy hiểm khi chưa có căn cứ.
function mucNuocColor(current, alertInfo) {
  if (current == null) return '#9E9E9E';
  if (!alertInfo) return '#9E9E9E'; // không phân cấp — giữ trung tính, không đoán mò
  if (alertInfo.type === 'official') {
    const { bd1, bd2, bd3 } = alertInfo;
    if (current >= bd3) return '#D32F2F'; // cấp III — đỏ
    if (current >= bd2) return '#EF6C00'; // cấp II — cam
    if (current >= bd1) return '#F9A825'; // cấp I — vàng
    return '#1565C0'; // dưới cấp I — an toàn
  }
  // type === 'custom'
  const { binhThuongMax, nguyHiemMin } = alertInfo;
  if (current >= nguyHiemMin) return '#D32F2F'; // nguy hiểm — đỏ
  if (current >= binhThuongMax) return '#EF6C00'; // cảnh báo — cam
  return '#1565C0'; // bình thường
}

function mucNuocIcon(name, current, alertInfo) {
  const color = mucNuocColor(current, alertInfo);
  return L.divIcon({
    className: 'mucnuoc-marker',
    html: `<div class="mucnuoc-marker__wrap">
      <span class="mucnuoc-marker__circle" style="background:${color}"><span style="color:#D32F2F;font-weight:900;font-size:15px;line-height:1;font-family:Arial,sans-serif;">H</span></span>
      <span class="mucnuoc-marker__label" style="background:${color}">${name}${current != null ? ` (${current}m)` : ''}</span>
    </div>`,
    iconSize: [130, 48],
    iconAnchor: [65, 15],
  });
}

// Tháp báo lũ (vfass, loại flood_3m): giá trị là ĐỘ SÂU NGẬP (m), chưa có ngưỡng chính thức —
// chỉ phân 2 mức: dưới 0,1 m coi như chưa ngập (xám-xanh), từ 0,1 m trở lên là có ngập (đỏ).
const THAP_NGAP_MIN = 0.1;
function thapColor(current) {
  if (current == null) return '#9E9E9E';
  return current >= THAP_NGAP_MIN ? '#D32F2F' : '#607D8B';
}
function thapIcon(name, current) {
  const color = thapColor(current);
  const svg = `<svg width="16" height="20" viewBox="0 0 16 20" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round"><path d="M8 1v18M3 5h10M4 10h8M2 15h12"/></svg>`;
  return L.divIcon({
    className: 'mucnuoc-marker',
    html: `<div class="mucnuoc-marker__wrap">
      <span class="mucnuoc-marker__circle mucnuoc-marker__circle--thap" style="background:${color}">${svg}</span>
      <span class="mucnuoc-marker__label" style="background:${color}">${name}${current != null ? ` (${current}m)` : ''}</span>
    </div>`,
    iconSize: [130, 48],
    iconAnchor: [65, 15],
  });
}
// Trạm gió + hải văn tự động (kttvtudong.com) — hiện có Cảng Quảng Trạch 1. Số liệu do function
// `kttvtudong` lấy: gió (m/s, hướng °), sóng/mực nước biển (m, cm), cập nhật 10 phút/lần.
const KTTV_REFRESH_MS = 5 * 60 * 1000;
const KTTV_CU_PHUT = 30; // số liệu cũ hơn ngần này phút thì popup cảnh báo
function capBeaufort(v) { // tốc độ gió (m/s) -> cấp gió
  if (v == null) return null;
  const nguong = [0.3, 1.6, 3.4, 5.5, 8.0, 10.8, 13.9, 17.2, 20.8, 24.5, 28.5, 32.7];
  let c = 0;
  while (c < nguong.length && v >= nguong[c]) c++;
  return c;
}
function mauCapGio(cap) {
  if (cap == null) return '#9E9E9E';
  if (cap <= 3) return '#1976D2';
  if (cap <= 5) return '#F9A825';
  if (cap <= 7) return '#EF6C00';
  return '#D32F2F';
}
const HUONG_GIO = ['Bắc', 'Đông Bắc', 'Đông', 'Đông Nam', 'Nam', 'Tây Nam', 'Tây', 'Tây Bắc'];
function huongGioText(deg) {
  if (deg == null) return '—';
  return `${HUONG_GIO[Math.round((((deg % 360) + 360) % 360) / 45) % 8]} (${Math.round(deg)}°)`;
}
function capSongText(hs) { // độ cao sóng (m) -> trạng thái biển (thang Douglas)
  if (hs == null) return null;
  const ds = [[0.1, 'Lặng sóng'], [0.5, 'Gợn sóng'], [1.25, 'Sóng nhẹ'], [2.5, 'Sóng vừa'], [4, 'Sóng lớn'], [6, 'Sóng rất lớn'], [9, 'Sóng cực lớn'], [14, 'Sóng dữ dội']];
  if (hs === 0) return 'Biển lặng';
  for (const [max, ten] of ds) if (hs < max) return ten;
  return 'Biển đặc biệt dữ dội';
}
const fmtSo = (v, n = 1) => (v == null ? '—' : Number(v).toFixed(n).replace('.', ','));
function gioSongIcon(name, ff, cap) {
  const color = mauCapGio(cap);
  const svg = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8h10a3 3 0 1 0-3-3"/><path d="M3 12h15a3 3 0 1 1-3 3"/><path d="M3 16h6"/></svg>`;
  return L.divIcon({
    className: 'mucnuoc-marker',
    html: `<div class="mucnuoc-marker__wrap">
      <span class="mucnuoc-marker__circle" style="background:${color}">${svg}</span>
      <span class="mucnuoc-marker__label" style="background:${color}">${name}${ff != null ? ` (${fmtSo(ff)} m/s)` : ''}</span>
    </div>`,
    iconSize: [130, 48],
    iconAnchor: [65, 15],
  });
}
// Giờ đo (giờ VN) của điểm số liệu mới nhất — t là mili-giây UTC thật.
function gioDoVN(t) {
  const d = new Date(t + 7 * 3600 * 1000);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getUTCHours())}:${p(d.getUTCMinutes())} ${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}`;
}

// Màu cấp báo động HIỆN TẠI của từng trạm KTTV, khóa theo mã trạm (id "kttv_<mã>") — dùng cho
// chấm màu trên thanh chọn trạm của cửa sổ dự báo; cùng màu với trạm trên bản đồ.
function mauCapBaoDongTheoMaTram(stations) {
  const out = {};
  for (const s of stations) {
    if (typeof s.id === 'string' && s.id.startsWith('kttv_')) {
      out[s.id.slice(5)] = mucNuocColor(mucNuocSummary(s.series).current, s.alertInfo);
    }
  }
  return out;
}

// Trạm mực nước cập nhật lại sau mỗi khoảng thời gian này (mili-giây).
const MUCNUOC_REFRESH_MS = 15 * 60 * 1000;

// Ảnh radar tổ hợp (hymetnet.gov.vn) — ảnh mới 10 phút/lần. Ảnh đã được function
// `radar` căn chỉnh địa lý (theo đúng hiệu chỉnh trong tool dubaodongset.py) nên
// khung toạ độ (radarInfo.bounds) do function trả về cùng với ảnh.
const RADAR_REFRESH_MS = 10 * 60 * 1000;
const RADAR_OPACITY = 0.7;

// Mô tả cấp báo động cho popup — hiện rõ VƯỢT/DƯỚI ngưỡng bao nhiêu mét,
// không chỉ lặp lại giá trị ngưỡng. Thêm dòng so sánh với lũ lịch sử nếu
// trạm có số liệu này.
function mucNuocAlertText(current, alertInfo) {
  if (!alertInfo) return <>⚪ Trạm hồ chứa — chưa phân cấp báo động</>;
  if (current == null) return null;

  let mainLine;
  if (alertInfo.type === 'official') {
    const { bd1, bd2, bd3 } = alertInfo;
    if (current >= bd3) mainLine = `🔴 Trên báo động III: +${(current - bd3).toFixed(2)}m`;
    else if (current >= bd2) mainLine = `🟠 Trên báo động II: +${(current - bd2).toFixed(2)}m`;
    else if (current >= bd1) mainLine = `🟡 Trên báo động I: +${(current - bd1).toFixed(2)}m`;
    else mainLine = `🔵 Dưới báo động I: -${(bd1 - current).toFixed(2)}m`;
  } else {
    const { binhThuongMax, nguyHiemMin } = alertInfo;
    if (current >= nguyHiemMin) mainLine = `🔴 Trên mức nguy hiểm: +${(current - nguyHiemMin).toFixed(2)}m`;
    else if (current >= binhThuongMax) mainLine = `🟠 Mức cảnh báo: +${(current - binhThuongMax).toFixed(2)}m so với ngưỡng bình thường`;
    else mainLine = `🔵 Dưới mức bình thường: -${(binhThuongMax - current).toFixed(2)}m`;
  }

  const luLichSu = alertInfo.luLichSu;
  const luLichSuLine = luLichSu != null
    ? `📏 So với lũ lịch sử (${luLichSu}m): ${(current - luLichSu) >= 0 ? '+' : ''}${(current - luLichSu).toFixed(2)}m`
    : null;

  return (
    <>
      {mainLine}
      {luLichSuLine && <><br />{luLichSuLine}</>}
    </>
  );
}

function MapComponent() {
  const [selectedFeature, setSelectedFeature] = useState(null);
  const [showChart, setShowChart] = useState(false); // khung biểu đồ chỉ hiện khi đang chọn xã/phường (popup đang mở)
  const [weatherData, setWeatherData] = useState(null);
  const [weatherError, setWeatherError] = useState(null);
  const [weatherById, setWeatherById] = useState({});
  const [selectedDate, setSelectedDate] = useState('');
  const selectedDateRef = useRef('');
  useEffect(() => { selectedDateRef.current = selectedDate; }, [selectedDate]);
  const [geoData, setGeoData] = useState(null);
  const [riverGeoData, setRiverGeoData] = useState(null);
  const [showRiver, setShowRiver] = useState(true);
  const [showTempColor, setShowTempColor] = useState(true);
  const [showRadar, setShowRadar] = useState(false); // mặc định KHÔNG hiện
  const [radarInfo, setRadarInfo] = useState(null); // { available, t, timeVN, url } | { available:false, reason }
  const [radarLoading, setRadarLoading] = useState(false);
  const [showDuBaoMucNuoc, setShowDuBaoMucNuoc] = useState(false); // cửa sổ "Dự báo Mực nước 6/12/18/24h tới"
  const [featureList, setFeatureList] = useState([]);
  const [selectedName, setSelectedName] = useState('');
  const [rainStations, setRainStations] = useState([]);
  const [showRain, setShowRain] = useState(true);
  const [showRainTable, setShowRainTable] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [visit, setVisit] = useState(null); // thống kê lượt truy cập (hiện ở cuối menu ☰)
  const [showNguon, setShowNguon] = useState(false); // khung ghi nguồn bản đồ (nút ©)
  const [showGopY, setShowGopY] = useState(false); // khung "Góp ý cho admin"
  const [showForecastTable, setShowForecastTable] = useState(false);
  const [mucNuocStations, setMucNuocStations] = useState([]);
  const [showMucNuoc, setShowMucNuoc] = useState(true);
  const [showMucNuocTable, setShowMucNuocTable] = useState(false);
  const [showThapBaoLuTable, setShowThapBaoLuTable] = useState(false);
  const [showHaiVanHonLa, setShowHaiVanHonLa] = useState(false);
  const [showMucNuocChart, setShowMucNuocChart] = useState(false);
  const [showMucNuocHienHanh, setShowMucNuocHienHanh] = useState(false);
  const [thapBaoLu, setThapBaoLu] = useState([]); // tháp báo lũ (độ sâu ngập) — lớp riêng
  const [showThapBaoLu, setShowThapBaoLu] = useState(true);
  const [kttvTram, setKttvTram] = useState([]); // trạm gió + hải văn kttvtudong.com
  const [showKttvTram, setShowKttvTram] = useState(true);
  const [kttvLoi, setKttvLoi] = useState(null); // lý do không tải được số liệu trạm (hiện trong popup để dễ chẩn đoán)
  const [rainHourlyStations, setRainHourlyStations] = useState([]);
  const [showRainHourlyTable, setShowRainHourlyTable] = useState(false);
  const [showRainHourlyChart, setShowRainHourlyChart] = useState(false);
  const [showMuaThoiDoan, setShowMuaThoiDoan] = useState(false);
  const mapRef = useRef(null);
  const QT_CENTER = [17.2, 106.5];
  const QT_ZOOM = 8;
  const [viTriNguoiDung, setViTriNguoiDung] = useState(null);
  const [dangDinhVi, setDangDinhVi] = useState(false);

  const veLaiQuangTri = () => {
    if (mapRef.current) mapRef.current.setView(QT_CENTER, QT_ZOOM);
  };

  const dinhViNguoiDung = () => {
    if (!navigator.geolocation) {
      alert('Thiết bị/trình duyệt không hỗ trợ định vị.');
      return;
    }
    setDangDinhVi(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        setViTriNguoiDung({ lat: latitude, lng: longitude });
        if (mapRef.current) mapRef.current.setView([latitude, longitude], 14);
        setDangDinhVi(false);
      },
      (err) => {
        setDangDinhVi(false);
        alert('Không lấy được vị trí — vui lòng kiểm tra đã cho phép truy cập vị trí (Location) cho trang web này chưa.');
        console.error('Lỗi định vị:', err);
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  // Đăng ký Service Worker (chỉ cache giao diện tĩnh, không đụng dữ liệu —
  // xem chi tiết trong file sw.js).
  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch((err) => console.error('[SW] Đăng ký thất bại:', err));
    }
  }, []);

  // Tải lớp mạng lưới sông — độc lập, không chặn việc tải ranh giới xã.
  useEffect(() => {
    fetch('/mangsong.geojson')
      .then((r) => r.json())
      .then((data) => setRiverGeoData(data))
      .catch((err) => console.error('[Sông] Lỗi tải mạng lưới sông:', err));
  }, []);

  useEffect(() => {
    fetch('/PX_QUANGTRI.geojson')
      .then(r => r.json())
      .then(data => {
        setGeoData(data);
        const list = data.features.map(f => ({
          name: f.properties.ten || f.properties.Ten || f.properties.name || '',
          feature: f
        })).filter(f => f.name).sort((a, b) => a.name.localeCompare(b.name, 'vi'));
        setFeatureList(list);
        fetchAllWeather(data);
      });
  }, []);

  // Trạm mưa real-time: tải lần đầu rồi tự làm mới định kỳ.
  useEffect(() => {
    let cancelled = false;
    const loadRain = () => {
      getRainStations()
        .then((stations) => { if (!cancelled) setRainStations(stations); })
        .catch((err) => console.error('[Mưa] Lỗi tải trạm:', err));
    };
    loadRain();
    const timer = setInterval(loadRain, RAIN_REFRESH_MS);
    return () => { cancelled = true; clearInterval(timer); };
  }, []);

  // Ảnh radar: chỉ tải khi đang tick, tự làm mới 10 phút/lần; bỏ tick là dừng.
  useEffect(() => {
    if (!showRadar) return undefined;
    let cancelled = false;
    const loadRadar = () => {
      setRadarLoading(true);
      fetch('/.netlify/functions/radar')
        .then((r) => r.json())
        .then((info) => { if (!cancelled) setRadarInfo(info); })
        .catch((err) => {
          console.error('[Radar] Lỗi tải:', err);
          if (!cancelled) setRadarInfo({ available: false, reason: 'Không kết nối được' });
        })
        .finally(() => { if (!cancelled) setRadarLoading(false); });
    };
    loadRadar();
    const timer = setInterval(loadRadar, RADAR_REFRESH_MS);
    return () => { cancelled = true; clearInterval(timer); };
  }, [showRadar]);

  // Trạm mực nước real-time: tải lần đầu rồi tự làm mới định kỳ.
  useEffect(() => {
    let cancelled = false;
    const loadMucNuoc = () => {
      fetch('/.netlify/functions/mucnuoc')
        .then((r) => r.json())
        .then((stations) => { if (!cancelled && Array.isArray(stations)) setMucNuocStations(stations); })
        .catch((err) => console.error('[Mực nước] Lỗi tải trạm:', err));
    };
    loadMucNuoc();
    const timer = setInterval(loadMucNuoc, MUCNUOC_REFRESH_MS);
    return () => { cancelled = true; clearInterval(timer); };
  }, []);

  // Tháp báo lũ: endpoint riêng (?loai=thap), làm mới cùng chu kỳ với trạm mực nước.
  useEffect(() => {
    let cancelled = false;
    const loadThap = () => {
      fetch('/.netlify/functions/mucnuoc?loai=thap')
        .then((r) => r.json())
        .then((ds) => { if (!cancelled && Array.isArray(ds)) setThapBaoLu(ds); })
        .catch((err) => console.error('[Tháp báo lũ] Lỗi tải:', err));
    };
    loadThap();
    const timer = setInterval(loadThap, MUCNUOC_REFRESH_MS);
    return () => { cancelled = true; clearInterval(timer); };
  }, []);

  // Trạm gió + hải văn (kttvtudong.com): function tự đăng nhập, bị lỗi/chưa cấu hình thì không hiện trạm.
  useEffect(() => {
    let cancelled = false;
    const loadKttv = () => {
      fetch('/.netlify/functions/kttvtudong')
        .then((r) => r.json())
        .then((ds) => {
          if (cancelled) return;
          if (Array.isArray(ds)) { setKttvTram(ds); setKttvLoi(null); }
          else { setKttvTram([]); setKttvLoi((ds && ds.error) || 'Không tải được số liệu'); }
        })
        .catch((err) => { console.error('[Trạm gió–sóng] Lỗi tải:', err); if (!cancelled) setKttvLoi(err.message || 'Không tải được số liệu'); });
    };
    loadKttv();
    const timer = setInterval(loadKttv, KTTV_REFRESH_MS);
    return () => { cancelled = true; clearInterval(timer); };
  }, []);

  // Mưa theo giờ (72h qua, khớp khung mực nước): tải lần đầu rồi tự làm mới
  // định kỳ — endpoint RIÊNG (rainfall-hourly), không đụng vào rainfall.js
  // (bảng mưa thực đo theo thời đoạn) đang chạy tốt.
  useEffect(() => {
    let cancelled = false;
    const loadRainHourly = () => {
      fetch('/.netlify/functions/rainfall-hourly')
        .then((r) => r.json())
        .then((stations) => { if (!cancelled && Array.isArray(stations)) setRainHourlyStations(stations); })
        .catch((err) => console.error('[Mưa theo giờ] Lỗi tải trạm:', err));
    };
    loadRainHourly();
    const timer = setInterval(loadRainHourly, MUCNUOC_REFRESH_MS);
    return () => { cancelled = true; clearInterval(timer); };
  }, []);

  const fetchAllWeather = async (data) => {
    const results = {};
    for (const feature of data.features) {
      const name = feature.properties.ten || feature.properties.Ten || feature.properties.name || '';
      const layer = L.geoJSON(feature);
      const center = layer.getBounds().getCenter();
      try {
        const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${center.lat}&longitude=${center.lng}&daily=temperature_2m_max&timezone=auto&models=ecmwf_ifs`);
        const d = await res.json();
        results[name] = d.daily?.temperature_2m_max?.[0] || null;
      } catch { results[name] = null; }
    }
    setWeatherById(results);
  };

  const getColorByTemperature = (temp) => {
    if (temp == null) return '#ccc';
    if (temp > 37) return '#ff0000';
    if (temp > 33) return '#ff8000';
    if (temp > 28) return '#ffff00';
    if (temp > 22) return '#80ff00';
    return '#00ffff';
  };

  const geoJsonStyle = (feature) => {
    const name = feature.properties.ten || feature.properties.Ten || feature.properties.name || '';
    if (!showTempColor) {
      // Tắt màu nhiệt -> chỉ còn viền ranh giới, trong suốt hoàn toàn để
      // thấy rõ bản đồ địa hình bên dưới.
      return { color: '#333', weight: 1.5, fillOpacity: 0 };
    }
    return { color: '#333', weight: 1.5, fillColor: getColorByTemperature(weatherById[name]), fillOpacity: 0.35 };
  };

  // ECMWF IFS chỉ trả dự báo tối đa 15 ngày (hôm nay + 14 ngày tiếp theo),
  // nhưng đúng ngày biên cuối cùng (index 14) đôi khi CHƯA có đủ dữ liệu tại
  // thời điểm gọi (rìa giới hạn mô hình) -> chừa thêm 1 ngày đệm an toàn,
  // chỉ cho chọn tối đa +13 ngày để luôn chắc chắn có dữ liệu.
  const maxSelectableDate = (() => {
    const d = new Date();
    d.setDate(d.getDate() + 13);
    return d.toISOString().slice(0, 10);
  })();

  const fetchWeather = async (center, dateOverride) => {
    const dateToUse = dateOverride !== undefined ? dateOverride : selectedDateRef.current;
    let url = `https://api.open-meteo.com/v1/forecast?latitude=${center.lat}&longitude=${center.lng}&hourly=temperature_2m,precipitation,windspeed_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,windspeed_10m_max&timezone=auto&models=ecmwf_ifs`;
    if (dateToUse) url += `&start_date=${dateToUse}&end_date=${dateToUse}`;
    setWeatherError(null);
    setWeatherData(null); // xoá dữ liệu cũ, hiện lại "Đang tải..." khi bắt đầu tải mới
    try {
      // Giới hạn thời gian chờ 12 giây — nếu quá lâu (mạng chậm/server treo),
      // chủ động báo lỗi rõ ràng thay vì treo mãi "Đang tải...".
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      let res;
      try {
        res = await fetch(url, { signal: controller.signal });
      } finally {
        clearTimeout(timer);
      }
      if (!res.ok) throw new Error(`Máy chủ trả lỗi HTTP ${res.status}`);
      setWeatherData(await res.json());
    } catch (err) {
      console.error(err);
      setWeatherError(err.name === 'AbortError' ? 'Quá thời gian chờ, vui lòng thử lại.' : 'Không tải được dữ liệu, vui lòng thử lại.');
    }
  };

  const selectFeatureByName = async (name) => {
    const found = featureList.find(f => f.name === name);
    if (!found) return;
    const layer = L.geoJSON(found.feature);
    const center = layer.getBounds().getCenter();
    setSelectedFeature({ center, name });
    setShowChart(true);
    setWeatherData(null);
    await fetchWeather(center);
    if (mapRef.current) mapRef.current.setView([center.lat, center.lng], 11);
  };

  const handleFeatureClick = async (e) => {
    const feature = e.target.feature;
    const center = e.target.getBounds().getCenter();
    const name = feature.properties.ten || feature.properties.Ten || feature.properties.name || 'Không rõ';
    setSelectedName(name);
    setSelectedFeature({ center, name });
    setShowChart(true);
    setWeatherData(null);
    await fetchWeather(center);
  };

  const onEachFeature = (feature, layer) => {
    layer.on({ click: handleFeatureClick });
  };

  // Popup xã/phường đóng (bấm nút X, bấm ra ngoài vùng, hoặc mở popup khác) ->
  // ẩn luôn khung biểu đồ. Khi chọn sang xã/phường khác, thư viện bản đồ gỡ popup
  // cũ rồi mở lại NGAY trong cùng lượt xử lý, nên kiểm tra sau 1 nhịp: popup đã mở
  // lại thì giữ biểu đồ, còn đã đóng thật thì ẩn.
  const khiPopupXaDong = (e) => {
    const popup = e.target;
    setTimeout(() => { if (!popup.isOpen()) setShowChart(false); }, 0);
  };

  const renderPopup = () => {
    if (!selectedFeature) return null;
    if (weatherError) return (
      <Popup position={selectedFeature.center} eventHandlers={{ remove: khiPopupXaDong }}>
        <div style={{ padding: '10px', color: '#c62828' }}>
          ⚠️ {weatherError}<br />
          <button onClick={() => fetchWeather(selectedFeature.center)} style={{ marginTop: 6 }}>Thử lại</button>
        </div>
      </Popup>
    );
    if (!weatherData?.daily) return (
      <Popup position={selectedFeature.center} eventHandlers={{ remove: khiPopupXaDong }}>
        <div style={{ padding: '10px' }}>⏳ Đang tải...</div>
      </Popup>
    );
    const { center, name } = selectedFeature;
    const daily = weatherData.daily;
    const tmax = daily.temperature_2m_max[0];
    const tmin = daily.temperature_2m_min[0];
    const rain = daily.precipitation_sum[0];
    const windMs = parseFloat((daily.windspeed_10m_max[0] / 3.6).toFixed(1));
    const warnings = getCanhBao(tmax, tmin, windMs, rain);
    return (
      <Popup position={center} eventHandlers={{ remove: khiPopupXaDong }}>
        <div style={{ fontSize: '14px', fontWeight: 'bold', lineHeight: '1.7', color: '#333', border: '3px solid #2196f3', borderRadius: '8px', padding: '10px', background: '#f5f5f5', minWidth: '200px' }}>
          <div style={{ fontSize: '16px', color: '#2196f3', marginBottom: '4px' }}>{name}</div>
          <div style={{ fontSize: '13px', marginBottom: '8px', fontWeight: 'normal' }}>Ngày dự báo: {selectedDate || 'Hôm nay'}</div>
          <div style={{ fontWeight: 'bold', marginBottom: '4px' }}>Trị số dự báo:</div>
          <div>🌡️ Tmax: {tmax}°C</div>
          <div>🌡️ Tmin: {tmin}°C</div>
          <div>☔ Mưa: {rain} mm</div>
          <div>💨 Gió Max: {windMs} m/s</div>
          {warnings.length > 0 ? (
            <div style={{ marginTop: '10px', padding: '8px', background: '#fff3cd', borderRadius: '6px', border: '1px solid #ffc107' }}>
              <div style={{ fontWeight: 'bold', marginBottom: '4px' }}>⚠️ Cảnh báo thiên tai:</div>
              {warnings.map((w, i) => <div key={i} style={{ color: w.color, fontWeight: 'bold', fontSize: '13px' }}>{w.text}</div>)}
            </div>
          ) : (
            <div style={{ marginTop: '10px', padding: '6px 8px', background: '#d4edda', borderRadius: '6px', border: '1px solid #28a745', color: '#155724', fontSize: '13px', fontWeight: 'bold' }}>
              ✅ Không có cảnh báo thiên tai
            </div>
          )}
        </div>
      </Popup>
    );
  };

  const renderLabels = () => {
    if (!geoData) return null;
    return geoData.features.map((feature, i) => {
      const name = feature.properties.ten || feature.properties.Ten || feature.properties.name || '';
      if (!name) return null;
      const center = L.geoJSON(feature).getBounds().getCenter();
      return <Marker key={i} position={[center.lat, center.lng]} icon={createLabelIcon(name)} interactive={false} />;
    });
  };

  return (
    <div className="app-wrapper">
      <VisitCounter onData={setVisit} />
      <h2 className="app-title">
        <button onClick={() => setShowMenu(true)} className="hamburger-btn" aria-label="Mở menu chức năng">☰</button>
        <span className="app-title__icon" aria-hidden="true">⛅</span>
        THỜI TIẾT QUẢNG TRỊ
        <span className="app-title__icon" aria-hidden="true">⛅</span>
      </h2>
      <div className="app-disclaimer">Hợp phần dự báo KTTV chỉ để tham khảo - Không thay thế bản tin của Đài KTTV Quảng Trị</div>

      <div className="toolbar">
        <div className="toolbar-row-xa-ngay">
          <label>📍 <span className="toolbar-label-text">Chọn xã/phường:</span></label>
          <CustomSelect
            value={selectedName}
            onChange={(v) => { setSelectedName(v); selectFeatureByName(v); }}
            placeholder="-- Chọn địa danh --"
            options={featureList.map((f) => ({ value: f.name, label: f.name }))}
          />
          <label>📅 <span className="toolbar-label-text">Ngày:</span></label>
          <input
            type="date"
            value={selectedDate}
            max={maxSelectableDate}
            onChange={(e) => {
              let newDate = e.target.value;
              // Chặn cứng phía JS — một số trình duyệt di động (Android/Chrome)
              // không tự làm mờ ngày vượt "max" trên giao diện lịch gốc, nên
              // không thể chỉ dựa vào thuộc tính max của thẻ input.
              if (newDate > maxSelectableDate) newDate = maxSelectableDate;
              setSelectedDate(newDate);
              if (selectedFeature) fetchWeather(selectedFeature.center, newDate);
            }}
          />
        </div>
        <div className="toolbar-row-checkboxes">
          <label className="toolbar-rain-toggle">
            <input type="checkbox" checked={showRain} onChange={(e) => setShowRain(e.target.checked)} />
            💧 Trạm mưa
          </label>
          <label className="toolbar-rain-toggle">
            <input type="checkbox" checked={showMucNuoc} onChange={(e) => setShowMucNuoc(e.target.checked)} />
            🌊 Trạm mực nước
          </label>
          <label className="toolbar-rain-toggle">
            <input type="checkbox" checked={showThapBaoLu} onChange={(e) => setShowThapBaoLu(e.target.checked)} />
            🗼 Tháp báo lũ
          </label>
          <label className="toolbar-rain-toggle">
            <input type="checkbox" checked={showKttvTram} onChange={(e) => setShowKttvTram(e.target.checked)} />
            🌬️ Trạm gió–sóng
          </label>
          <label className="toolbar-rain-toggle">
            <input type="checkbox" checked={showRiver} onChange={(e) => setShowRiver(e.target.checked)} />
            🏞️ Mạng lưới sông
          </label>
          <label className="toolbar-rain-toggle">
            <input type="checkbox" checked={showTempColor} onChange={(e) => setShowTempColor(e.target.checked)} />
            🌡️ Màu nhiệt độ xã
          </label>
          <label className="toolbar-rain-toggle">
            <input type="checkbox" checked={showRadar} onChange={(e) => setShowRadar(e.target.checked)} />
            📡 Ảnh radar
          </label>
        </div>
        <InstallButton />
      </div>

      {showMenu && (
        <div className="hamburger-menu-overlay" onClick={() => setShowMenu(false)}>
          <div className="hamburger-menu-panel" onClick={(e) => e.stopPropagation()}>
            <button onClick={() => { setShowRainTable(true); setShowMenu(false); }}><MenuIcon ten="mua" /><span>Mưa thực đo theo thời đoạn</span></button>
            <button onClick={() => { setShowRainHourlyTable(true); setShowMenu(false); }}><MenuIcon ten="dongho" /><span>Mưa thực đo theo giờ</span></button>
            <button onClick={() => { setShowRainHourlyChart(true); setShowMenu(false); }}><MenuIcon ten="cot" /><span>Biểu đồ mưa theo giờ</span></button>
            <button onClick={() => { setShowMuaThoiDoan(true); setShowMenu(false); }}><MenuIcon ten="duong" /><span>Đồ thị mưa theo thời đoạn</span></button>
            <button onClick={() => { setShowMucNuocTable(true); setShowMenu(false); }}><MenuIcon ten="giot" /><span>Mực nước thực đo</span></button>
            <button onClick={() => { setShowThapBaoLuTable(true); setShowMenu(false); }}><MenuIcon ten="giot" /><span>Mực nước Tháp báo lũ</span></button>
            <button onClick={() => { setShowHaiVanHonLa(true); setShowMenu(false); }}><MenuIcon ten="song" /><span>Hải văn Cảng Hòn La</span></button>
            <button onClick={() => { setShowMucNuocChart(true); setShowMenu(false); }}><MenuIcon ten="cot" /><span>Biểu đồ mực nước</span></button>
            <button onClick={() => { setShowMucNuocHienHanh(true); setShowMenu(false); }}><MenuIcon ten="dongHoDo" /><span>Mực nước hiện hành (cột)</span></button>
            <button onClick={() => { setShowForecastTable(true); setShowMenu(false); }}><MenuIcon ten="mayNang" /><span>Dự báo các yếu tố: Mưa/Nhiệt/Gió</span></button>
            <button onClick={() => { setShowDuBaoMucNuoc(true); setShowMenu(false); }}>
              <MenuIcon ten="song" /><span>Dự báo Mực nước 6/12/18/24h tới</span>
            </button>
            <button onClick={() => { setShowGopY(true); setShowMenu(false); }}><MenuIcon ten="hoi" /><span>Góp ý cho admin</span></button>
            <ThongKeTruyCap data={visit} />
          </div>
        </div>
      )}

      <GopY
        mo={showGopY}
        onDong={() => setShowGopY(false)}
        nguCanh={[selectedName && `xã/phường ${selectedName}`, showRadar && 'ảnh radar', showRainTable && 'mưa thực đo theo thời đoạn', showRainHourlyTable && 'mưa thực đo theo giờ', showMucNuocTable && 'mực nước thực đo', showThapBaoLuTable && 'mực nước tháp báo lũ', showHaiVanHonLa && 'hải văn Cảng Hòn La (gió, sóng, dòng chảy, mực nước biển)',showMucNuocChart && 'biểu đồ mực nước', showForecastTable && 'dự báo mưa/nhiệt/gió', showDuBaoMucNuoc && 'dự báo mực nước các trạm'].filter(Boolean).join(', ')}
      />
      {showRainTable && <RainTable stations={rainStations} onClose={() => setShowRainTable(false)} />}
      {showDuBaoMucNuoc && <DuBaoMucNuoc mauTheoMaTram={mauCapBaoDongTheoMaTram(mucNuocStations)} onClose={() => setShowDuBaoMucNuoc(false)} />}
      {showRainHourlyTable && <RainHourlyTable stations={rainHourlyStations} onClose={() => setShowRainHourlyTable(false)} />}
      {showRainHourlyChart && <RainHourlyChart stations={rainHourlyStations} onClose={() => setShowRainHourlyChart(false)} />}
      {showMuaThoiDoan && <MuaThoiDoanChart stations={rainHourlyStations} onClose={() => setShowMuaThoiDoan(false)} />}
      {showMucNuocTable && <MucNuocTable stations={mucNuocStations} onClose={() => setShowMucNuocTable(false)} />}
      {showThapBaoLuTable && <ThapBaoLuTable stations={thapBaoLu} onClose={() => setShowThapBaoLuTable(false)} />}
      {showHaiVanHonLa && <HaiVanHonLa onClose={() => setShowHaiVanHonLa(false)} />}
      {showMucNuocChart && <MucNuocChart stations={mucNuocStations} rainStations={rainHourlyStations} onClose={() => setShowMucNuocChart(false)} />}
      {showMucNuocHienHanh && <MucNuocHienHanh stations={mucNuocStations} onClose={() => setShowMucNuocHienHanh(false)} />}
      {showForecastTable && (
        <ForecastTable
          xaList={featureList.map((f) => {
            const layer = L.geoJSON(f.feature);
            const c = layer.getBounds().getCenter();
            return { ten_xa: f.name, lat: c.lat, lng: c.lng };
          })}
          forecastApiUrl="https://api.open-meteo.com/v1/forecast"
          onClose={() => setShowForecastTable(false)}
        />
      )}

      {showRain && (
        <div className="rain-legend">
          <span className="rain-legend__item"><span className="rain-legend__dot" style={{ background: '#9E9E9E' }} />0mm/24h</span>
          <span className="rain-legend__item"><span className="rain-legend__dot" style={{ background: '#1565C0' }} />&lt;25mm/24h</span>
          <span className="rain-legend__item"><span className="rain-legend__dot" style={{ background: '#2E7D32' }} />25-50mm/24h</span>
          <span className="rain-legend__item"><span className="rain-legend__dot" style={{ background: '#EF6C00' }} />50-100mm/24h</span>
          <span className="rain-legend__item"><span className="rain-legend__dot rain-legend__dot--blink" style={{ background: '#D32F2F' }} />&gt;100mm/24h</span>
        </div>
      )}

      {/* Bản đồ lấp đầy phần còn lại */}
      <div className="map-wrapper">
        {showRadar && (
          <div
            style={{
              position: 'absolute', top: 8, left: '50%', transform: 'translateX(-50%)',
              zIndex: 1001, background: 'rgba(13,27,42,0.85)', color: '#fff',
              padding: '3px 10px', borderRadius: 12, fontSize: 12, whiteSpace: 'nowrap',
              pointerEvents: 'none',
            }}
          >
            {radarLoading && !radarInfo ? '⏳ Đang tải radar...'
              : radarInfo?.available ? `📡 Radar tổ hợp ${radarInfo.timeVN} (giờ VN)`
              : `📡 Không lấy được ảnh radar${radarInfo?.reason ? ` — ${radarInfo.reason}` : ''}`}
          </div>
        )}
        <button
          className="locate-btn"
          onClick={dinhViNguoiDung}
          disabled={dangDinhVi}
          aria-label="Định vị vị trí của tôi"
          title="Định vị vị trí của tôi"
        >
          {dangDinhVi ? '⏳' : '📍'}
        </button>
        <button
          className="home-btn"
          onClick={veLaiQuangTri}
          aria-label="Về Quảng Trị"
          title="Về Quảng Trị"
        >
          🏠
        </button>
        {/* Ghi nguồn bản đồ nền: thay dòng chữ dài ở góc dưới bằng nút © nhỏ, bấm mở ra đầy đủ (vẫn giữ nguyên nội dung ghi nguồn theo giấy phép) */}
        <button
          className="nguon-btn"
          onClick={() => setShowNguon((v) => !v)}
          aria-label="Nguồn dữ liệu bản đồ"
          aria-expanded={showNguon}
          title="Nguồn dữ liệu bản đồ"
        >
          ©
        </button>
        {showNguon && (
          <div className="nguon-panel" role="dialog" aria-label="Nguồn dữ liệu bản đồ">
            <a href="https://leafletjs.com" target="_blank" rel="noopener noreferrer">Leaflet</a>
            {' | Map data: © '}
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>
            {' contributors, '}
            <a href="http://viewfinderpanoramas.org" target="_blank" rel="noopener noreferrer">SRTM</a>
            {' | Map style: © '}
            <a href="https://opentopomap.org" target="_blank" rel="noopener noreferrer">OpenTopoMap</a>
            {' ('}
            <a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noopener noreferrer">CC-BY-SA</a>
            {')'}
          </div>
        )}
        <TroLyAI
          rainStations={rainStations}
          mucNuocStations={mucNuocStations}
          featureList={featureList}
          selectedFeature={selectedFeature}
          selectedDate={selectedDate}
        />
        {geoData ? (
          <MapContainer center={QT_CENTER} zoom={QT_ZOOM} maxBoundsViscosity={1.0} className="responsive-map" ref={mapRef} attributionControl={false}>
            <GioiHanBanDo />
            <TileLayer url="https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png" attribution='Map data: &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors, <a href="http://viewfinderpanoramas.org">SRTM</a> | Map style: &copy; <a href="https://opentopomap.org">OpenTopoMap</a> (<a href="https://creativecommons.org/licenses/by-sa/3.0/">CC-BY-SA</a>)' maxZoom={17} />
            {viTriNguoiDung && (
              <Marker
                position={[viTriNguoiDung.lat, viTriNguoiDung.lng]}
                icon={L.divIcon({
                  className: 'vi-tri-nguoi-dung-icon',
                  html: '<div style="width:16px;height:16px;background:#1565C0;border:3px solid #fff;border-radius:50%;box-shadow:0 0 6px rgba(0,0,0,0.5);"></div>',
                  iconSize: [16, 16],
                  iconAnchor: [8, 8],
                })}
              >
                <Popup>Vị trí của bạn</Popup>
              </Marker>
            )}            {showRiver && riverGeoData && (
              <GeoJSON
                data={riverGeoData}
                style={{ color: '#1565C0', weight: 1, fillColor: '#1565C0', fillOpacity: 0.55 }}
                onEachFeature={(feature, layer) => {
                  const ten = feature.properties?.TENSONG;
                  if (ten) layer.bindPopup(`<b>${ten}</b>`);
                }}
              />
            )}
            <GeoJSON data={geoData} onEachFeature={onEachFeature} style={geoJsonStyle} key={`${JSON.stringify(weatherById)}_${showTempColor}`} />
            {showRadar && radarInfo?.available && radarInfo.bounds && (
              <Pane name="radar-pane" style={{ zIndex: 450, pointerEvents: 'none' }}>
                <ImageOverlay url={radarInfo.url} bounds={radarInfo.bounds} opacity={RADAR_OPACITY} />
              </Pane>
            )}
            {renderLabels()}
            <Marker position={[16.5, 112.0]} icon={createIslandIcon('Đặc khu Hoàng Sa - Việt Nam')} interactive={false} />
            <Marker position={[10.5, 114.5]} icon={createIslandIcon('Đặc khu Trường Sa - Việt Nam')} interactive={false} />
            {showRain && rainStations.map((s) => (
              <Marker key={s.id} position={[s.coords.lat, s.coords.lng]} icon={rainIcon(s.name, s.rain_24h)}>
                <Popup>
                  <b>{s.name}</b><br />
                  1h: {s.rain_1h ?? '—'}mm · 3h: {s.rain_3h ?? '—'}mm · 6h: {s.rain_6h ?? '—'}mm<br />
                  24h: {s.rain_24h ?? '—'}mm · 48h: {s.rain_48h ?? '—'}mm · 72h: {s.rain_72h ?? '—'}mm
                </Popup>
              </Marker>
            ))}
            {showMucNuoc && mucNuocStations.map((s) => {
              const { current, change24h } = mucNuocSummary(s.series);
              return (
                <Marker key={s.id} position={[s.coords.lat, s.coords.lng]} icon={mucNuocIcon(s.name, current, s.alertInfo)}>
                  <Popup>
                    <b>{s.name}</b><br />
                    Hiện tại: {current ?? '—'}m<br />
                    Thay đổi trong 24h qua: {change24h == null ? '—' : (change24h > 0 ? `+${change24h}` : change24h)}m<br />
                    {mucNuocAlertText(current, s.alertInfo)}
                  </Popup>
                </Marker>
              );
            })}
            {showThapBaoLu && thapBaoLu.map((s) => {
              const diem = s.series[s.series.length - 1];
              const current = diem ? diem.v : null;
              return (
                <Marker key={s.id} position={[s.coords.lat, s.coords.lng]} icon={thapIcon(s.name, current)}>
                  <Popup>
                    <b>{s.fullName || s.name}</b><br />
                    {s.viTri && <>{s.viTri}<br /></>}
                    Độ sâu ngập hiện tại: {current ?? '—'}m<br />
                    {diem && <>Thời điểm đo: {gioDoVN(diem.t)}<br /></>}
                    {current != null && (current >= THAP_NGAP_MIN
                      ? <>🔴 Có ngập (từ {THAP_NGAP_MIN}m trở lên)</>
                      : <>🔵 Chưa ngập (dưới {THAP_NGAP_MIN}m)</>)}
                  </Popup>
                </Marker>
              );
            })}
            {showKttvTram && kttvTram.map((s) => {
              const cap = capBeaufort(s.gio?.ff);
              const capGiat = capBeaufort(s.gio?.fxfx2m);
              const capGiat2s = capBeaufort(s.gio?.fxfx2s);
              const songTxt = capSongText(s.haiVan?.hs);
              return (
                <Marker key={s.id} position={[s.coords.lat, s.coords.lng]} icon={gioSongIcon(s.nhan || s.name, s.gio?.ff, cap)}>
                  <Popup>
                    <b>{s.fullName || s.name}</b><br />
                    {s.viTri && <>{s.viTri}<br /></>}
                    {s.t != null && <>Thời điểm đo: {gioDoVN(s.t)}<br /></>}
                    {s.t != null && Date.now() - s.t > KTTV_CU_PHUT * 60000 && (
                      <><span style={{ color: '#D32F2F' }}>⚠️ Số liệu cũ: đã {Math.round((Date.now() - s.t) / 60000)} phút trước, trạm có thể đang chậm truyền.</span><br /></>
                    )}
                    <b>Gió</b> (TB 10 phút): {fmtSo(s.gio?.ff)} m/s{cap != null && <> — cấp {cap}</>}, hướng {huongGioText(s.gio?.dd)}<br />
                    Gió mạnh nhất 2 phút: {fmtSo(s.gio?.fxfx2m)} m/s{capGiat != null && <> — cấp {capGiat}</>}, hướng {huongGioText(s.gio?.dxdx2m)}<br />
                    Gió mạnh nhất 2 giây: {fmtSo(s.gio?.fxfx2s)} m/s{capGiat2s != null && <> — cấp {capGiat2s}</>}, hướng {huongGioText(s.gio?.dxdx2s)}<br />
                    <b>Biển</b>: sóng TB 30 phút {fmtSo(s.haiVan?.hs, 2)} m{songTxt && <> ({songTxt})</>}<br />
                    Sóng lớn nhất: {fmtSo(s.haiVan?.hmax, 2)} m · chu kỳ {fmtSo(s.haiVan?.tp)} s<br />
                    Mực nước biển: {s.haiVan?.h == null ? '—' : Math.round(s.haiVan.h)} cm<br />
                    Tầm nhìn xa: {s.haiVan?.tamNhin == null ? '—' : `${fmtSo(s.haiVan.tamNhin / 1000)} km`}<br />
                    <button type="button" className="kttv-popup-btn" onClick={() => setShowHaiVanHonLa(true)}>📊 Bảng &amp; biểu đồ hải văn</button>
                  </Popup>
                </Marker>
              );
            })}
            {showKttvTram && kttvLoi && kttvTram.length === 0 && (
              <Marker position={[17.940772, 106.515897]} icon={gioSongIcon('Hòn La', null, null)}>
                <Popup>
                  <b>CẢNG QUẢNG TRẠCH 1</b><br />
                  Mũi Độc, Hòn La, Quảng Trị<br />
                  ⚠️ Chưa tải được số liệu: {kttvLoi}<br />
                  <button type="button" className="kttv-popup-btn" onClick={() => setShowHaiVanHonLa(true)}>📊 Bảng &amp; biểu đồ hải văn</button>
                </Popup>
              </Marker>
            )}
            {renderPopup()}
          </MapContainer>
        ) : (
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100%' }}>
            ⏳ Đang tải bản đồ...
          </div>
        )}
      </div>

      {/* Biểu đồ đặt DƯỚI bản đồ */}
      {showChart && weatherData?.hourly && (
        <div className="chart-wrapper">
          <WeatherChart hourly={weatherData.hourly} regionName={selectedFeature?.name || ''} />
        </div>
      )}
    </div>
  );
}

export default MapComponent;
