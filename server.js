/* =====================================================================
   MV QUIZ – máy chủ
   Chạy:  npm install  →  npm start   (mặc định cổng 3000)
   Biến môi trường:
     PORT            cổng chạy (mặc định 3000)
     ADMIN_PASSWORD  mật khẩu trang quản trị (mặc định "admin123" – NHỚ ĐỔI)
     DATA_FILE       đường dẫn file dữ liệu (mặc định ./data/db.json)
   ===================================================================== */
const express = require("express");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const PORT = process.env.PORT || 3000;
// Chuẩn hoá mật khẩu: bỏ khoảng trắng/dấu ngoặc thừa, thống nhất mã hoá chữ có dấu tiếng Việt
const normPw = v => String(v ?? "").normalize("NFC").trim().replace(/^(["'])(.*)\1$/, "$2").trim();
const PW_FROM_ENV = normPw(process.env.ADMIN_PASSWORD) !== "";
const ADMIN_PASSWORD = PW_FROM_ENV ? normPw(process.env.ADMIN_PASSWORD) : "admin123";
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, "data", "db.json");

/* ---------- Lưu trữ (file JSON) ---------- */
const uid = () => crypto.randomBytes(8).toString("hex");
const now = () => new Date().toISOString();

function seed() {
  return {
    mvs: [{
      id: uid(),
      title: "MV mẫu – Rick Astley: Never Gonna Give You Up",
      youtube: "dQw4w9WgXcQ",
      questions: [
        { id: uid(), q: "Ca sĩ thể hiện bài hát này là ai?", options: ["Rick Astley", "Michael Jackson", "Elton John", "George Michael"], answer: 0 },
        { id: uid(), q: "Bài hát được phát hành vào năm nào?", options: ["1979", "1987", "1995", "2001"], answer: 1 },
      ],
    }],
    players: [],
  };
}

let db;
try { db = JSON.parse(fs.readFileSync(DATA_FILE, "utf8")); }
catch { db = seed(); }
db.mvs ||= []; db.players ||= [];

function persist() {
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  const tmp = DATA_FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DATA_FILE);
}
persist();

/* ---------- Tiện ích ---------- */
function ytId(v) {
  if (!v) return "";
  v = String(v).trim();
  const m = v.match(/(?:youtu\.be\/|[?&]v=|embed\/|shorts\/|live\/)([\w-]{11})/);
  if (m) return m[1];
  return /^[\w-]{11}$/.test(v) ? v : "";
}
const playable = () => db.mvs.filter(m => m.questions.length > 0);

function mvProgress(player, mv) {
  const ans = player.answers[mv.id] || {};
  let answered = 0, score = 0;
  for (const q of mv.questions) {
    if (ans[q.id]) { answered++; if (ans[q.id].correct) score++; }
  }
  return { answered, score, total: mv.questions.length, done: answered === mv.questions.length };
}
// Người chơi được làm MV bất kỳ (không cần theo thứ tự), miễn là MV đó chưa hoàn thành
function openMv(player, mvId) {
  const mv = playable().find(m => m.id === mvId);
  return mv && !mvProgress(player, mv).done ? mv : null;
}
function playerSummary(p) {
  let score = 0, answered = 0, totalQ = 0, mvsDone = 0;
  for (const mv of playable()) {
    const pr = mvProgress(p, mv);
    score += pr.score; answered += pr.answered; totalQ += pr.total; if (pr.done) mvsDone++;
  }
  return { id: p.id, name: p.name, phone: p.phone, createdAt: p.createdAt, lastAt: p.lastAt,
    score, answered, totalQuestions: totalQ, mvsDone, totalMvs: playable().length };
}

/* ---------- App ---------- */
const app = express();
app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "public")));
app.get("/admin", (req, res) => res.sendFile(path.join(__dirname, "public", "admin.html")));

const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });
const findPlayer = id => db.players.find(p => p.id === id);

/* ===== API người chơi ===== */
app.post("/api/players", (req, res) => {
  const name = String(req.body.name || "").trim().slice(0, 60);
  const phone = String(req.body.phone || "").replace(/[^\d+]/g, "").slice(0, 15);
  if (!name) return bad(res, "Vui lòng nhập họ tên.");
  if (phone.length < 8) return bad(res, "Số điện thoại không hợp lệ.");
  let p = db.players.find(x => x.phone === phone);
  if (!p) {
    p = { id: uid(), name, phone, createdAt: now(), lastAt: now(), answers: {} };
    db.players.push(p); persist();
  }
  res.json({ id: p.id, name: p.name });
});

