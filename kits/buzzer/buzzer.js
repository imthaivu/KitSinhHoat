import { initFirebase, ensureAnonAuth, hasRtdbConfigured, rtdbApi } from "../../js/firebase-config.js";
import { audioFX } from "../../js/audio-fx.js";
import { renderQRCode } from "../../js/qr-helper.js";

function hslToHex(h, s, l) {
  s /= 100;
  l /= 100;
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const toHex = (x) => Math.round(255 * x).toString(16).padStart(2, "0");
  return `#${toHex(f(0))}${toHex(f(8))}${toHex(f(4))}`;
}

function pickUniqueColor(usedColors) {
  for (let i = 0; i < 10000; i++) {
    const hue = (i * 137.508) % 360;
    const sat = 76 + (i % 3) * 6;
    const light = 50 + (i % 2) * 6;
    const hex = hslToHex(hue, sat, light);
    if (!usedColors.has(hex)) return hex;
  }
  return "#3b82f6";
}

let selectedColor = "#3b82f6";

const { rtdb } = initFirebase();
const rtdbOk = hasRtdbConfigured() && rtdb;
if (rtdbOk) ensureAnonAuth();

// Elements
const rtdbWarning = document.getElementById("rtdbWarning");
const lobbyView = document.getElementById("lobbyView");
const hostView = document.getElementById("hostView");
const playerView = document.getElementById("playerView");
const muteBtn = document.getElementById("muteBtn");

if (!rtdbOk) {
  rtdbWarning.classList.remove("hidden");
}

muteBtn.addEventListener("click", () => {
  audioFX.muted = !audioFX.muted;
  muteBtn.textContent = audioFX.muted ? "🔇" : "🔊";
});

// Auto color assignment happens on join via pickUniqueColor()

// Pre-fill room code from QR URL (?room=1234)
const urlParams = new URLSearchParams(window.location.search);
const roomFromUrl = urlParams.get("room");
if (roomFromUrl) {
  document.getElementById("joinCodeInput").value = roomFromUrl.slice(0, 4);
}

// ============================================================
// HOST LOGIC
// ============================================================
let hostRoomCode = null;
let hostCurrentRoundId = null;
let hostLockedRound = false;
let hostUnsubs = [];
let pressUnsubs = [];

function random4Digit() {
  return String(Math.floor(1000 + Math.random() * 9000));
}

function clearHostListeners() {
  hostUnsubs.forEach((u) => typeof u === "function" && u());
  hostUnsubs = [];
  pressUnsubs.forEach((u) => typeof u === "function" && u());
  pressUnsubs = [];
}

document.getElementById("createRoomBtn").addEventListener("click", async () => {
  if (!rtdbOk) {
    alert("Vui lòng cấu hình Firebase Realtime Database ở Trang Chủ trước!");
    return;
  }
  const code = random4Digit();
  hostRoomCode = code;
  hostCurrentRoundId = "r_" + Date.now();
  hostLockedRound = true;

  const roomRef = rtdbApi.ref(rtdb, `buzzer_rooms/${code}`);
  await rtdbApi.set(roomRef, {
    createdAt: rtdbApi.serverTimestamp(),
    status: "locked",
    roundId: hostCurrentRoundId,
    winner: null
  });

  lobbyView.classList.add("hidden");
  hostView.classList.remove("hidden");

  document.getElementById("hostRoomCode").textContent = code;
  const joinUrl = `${window.location.origin}${window.location.pathname}?room=${code}`;
  document.getElementById("hostJoinUrl").textContent = joinUrl;
  renderQRCode(document.getElementById("hostQr"), joinUrl, 180);

  document.getElementById("copyLinkBtn").onclick = () => {
    navigator.clipboard?.writeText(joinUrl);
    document.getElementById("copyLinkBtn").textContent = "✅ Đã copy link!";
    setTimeout(() => (document.getElementById("copyLinkBtn").textContent = "📋 Copy Link Tham Gia"), 1500);
  };

  // Listen to teams
  const teamsRef = rtdbApi.ref(rtdb, `buzzer_rooms/${code}/teams`);
  const unsubTeams = rtdbApi.onValue(teamsRef, (snap) => {
    const data = snap.val() || {};
    const list = Object.values(data);
    document.getElementById("teamCount").textContent = list.length;
    const hostTeamList = document.getElementById("hostTeamList");
    hostTeamList.innerHTML = list.length
      ? ""
      : `<div class="text-muted" style="font-size:0.88rem;">Chưa có đội nào quét QR vào phòng.</div>`;
    list.forEach((t) => {
      const div = document.createElement("div");
      div.className = "team-item";
      div.innerHTML = `
        <div style="display:flex;align-items:center;gap:8px;">
          <span class="color-dot" style="background:${t.color || "#3b82f6"}"></span>
          <strong>${escapeHtml(t.name)}</strong>
        </div>
        <button class="btn btn-sm btn-ghost" data-kick="${t.id}" title="Xóa đội">✕</button>
      `;
      div.querySelector("[data-kick]").addEventListener("click", () => {
        rtdbApi.remove(rtdbApi.ref(rtdb, `buzzer_rooms/${code}/teams/${t.id}`));
      });
      hostTeamList.appendChild(div);
    });
  });
  hostUnsubs.push(unsubTeams);

  // Listen to room state
  const unsubRoom = rtdbApi.onValue(roomRef, (snap) => {
    const room = snap.val();
    if (!room) return;
    renderHostState(room);
  });
  hostUnsubs.push(unsubRoom);

  watchPressesForRound(code, hostCurrentRoundId);
});

