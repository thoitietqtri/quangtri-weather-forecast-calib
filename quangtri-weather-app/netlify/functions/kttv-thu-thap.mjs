// netlify/functions/kttv-thu-thap.mjs
//
// Netlify Scheduled Function — mỗi 10 phút (phút 2, 12, 22, ...: sau mốc ghi số liệu của trạm) lấy số liệu 10 phút
// của trạm Cảng Quảng Trạch 1 (Hòn La) trên kttvtudong.com và cất vào Netlify Blobs.
// Hàm chạy theo lịch được 30 giây (hàm gọi từ trình duyệt chỉ ~10 giây), nên đủ thời gian chờ máy chủ kttvtudong
// trả lời chậm; app (kttvtudong.js) đọc từ kho nên hiện trạm và các bảng sóng/dòng chảy/tầm nhìn xa gần như tức thì.

import { thuThap } from './kttvtudong.js';

export const config = { schedule: '2,12,22,32,42,52 * * * *' };

export default async () => {
  try {
    console.log('[kttv-thu-thap]', JSON.stringify(await thuThap()));
  } catch (e) {
    console.error('[kttv-thu-thap] Lỗi:', e && e.message);
  }
};