app.get("/api/state", (req, res) => {
  const p = findPlayer(req.query.pid);
  if (!p) return bad(res, "Không tìm thấy người chơi.", 404);
  const sum = playerSummary(p);
  res.json({
    player: { name: p.name, score: sum.score, answered: sum.answered, totalQuestions: sum.totalQuestions, mvsDone: sum.mvsDone },
    mvs: playable().map(mv => ({ id: mv.id, title: mv.title, youtubeId: ytId(mv.youtube), ...mvProgress(p, mv) })),
  });
});

app.get("/api/question", (req, res) => {
  const p = findPlayer(req.query.pid);
  if (!p) return bad(res, "Không tìm thấy người chơi.", 404);
  const cur = openMv(p, req.query.mvId);
  if (!cur) return bad(res, "MV này không tồn tại hoặc bạn đã hoàn thành.", 403);
  const ans = p.answers[cur.id] || {};
  const i = cur.questions.findIndex(q => !ans[q.id]);
  const q = cur.questions[i];
  res.json({ mvId: cur.id, questionId: q.id, index: i, total: cur.questions.length, q: q.q, options: q.options, score: mvProgress(p, cur).score });
});

app.post("/api/answer", (req, res) => {
  const { pid, mvId, questionId } = req.body;
  const choice = Number(req.body.choice);
  const p = findPlayer(pid);
  if (!p) return bad(res, "Không tìm thấy người chơi.", 404);
  const cur = openMv(p, mvId);
  if (!cur) return bad(res, "MV này không tồn tại hoặc bạn đã hoàn thành.", 403);
  const ans = (p.answers[cur.id] ||= {});
  const next = cur.questions.find(q => !ans[q.id]);
  if (!next || next.id !== questionId) return bad(res, "Câu hỏi đã được trả lời hoặc không đúng thứ tự.", 409);
  if (!Number.isInteger(choice) || choice < 0 || choice >= next.options.length) return bad(res, "Đáp án không hợp lệ.");
  const correct = choice === next.answer;
  ans[next.id] = { choice, correct, at: now() };
  p.lastAt = now();
  persist();
  const pr = mvProgress(p, cur);
  res.json({ correct, answer: next.answer, mvScore: pr.score, mvDone: pr.done, total: pr.total });
});

/* ===== API quản trị ===== */
const tokens = new Map(); // token -> hạn dùng
app.post("/api/admin/login", (req, res) => {
  const a = Buffer.from(normPw(req.body.password)), b = Buffer.from(ADMIN_PASSWORD);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return setTimeout(() => bad(res, "Sai mật khẩu.", 401), 600);
  }
  const t = crypto.randomBytes(24).toString("hex");
  tokens.set(t, Date.now() + 12 * 3600e3);
  res.json({ token: t });
});
function auth(req, res, next) {
  const t = (req.headers.authorization || "").replace(/^Bearer /, "");
  const exp = tokens.get(t);
  if (!exp || exp < Date.now()) { tokens.delete(t); return bad(res, "Phiên đăng nhập đã hết, vui lòng đăng nhập lại.", 401); }
  next();
}
app.use("/api/admin", (req, res, next) => req.path === "/login" ? next() : auth(req, res, next));

// Người chơi
app.get("/api/admin/players", (req, res) => {
  res.json(db.players.map(playerSummary).sort((a, b) => b.score - a.score || (a.lastAt < b.lastAt ? -1 : 1)));
});
app.get("/api/admin/players/:id", (req, res) => {
  const p = findPlayer(req.params.id);
  if (!p) return bad(res, "Không tìm thấy người chơi.", 404);
  res.json({
    ...playerSummary(p),
    mvs: db.mvs.map(mv => ({
      title: mv.title, ...mvProgress(p, mv),
      questions: mv.questions.map(q => {
        const a = (p.answers[mv.id] || {})[q.id];
        return { q: q.q, chosen: a ? q.options[a.choice] : null, right: q.options[q.answer], correct: a ? a.correct : null, at: a ? a.at : null };
      }),
    })),
  });
});
app.delete("/api/admin/players/:id", (req, res) => {
  db.players = db.players.filter(p => p.id !== req.params.id); persist(); res.json({ ok: true });
});
app.delete("/api/admin/players", (req, res) => {
  db.players = []; persist(); res.json({ ok: true });
});
app.get("/api/admin/players.csv", (req, res) => {
  const cell = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const rows = [["Hạng", "Họ tên", "Số điện thoại", "Điểm", "Số câu đã trả lời", "Tổng số câu", "MV hoàn thành", "Tham gia lúc", "Hoạt động gần nhất"]];
  db.players.map(playerSummary).sort((a, b) => b.score - a.score).forEach((s, i) =>
    rows.push([i + 1, s.name, s.phone, s.score, s.answered, s.totalQuestions, `${s.mvsDone}/${s.totalMvs}`, s.createdAt, s.lastAt]));
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="nguoi-choi.csv"');
  res.send("﻿" + rows.map(r => r.map(cell).join(",")).join("\r\n"));
});