function watchPressesForRound(code, roundId) {
  pressUnsubs.forEach((u) => typeof u === "function" && u());
  pressUnsubs = [];

  const pressesQuery = rtdbApi.query(
    rtdbApi.ref(rtdb, `buzzer_rooms/${code}/presses/${roundId}`),
    rtdbApi.orderByChild("ts"),
    rtdbApi.limitToFirst(10)
  );

  const unsub = rtdbApi.onValue(pressesQuery, async (snap) => {
    const items = [];
    snap.forEach((child) => {
      items.push(child.val());
    });
    items.sort((a, b) => (a.ts || 0) - (b.ts || 0));

    const logEl = document.getElementById("pressLog");
    if (items.length === 0) {
      logEl.innerHTML = `<div class="text-muted" style="font-size:0.9rem;">Chưa có đội nào bấm trong vòng này.</div>`;
      return;
    }

    const firstTs = items[0].ts || 0;
    logEl.innerHTML = "";
    items.forEach((p, idx) => {
      const delta = idx === 0 ? "NHANH NHẤT" : `+${Math.max(0, (p.ts || 0) - firstTs)} ms`;
      const row = document.createElement("div");
      row.className = "team-item";
      if (idx === 0) row.style.borderColor = "#fbbf24";
      row.innerHTML = `
        <div style="display:flex;align-items:center;gap:8px;">
          <span class="pill ${idx === 0 ? "pill-amber" : ""}">#${idx + 1}</span>
          <span class="color-dot" style="background:${p.color || "#3b82f6"}"></span>
          <strong>${escapeHtml(p.teamName)}</strong>
        </div>
        <span class="pill ${idx === 0 ? "pill-green" : ""}">${delta}</span>
      `;
      logEl.appendChild(row);
    });

    // Lock room immediately when first press is recorded
    if (!hostLockedRound && items[0]) {
      hostLockedRound = true;
      audioFX.playTing();
      await rtdbApi.update(rtdbApi.ref(rtdb, `buzzer_rooms/${code}`), {
        status: "locked",
        winner: {
          teamId: items[0].teamId,
          teamName: items[0].teamName,
          color: items[0].color || "#fbbf24",
          ts: items[0].ts
        }
      });
    }
  });
  pressUnsubs.push(unsub);
}

