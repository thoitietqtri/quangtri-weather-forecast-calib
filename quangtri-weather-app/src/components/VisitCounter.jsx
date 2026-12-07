import { useEffect } from 'react';
import './VisitCounter.css';

// Gọi 1 lần khi component được gắn (mount) — tức đúng 1 lần mỗi lần tải
// trang, không gọi lại khi người dùng chỉ chọn xã/ngày khác trong app, cũng
// không gọi lại khi mở/đóng menu ☰ (nếu không mỗi lần mở menu sẽ bị đếm thêm 1 lượt).
// Component này không vẽ gì: số liệu được gửi lên MapComponent qua onData và
// hiển thị ở cuối menu ☰ bằng <ThongKeTruyCap />.
export default function VisitCounter({ onData }) {
  useEffect(() => {
    fetch('/.netlify/functions/visit-counter')
      .then((r) => r.json())
      .then((d) => { if (d && d.total != null) onData(d); })
      .catch(() => {}); // lỗi đếm không ảnh hưởng gì đến trải nghiệm chính của app
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}

// Khung thống kê lượt truy cập đặt cuối menu ☰. Chưa tải xong hoặc lỗi -> không hiện gì.
export function ThongKeTruyCap({ data }) {
  if (!data) return null;
  const fmt = (n) => n.toLocaleString('vi-VN');
  return (
    <div className="menu-thongke" title="Thống kê lượt truy cập">
      <div className="menu-thongke__tieude">👁️ Lượt truy cập</div>
      <div>Hôm nay: {fmt(data.today)} · Hôm qua: {fmt(data.yesterday)}</div>
      <div>Tháng: {fmt(data.month)} · Năm: {fmt(data.year)} · Tổng: {fmt(data.total)}</div>
    </div>
  );
}