// Sao lưu toàn bộ dữ liệu
app.get("/api/admin/backup", (req, res) => {
  res.setHeader("Content-Disposition", `attachment; filename="mvquiz-backup-${new Date().toISOString().slice(0, 10)}.json"`);
  res.json(db);
});

// MV & câu hỏi
function cleanMv(body, old) {
  const title = String(body.title || "").trim().slice(0, 150);
  const youtube = ytId(body.youtube);
  if (!youtube) throw new Error("Link YouTube không hợp lệ.");
  if (!title) throw new Error("Vui lòng nhập tên MV.");
  const oldIds = new Set((old?.questions || []).map(q => q.id));
  const questions = (Array.isArray(body.questions) ? body.questions : []).map((q, i) => {
    const text = String(q.q || "").trim();
    const options = (Array.isArray(q.options) ? q.options : []).map(o => String(o).trim()).filter(Boolean).slice(0, 6);
    const answer = Number(q.answer);
    if (!text) throw new Error(`Câu ${i + 1}: chưa có nội dung câu hỏi.`);
    if (options.length < 2) throw new Error(`Câu ${i + 1}: cần ít nhất 2 đáp án.`);
    if (!Number.isInteger(answer) || answer < 0 || answer >= options.length) throw new Error(`Câu ${i + 1}: chưa chọn đáp án đúng.`);
    return { id: oldIds.has(q.id) ? q.id : uid(), q: text, options, answer };
  });
  return { title, youtube, questions };
}
app.get("/api/admin/mvs", (req, res) => res.json(db.mvs.map(mv => ({ ...mv, youtubeId: ytId(mv.youtube) }))));
app.post("/api/admin/mvs", (req, res) => {
  try { const mv = { id: uid(), ...cleanMv(req.body) }; db.mvs.push(mv); persist(); res.json(mv); }
  catch (e) { bad(res, e.message); }
});
app.put("/api/admin/mvs/:id", (req, res) => {
  const mv = db.mvs.find(m => m.id === req.params.id);
  if (!mv) return bad(res, "Không tìm thấy MV.", 404);
  try { Object.assign(mv, cleanMv(req.body, mv)); persist(); res.json(mv); }
  catch (e) { bad(res, e.message); }
});
app.delete("/api/admin/mvs/:id", (req, res) => {
  db.mvs = db.mvs.filter(m => m.id !== req.params.id);
  for (const p of db.players) delete p.answers[req.params.id];
  persist(); res.json({ ok: true });
});
app.post("/api/admin/mvs/:id/move", (req, res) => {
  const i = db.mvs.findIndex(m => m.id === req.params.id);
  const j = i + (req.body.dir === "up" ? -1 : 1);
  if (i < 0 || j < 0 || j >= db.mvs.length) return bad(res, "Không thể di chuyển.");
  [db.mvs[i], db.mvs[j]] = [db.mvs[j], db.mvs[i]];
  persist(); res.json({ ok: true });
});
// Lấy tên video từ YouTube (oEmbed)
app.get("/api/admin/yt-title", async (req, res) => {
  const id = ytId(req.query.url);
  if (!id) return bad(res, "Link YouTube không hợp lệ.");
  try {
    const r = await fetch(`https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=${id}`);
    if (!r.ok) throw 0;
    const j = await r.json();
    res.json({ title: j.title, author: j.author_name });
  } catch { bad(res, "Không lấy được tên từ YouTube, hãy nhập tay.", 502); }
});

app.listen(PORT, () => {
  console.log(`MV Quiz đang chạy: http://localhost:${PORT}`);
  console.log(`Trang quản trị:   http://localhost:${PORT}/admin`);
  if (PW_FROM_ENV) console.log(`✔ Đã nhận mật khẩu admin từ biến ADMIN_PASSWORD (${[...ADMIN_PASSWORD].length} ký tự, bắt đầu bằng "${[...ADMIN_PASSWORD][0]}").`);
  else console.log("⚠ KHÔNG thấy biến ADMIN_PASSWORD → đang dùng mật khẩu mặc định 'admin123'.");
  console.log(`Dữ liệu lưu tại: ${DATA_FILE}`);
});