function renderHostState(room) {
  const pill = document.getElementById("hostStatusPill");
  const banner = document.getElementById("winnerBanner");
  const emoji = document.getElementById("winnerEmoji");
  const title = document.getElementById("winnerTitle");
  const sub = document.getElementById("winnerSub");

  banner.classList.remove("is-open", "has-winner");

  if (room.status === "open") {
    pill.className = "pill pill-green";
    pill.textContent = "🟢 Đang mở chuông";
    banner.classList.add("is-open");
    emoji.textContent = "⚡";
    title.textContent = "CHUÔNG ĐANG MỞ — CÁC ĐỘI BẤM ĐI!";
    sub.textContent = "Đội nào bấm trước sẽ khóa toàn bộ các máy khác ngay lập tức.";
  } else if (room.winner) {
    pill.className = "pill pill-amber";
    pill.textContent = "🏆 Đã có đội giành quyền";
    banner.classList.add("has-winner");
    emoji.textContent = "🎉";
    title.textContent = `${room.winner.teamName} GIÀNH QUYỀN!`;
    title.style.color = room.winner.color || "#fbbf24";
    sub.textContent = "Các máy khác đã bị khóa. Bấm 'Mở Chuông' để qua câu tiếp theo.";
  } else {
    pill.className = "pill pill-red";
    pill.textContent = "🔒 Đang khóa chuông";
    emoji.textContent = "🔒";
    title.style.color = "";
    title.textContent = "Chuông đang khóa";
    sub.textContent = "Bấm 'Mở Chuông (Sẵn Sàng)' khi bạn đọc xong câu hỏi.";
  }
}

document.getElementById("openBuzzerBtn").addEventListener("click", async () => {
  if (!hostRoomCode) return;
  hostCurrentRoundId = "r_" + Date.now();
  hostLockedRound = false;
  document.getElementById("winnerTitle").style.color = "";
  watchPressesForRound(hostRoomCode, hostCurrentRoundId);
  await rtdbApi.update(rtdbApi.ref(rtdb, `buzzer_rooms/${hostRoomCode}`), {
    status: "open",
    roundId: hostCurrentRoundId,
    winner: null
  });
});

document.getElementById("lockBuzzerBtn").addEventListener("click", async () => {
  if (!hostRoomCode) return;
  hostLockedRound = true;
  await rtdbApi.update(rtdbApi.ref(rtdb, `buzzer_rooms/${hostRoomCode}`), {
    status: "locked"
  });
});

document.getElementById("closeRoomBtn").addEventListener("click", async () => {
  if (!hostRoomCode) return;
  if (!confirm("Xóa phòng chuông này?")) return;
  await rtdbApi.remove(rtdbApi.ref(rtdb, `buzzer_rooms/${hostRoomCode}`));
  clearHostListeners();
  hostRoomCode = null;
  hostView.classList.add("hidden");
  lobbyView.classList.remove("hidden");
});

// ============================================================
// PLAYER LOGIC
// ============================================================
let playerRoomCode = null;
let playerId = null;
let playerName = null;
let playerRoundId = null;
let playerHasPressedThisRound = false;
let playerUnsub = null;

document.getElementById("joinRoomBtn").addEventListener("click", async () => {
  const errEl = document.getElementById("joinError");
  errEl.textContent = "";

  if (!rtdbOk) {
    errEl.textContent = "Chưa cấu hình Firebase RTDB!";
    return;
  }

  const code = document.getElementById("joinCodeInput").value.trim();
  const name = document.getElementById("teamNameInput").value.trim();
  if (!/^\d{4}$/.test(code)) {
    errEl.textContent = "Mã phòng phải gồm đúng 4 chữ số.";
    return;
  }
  if (!name) {
    errEl.textContent = "Vui lòng nhập tên đội của bạn.";
    return;
  }

  const roomRef = rtdbApi.ref(rtdb, `buzzer_rooms/${code}`);
  const snap = await rtdbApi.get(roomRef);
  if (!snap.exists()) {
    errEl.textContent = `Không tìm thấy phòng ${code}. Hãy kiểm tra lại mã phòng!`;
    return;
  }

  const usedColors = new Set(Object.values(snap.val().teams || {}).map((t) => t.color).filter(Boolean));
  selectedColor = pickUniqueColor(usedColors);

  playerRoomCode = code;
  playerName = name;
  playerId = "t_" + Math.random().toString(36).slice(2, 10);

  const teamRef = rtdbApi.ref(rtdb, `buzzer_rooms/${code}/teams/${playerId}`);
  await rtdbApi.set(teamRef, {
    id: playerId,
    name: playerName,
    color: selectedColor,
    joinedAt: rtdbApi.serverTimestamp()
  });
  rtdbApi.onDisconnect(teamRef).remove();

  lobbyView.classList.add("hidden");
  playerView.classList.remove("hidden");
  document.getElementById("playerRoomLabel").textContent = code;
  document.getElementById("playerTeamLabel").textContent = name;

  playerUnsub = rtdbApi.onValue(roomRef, (roomSnap) => {
    const room = roomSnap.val();
    if (!room) {
      alert("Quản trò đã đóng phòng!");
      leavePlayerRoom();
      return;
    }
    if (room.roundId !== playerRoundId) {
      playerRoundId = room.roundId;
      playerHasPressedThisRound = false;
    }
    renderPlayerState(room);
  });
});

