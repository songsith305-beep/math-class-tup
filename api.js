/**
 * api.js — ตัวกลางคุยกับ Google Apps Script
 * ---------------------------------------------------------------
 * ✏️ หลัง Deploy Apps Script แล้ว ให้นำ URL ของ Web App (ลงท้ายด้วย /exec)
 *    มาวางแทนค่าด้านล่างนี้
 */
const API_URL = 'https://script.google.com/macros/s/https://script.google.com/macros/s/AKfycbyhTZu-KlpcCGOKDUR2xGQ9N_wpps2pFimA8N2mQdhCt_M6b2J37WtXMtff1OFGJSX5Gg/exec';

const SESSION_KEY = 'mathclip_session';

const API = {
  /** อ่าน session ที่เก็บไว้ใน localStorage */
  session() {
    try {
      const s = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
      if (!s || !s.token) return null;
      if (s.expires_at && new Date(s.expires_at) < new Date()) { // หมดอายุแล้ว
        localStorage.removeItem(SESSION_KEY);
        return null;
      }
      return s;
    } catch (e) { return null; }
  },

  saveSession(result) {
    localStorage.setItem(SESSION_KEY, JSON.stringify({
      token: result.token,
      expires_at: result.expires_at,
      user: result.user,
    }));
  },

  clearSession() {
    localStorage.removeItem(SESSION_KEY);
    sessionStorage.clear();
  },

  /**
   * เรียก API — ส่ง token ไปกับทุก request
   * ใช้ Content-Type: text/plain เพื่อเลี่ยง CORS preflight ของ Apps Script
   */
  async call(action, data = {}) {
    if (API_URL.includes('วาง_DEPLOYMENT_ID')) {
      throw new Error('ยังไม่ได้ตั้งค่า API_URL ในไฟล์ api.js');
    }
    const s = API.session();
    let res;
    try {
      res = await fetch(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action, token: s ? s.token : null, data }),
        redirect: 'follow',
      });
    } catch (e) {
      throw new Error('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาตรวจสอบอินเทอร์เน็ต');
    }
    let json;
    try { json = await res.json(); } catch (e) {
      throw new Error('เซิร์ฟเวอร์ตอบกลับไม่ถูกต้อง (ตรวจสอบการ Deploy Apps Script)');
    }
    if (!json.ok) {
      // token หมดอายุ / ไม่ถูกต้อง → กลับไปหน้า login
      if (json.code === 'AUTH') {
        API.clearSession();
        if (!/index\.html$|\/$/.test(location.pathname)) location.href = 'index.html?expired=1';
      }
      const err = new Error(json.error || 'เกิดข้อผิดพลาด');
      err.code = json.code;
      throw err;
    }
    return json.data;
  },

  /** login ครู/admin ด้วยชื่อผู้ใช้ + รหัสผ่าน */
  async login(username, password) {
    const result = await API.call('login', { username, password });
    API.saveSession(result);
    return result.user;
  },

  /** login นักเรียนด้วยเลขประจำตัวนักเรียนอย่างเดียว */
  async loginStudent(studentId) {
    const result = await API.call('login', { student_id: studentId });
    API.saveSession(result);
    return result.user;
  },

  async logout() {
    try { await API.call('logout'); } catch (e) { /* ออกจากระบบฝั่งเครื่องต่อได้ */ }
    API.clearSession();
    location.href = 'index.html';
  },
};