function renderPlayerState(room) {
  const btn = document.getElementById("giantBuzzerBtn");
  const icon = document.getElementById("buzzerIcon");
  const text = document.getElementById("buzzerText");
  const sub = document.getElementById("playerSubMsg");

  btn.classList.remove("state-waiting", "state-open", "state-won", "state-locked");

  if (room.winner) {
    btn.disabled = true;
    if (room.winner.teamId === playerId) {
      btn.classList.add("state-won");
      icon.textContent = "🎉";
      text.textContent = "GIÀNH QUYỀN!";
      sub.textContent = "Đội bạn đã bấm nhanh nhất! Hãy trả lời ngay!";
    } else {
      btn.classList.add("state-locked");
      icon.textContent = "🔒";
      text.textContent = "ĐÃ KHÓA";
      sub.textContent = `Đội "${room.winner.teamName}" đã bấm trước!`;
    }
    return;
  }

  if (room.status === "open" && !playerHasPressedThisRound) {
    btn.disabled = false;
    btn.classList.add("state-open");
    icon.textContent = "🔔";
    text.textContent = "BẤM NGAY!";
    sub.textContent = "Chạm thật nhanh để giành quyền trả lời!";
  } else if (playerHasPressedThisRound) {
    btn.disabled = true;
    btn.classList.add("state-waiting");
    icon.textContent = "⏳";
    text.textContent = "ĐÃ BẤM...";
    sub.textContent = "Đang chờ server xác nhận thứ tự...";
  } else {
    btn.disabled = true;
    btn.classList.add("state-waiting");
    icon.textContent = "⏳";
    text.textContent = "CHỜ MỞ CHUÔNG";
    sub.textContent = "Chờ quản trò mở chuông cho câu hỏi tiếp theo.";
  }
}

document.getElementById("giantBuzzerBtn").addEventListener("click", async () => {
  if (!playerRoomCode || !playerRoundId || playerHasPressedThisRound) return;
  playerHasPressedThisRound = true;
  navigator.vibrate?.(60);
  audioFX.playTing();

  const pressRef = rtdbApi.ref(rtdb, `buzzer_rooms/${playerRoomCode}/presses/${playerRoundId}/${playerId}`);
  await rtdbApi.set(pressRef, {
    teamId: playerId,
    teamName: playerName,
    color: selectedColor,
    ts: rtdbApi.serverTimestamp()
  });
});

function leavePlayerRoom() {
  if (playerUnsub) playerUnsub();
  playerUnsub = null;
  if (playerRoomCode && playerId && rtdbOk) {
    rtdbApi.remove(rtdbApi.ref(rtdb, `buzzer_rooms/${playerRoomCode}/teams/${playerId}`)).catch(() => {});
  }
  playerRoomCode = null;
  playerView.classList.add("hidden");
  lobbyView.classList.remove("hidden");
}

document.getElementById("leaveRoomBtn").addEventListener("click", () => {
  if (confirm("Rời phòng Bấm Chuông?")) leavePlayerRoom();
});

document.querySelector('a[href="../../index.html"]')?.addEventListener("click", (e) => {
  if ((hostRoomCode || playerRoomCode) && !confirm("Đang trong phòng Bấm Chuông. Bạn có chắc muốn thoát?")) {
    e.preventDefault();
  }
});

window.addEventListener("beforeunload", (e) => {
  if (hostRoomCode || playerRoomCode) {
    e.preventDefault();
    e.returnValue = "";
  }
});

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
