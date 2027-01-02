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

const TEAM_NAME_STORAGE_KEY = "kitsinhhoat_buzzer_team";
const ROOM_TTL_MS = 24 * 60 * 60 * 1000; // 24 giờ

let selectedColor = "#3b82f6";
let currentAuthUid = null;

const { rtdb } = initFirebase();
const rtdbOk = hasRtdbConfigured() && rtdb;
if (rtdbOk) {
  ensureAnonAuth().then((user) => {
    if (user?.uid) currentAuthUid = user.uid;
  });
}

function isRoomExpired(room) {
  if (!room || !room.createdAt) return false;
  return Date.now() - room.createdAt > ROOM_TTL_MS;
}

async function requireAnonUser() {
  if (!rtdbOk) return null;
  const user = await ensureAnonAuth();
  if (user?.uid) currentAuthUid = user.uid;
  return user;
}

// Elements
const rtdbWarning = document.getElementById("rtdbWarning");
const lobbyView = document.getElementById("lobbyView");
const hostEntryCard = document.getElementById("hostEntryCard");
const qrRoomBadgeWrap = document.getElementById("qrRoomBadgeWrap");
const changeRoomBtn = document.getElementById("changeRoomBtn");
const joinCodeField = document.getElementById("joinCodeField");
const joinCodeInput = document.getElementById("joinCodeInput");
const teamNameInput = document.getElementById("teamNameInput");
const createRoomBtn = document.getElementById("createRoomBtn");
const createError = document.getElementById("createError");
const joinRoomBtn = document.getElementById("joinRoomBtn");
const joinError = document.getElementById("joinError");
const hostView = document.getElementById("hostView");
const toggleBuzzerBtn = document.getElementById("toggleBuzzerBtn");
const playerView = document.getElementById("playerView");
const playerColorDot = document.getElementById("playerColorDot");
const giantBuzzerBtn = document.getElementById("giantBuzzerBtn");
const muteBtn = document.getElementById("muteBtn");

if (!rtdbOk) {
  rtdbWarning.classList.remove("hidden");
}

muteBtn.addEventListener("click", () => {
  audioFX.muted = !audioFX.muted;
  muteBtn.textContent = audioFX.muted ? "🔇" : "🔊";
});

// Restore last used team name for frictionless rejoin
try {
  const savedName = localStorage.getItem(TEAM_NAME_STORAGE_KEY);
  if (savedName) teamNameInput.value = savedName;
} catch (_) {}

function exitQrFocusMode() {
  lobbyView.classList.remove("lobby-qr-mode");
  hostEntryCard.classList.remove("hidden");
  qrRoomBadgeWrap.classList.add("hidden");
  joinCodeField.classList.remove("hidden");
  joinCodeInput.focus();
  joinCodeInput.select();
}

changeRoomBtn.addEventListener("click", exitQrFocusMode);

const ROOM_ID_RE = /^[A-Za-z0-9_-]{4,64}$/;

function extractRoomId(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  try {
    const u = new URL(s);
    const param = u.searchParams.get("room") || "";
    if (ROOM_ID_RE.test(param)) return param;
  } catch (_) {}
  const match = s.match(/[?&]room=([A-Za-z0-9_-]{4,64})/);
  if (match) return match[1];
  return ROOM_ID_RE.test(s) ? s : "";
}

joinCodeInput.addEventListener("input", () => {
  joinError.textContent = "";
});

joinCodeInput.addEventListener("paste", () => {
  setTimeout(() => {
    const id = extractRoomId(joinCodeInput.value);
    if (id && !teamNameInput.value.trim()) teamNameInput.focus();
  }, 0);
});

teamNameInput.addEventListener("input", () => {
  joinError.textContent = "";
});

joinCodeInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    if (extractRoomId(joinCodeInput.value) && teamNameInput.value.trim()) {
      joinRoomBtn.click();
    } else {
      teamNameInput.focus();
    }
  }
});

teamNameInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    joinRoomBtn.click();
  }
});

// Pre-fill room ID from QR URL (?room=<id>) and collapse lobby to 1-step join
const urlParams = new URLSearchParams(window.location.search);
const roomFromUrl = extractRoomId(urlParams.get("room") || "");
if (roomFromUrl) {
  joinCodeInput.value = roomFromUrl;
  lobbyView.classList.add("lobby-qr-mode");
  hostEntryCard.classList.add("hidden");
  joinCodeField.classList.add("hidden");
  qrRoomBadgeWrap.classList.remove("hidden");
  setTimeout(() => teamNameInput.focus(), 50);
}

// ============================================================
// HOST LOGIC
// ============================================================
let hostRoomCode = null;
let hostCurrentRoundId = null;
let hostLockedRound = false;
let hostRoomStatus = "locked";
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

async function copyTextSafe(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (_) {}
  }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch (_) {}
  ta.remove();
  return ok;
}

createRoomBtn.addEventListener("click", async () => {
  createError.textContent = "";
  if (!rtdbOk) {
    createError.textContent = "Vui lòng cấu hình Firebase RTDB ở Trang Chủ trước!";
    return;
  }
  createRoomBtn.disabled = true;
  createRoomBtn.textContent = "Đang tạo...";
  try {
    const authUser = await requireAnonUser();
    if (!authUser) {
      createError.textContent = "Không kết nối được xác thực Firebase. Thử tải lại trang!";
      return;
    }

    // Firebase push() generates a globally unique ID — guaranteed zero collision
    const roomRef = rtdbApi.push(rtdbApi.ref(rtdb, "buzzer_rooms"));
    const code = roomRef.key;

    hostRoomCode = code;
    hostCurrentRoundId = "r_" + Date.now();
    hostLockedRound = true;
    hostRoomStatus = "locked";

    await rtdbApi.set(roomRef, {
      ownerUid: authUser.uid,
      createdAt: rtdbApi.serverTimestamp(),
      status: "locked",
      roundId: hostCurrentRoundId,
      winner: null
    });

    lobbyView.classList.add("hidden");
    hostView.classList.remove("hidden");

    document.getElementById("hostRoomCode").textContent = `ID: ${code.slice(-6)}`;
    const joinUrl = `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(code)}`;
    document.getElementById("hostJoinUrl").textContent = joinUrl;
    renderQRCode(document.getElementById("hostQr"), joinUrl, 210);

    const copyLinkBtn = document.getElementById("copyLinkBtn");
    copyLinkBtn.onclick = async () => {
      const ok = await copyTextSafe(joinUrl);
      copyLinkBtn.textContent = ok ? "✅ Đã copy link" : "Không copy được";
      setTimeout(() => (copyLinkBtn.textContent = "Copy Link"), 1500);
    };

    // Listen to teams
    const teamsRef = rtdbApi.ref(rtdb, `buzzer_rooms/${code}/teams`);
    const unsubTeams = rtdbApi.onValue(
      teamsRef,
      (snap) => {
        const data = snap.val() || {};
        const list = Object.values(data);
        document.getElementById("teamCount").textContent = list.length;
        const hostTeamList = document.getElementById("hostTeamList");
        hostTeamList.innerHTML = list.length
          ? ""
          : `<div class="text-muted" style="font-size:0.88rem;">Chưa có đội nào vào phòng.</div>`;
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
            rtdbApi.remove(rtdbApi.ref(rtdb, `buzzer_rooms/${code}/teams/${t.id}`)).catch(() => {});
          });
          hostTeamList.appendChild(div);
        });
      },
      () => {
        const hostTeamList = document.getElementById("hostTeamList");
        hostTeamList.innerHTML = `<div class="text-muted" style="font-size:0.88rem;">Mất kết nối danh sách đội.</div>`;
      }
    );
    hostUnsubs.push(unsubTeams);

    // Listen to room state
    const unsubRoom = rtdbApi.onValue(
      roomRef,
      (snap) => {
        const room = snap.val();
        if (!room) return;
        renderHostState(room);
      },
      () => {
        document.getElementById("winnerSub").textContent = "Mất kết nối tới Firebase. Kiểm tra mạng!";
      }
    );
    hostUnsubs.push(unsubRoom);

    watchPressesForRound(code, hostCurrentRoundId);
  } catch (err) {
    hostRoomCode = null;
    clearHostListeners();
    createError.textContent = "Không tạo được phòng. Thử lại sau nhé!";
  } finally {
    createRoomBtn.disabled = false;
    createRoomBtn.textContent = "Tạo Phòng";
  }
});

function watchPressesForRound(code, roundId) {
  pressUnsubs.forEach((u) => typeof u === "function" && u());
  pressUnsubs = [];

  const pressesQuery = rtdbApi.query(
    rtdbApi.ref(rtdb, `buzzer_rooms/${code}/presses/${roundId}`),
    rtdbApi.orderByChild("ts"),
    rtdbApi.limitToFirst(10)
  );

  const unsub = rtdbApi.onValue(
    pressesQuery,
    async (snap) => {
      const items = [];
      snap.forEach((child) => {
        items.push(child.val());
      });
      items.sort((a, b) => (a.ts || 0) - (b.ts || 0) || String(a.teamId || "").localeCompare(String(b.teamId || "")));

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
        try {
          await rtdbApi.update(rtdbApi.ref(rtdb, `buzzer_rooms/${code}`), {
            status: "locked",
            winner: {
              teamId: items[0].teamId,
              teamName: items[0].teamName,
              color: items[0].color || "#fbbf24",
              ts: items[0].ts
            }
          });
        } catch (_) {
          hostLockedRound = false;
        }
      }
    },
    () => {
      document.getElementById("pressLog").innerHTML = `<div class="text-muted" style="font-size:0.9rem;">Mất kết nối dữ liệu lượt bấm.</div>`;
    }
  );
  pressUnsubs.push(unsub);
}

function renderHostState(room) {
  const pill = document.getElementById("hostStatusPill");
  const banner = document.getElementById("winnerBanner");
  const emoji = document.getElementById("winnerEmoji");
  const title = document.getElementById("winnerTitle");
  const sub = document.getElementById("winnerSub");

  hostRoomStatus = room.status;
  banner.classList.remove("is-open", "has-winner");

  if (room.status === "open") {
    pill.className = "pill pill-green";
    pill.textContent = "🟢 Đang mở";
    toggleBuzzerBtn.className = "btn btn-danger btn-lg";
    toggleBuzzerBtn.textContent = "Khóa Chuông";
    banner.classList.add("is-open");
    emoji.textContent = "⚡";
    title.style.color = "";
    title.textContent = "ĐANG MỞ CHUÔNG";
    sub.textContent = "Ai bấm nhanh nhất sẽ tự động khóa các máy khác.";
  } else if (room.winner) {
    pill.className = "pill pill-amber";
    pill.textContent = "🏆 Đã có đội bấm";
    toggleBuzzerBtn.className = "btn btn-success btn-lg";
    toggleBuzzerBtn.textContent = "Mở Chuông";
    banner.classList.add("has-winner");
    emoji.textContent = "🎉";
    title.textContent = `${room.winner.teamName}`;
    title.style.color = room.winner.color || "#fbbf24";
    sub.textContent = "Giành quyền trả lời! Bấm “Mở Chuông” cho câu tiếp.";
  } else {
    pill.className = "pill pill-red";
    pill.textContent = "🔒 Đang khóa";
    toggleBuzzerBtn.className = "btn btn-success btn-lg";
    toggleBuzzerBtn.textContent = "Mở Chuông";
    emoji.textContent = "🔔";
    title.style.color = "";
    title.textContent = "Sẵn sàng";
    sub.textContent = "Bấm “Mở Chuông” khi đọc xong câu hỏi.";
  }
}

async function openHostBuzzer() {
  if (!hostRoomCode) return;
  const nextRoundId = "r_" + Date.now();
  try {
    await rtdbApi.update(rtdbApi.ref(rtdb, `buzzer_rooms/${hostRoomCode}`), {
      status: "open",
      roundId: nextRoundId,
      winner: null
    });
    hostCurrentRoundId = nextRoundId;
    hostLockedRound = false;
    document.getElementById("winnerTitle").style.color = "";
    watchPressesForRound(hostRoomCode, hostCurrentRoundId);
  } catch (_) {
    document.getElementById("winnerSub").textContent = "Không mở được chuông. Kiểm tra mạng rồi thử lại!";
  }
}

async function lockHostBuzzer() {
  if (!hostRoomCode) return;
  hostLockedRound = true;
  try {
    await rtdbApi.update(rtdbApi.ref(rtdb, `buzzer_rooms/${hostRoomCode}`), {
      status: "locked"
    });
  } catch (_) {
    document.getElementById("winnerSub").textContent = "Không khóa được chuông. Kiểm tra mạng rồi thử lại!";
  }
}

toggleBuzzerBtn.addEventListener("click", () => {
  if (hostRoomStatus === "open") lockHostBuzzer();
  else openHostBuzzer();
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
let playerWinSoundRoundId = null;
let playerUnsub = null;

joinRoomBtn.addEventListener("click", async () => {
  joinError.textContent = "";

  if (!rtdbOk) {
    joinError.textContent = "Chưa cấu hình Firebase RTDB!";
    return;
  }

  const code = extractRoomId(joinCodeInput.value);
  const name = teamNameInput.value.trim();
  if (!code) {
    joinError.textContent = "Quét mã QR hoặc dán link phòng hợp lệ nhé.";
    joinCodeInput.focus();
    return;
  }
  if (!name) {
    joinError.textContent = "Nhập tên đội của bạn nhé.";
    teamNameInput.focus();
    return;
  }

  joinRoomBtn.disabled = true;
  joinRoomBtn.textContent = "Đang vào...";
  try {
    const authUser = await requireAnonUser();
    if (!authUser) {
      joinError.textContent = "Không kết nối được xác thực Firebase. Thử tải lại trang!";
      return;
    }

    const roomRef = rtdbApi.ref(rtdb, `buzzer_rooms/${code}`);
    const snap = await rtdbApi.get(roomRef);
    if (!snap.exists()) {
      joinError.textContent = `Không tìm thấy phòng ${code}. Kiểm tra lại mã phòng!`;
      return;
    }
    const roomData = snap.val();
    if (isRoomExpired(roomData)) {
      joinError.textContent = `Phòng ${code} đã hết hạn (> 24 giờ). Hãy nhờ Quản trò tạo phòng mới!`;
      return;
    }

    try {
      localStorage.setItem(TEAM_NAME_STORAGE_KEY, name);
    } catch (_) {}

    const existingTeams = Object.values(roomData.teams || {});
    const usedColors = new Set(existingTeams.map((t) => t.color).filter(Boolean));
    selectedColor = pickUniqueColor(usedColors);

    // Avoid confusing duplicate names without bouncing the player back
    const existingNames = new Set(existingTeams.map((t) => (t.name || "").trim().toLowerCase()));
    let finalName = name;
    if (existingNames.has(finalName.toLowerCase())) {
      let suffix = 2;
      while (existingNames.has(`${name} (${suffix})`.toLowerCase())) suffix++;
      finalName = `${name} (${suffix})`;
    }

    playerRoomCode = code;
    playerName = finalName;
    playerId = "t_" + Math.random().toString(36).slice(2, 10);
    playerRoundId = null;
    playerHasPressedThisRound = false;
    playerWinSoundRoundId = null;

    const teamRef = rtdbApi.ref(rtdb, `buzzer_rooms/${code}/teams/${playerId}`);
    await rtdbApi.set(teamRef, {
      id: playerId,
      uid: authUser.uid,
      name: playerName,
      color: selectedColor,
      joinedAt: rtdbApi.serverTimestamp()
    });
    rtdbApi.onDisconnect(teamRef).remove();

    lobbyView.classList.add("hidden");
    playerView.classList.remove("hidden");
    document.getElementById("playerRoomLabel").textContent = code.length > 8 ? code.slice(-6) : code;
    document.getElementById("playerTeamLabel").textContent = playerName;
    playerColorDot.style.background = selectedColor;

    playerUnsub = rtdbApi.onValue(
      roomRef,
      (roomSnap) => {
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
      },
      () => {
        document.getElementById("playerSubMsg").textContent = "Mất kết nối tới phòng. Kiểm tra mạng!";
      }
    );
  } catch (err) {
    joinError.textContent = "Không vào được phòng. Thử lại nhé!";
  } finally {
    joinRoomBtn.disabled = false;
    joinRoomBtn.textContent = "Vào Phòng";
  }
});

function renderPlayerState(room) {
  const icon = document.getElementById("buzzerIcon");
  const text = document.getElementById("buzzerText");
  const sub = document.getElementById("playerSubMsg");

  giantBuzzerBtn.classList.remove("state-waiting", "state-open", "state-won", "state-locked", "is-pressed");

  if (room.winner) {
    giantBuzzerBtn.disabled = true;
    if (room.winner.teamId === playerId) {
      giantBuzzerBtn.classList.add("state-won");
      icon.textContent = "🎉";
      text.textContent = "BẠN TRƯỚC!";
      sub.textContent = "Trả lời ngay!";
      if (playerWinSoundRoundId !== room.roundId) {
        playerWinSoundRoundId = room.roundId;
        audioFX.playTing();
        navigator.vibrate?.([80, 40, 120]);
      }
    } else {
      giantBuzzerBtn.classList.add("state-locked");
      icon.textContent = "🔒";
      text.textContent = "ĐÃ KHÓA";
      sub.textContent = `${room.winner.teamName} nhanh hơn!`;
    }
    return;
  }

  if (room.status === "open" && !playerHasPressedThisRound) {
    giantBuzzerBtn.disabled = false;
    giantBuzzerBtn.classList.add("state-open");
    icon.textContent = "🔔";
    text.textContent = "BẤM NGAY!";
    sub.textContent = "";
  } else if (playerHasPressedThisRound) {
    giantBuzzerBtn.disabled = true;
    giantBuzzerBtn.classList.add("state-waiting");
    icon.textContent = "⏳";
    text.textContent = "ĐÃ BẤM";
    sub.textContent = "Đang chốt thứ tự...";
  } else {
    giantBuzzerBtn.disabled = true;
    giantBuzzerBtn.classList.add("state-waiting");
    icon.textContent = "⏳";
    text.textContent = "CHỜ MỞ";
    sub.textContent = "";
  }
}

async function triggerPlayerPress() {
  if (!playerRoomCode || !playerRoundId || playerHasPressedThisRound || giantBuzzerBtn.disabled) return;
  playerHasPressedThisRound = true;
  giantBuzzerBtn.classList.add("is-pressed");
  navigator.vibrate?.(40);

  const pressRef = rtdbApi.ref(rtdb, `buzzer_rooms/${playerRoomCode}/presses/${playerRoundId}/${playerId}`);
  try {
    await rtdbApi.set(pressRef, {
      teamId: playerId,
      uid: currentAuthUid,
      teamName: playerName,
      color: selectedColor,
      ts: rtdbApi.serverTimestamp()
    });
  } catch (_) {
    playerHasPressedThisRound = false;
    giantBuzzerBtn.classList.remove("is-pressed");
    giantBuzzerBtn.disabled = false;
    document.getElementById("playerSubMsg").textContent = "Lỗi mạng khi bấm — chạm lại ngay!";
  }
}

// Instant response on touch/mouse down without double-firing click
giantBuzzerBtn.addEventListener("pointerdown", (e) => {
  if (giantBuzzerBtn.disabled) return;
  e.preventDefault();
  triggerPlayerPress();
});

giantBuzzerBtn.addEventListener("click", (e) => {
  if (e.detail === 0) triggerPlayerPress(); // keyboard activation
});

// Keyboard shortcuts: Space for host toggle; Space/Enter for player buzz
document.addEventListener("keydown", (e) => {
  const el = document.activeElement;
  const tag = (el?.tagName || "").toLowerCase();
  if (tag === "input" || tag === "textarea" || tag === "select" || tag === "button" || tag === "a") return;
  if (e.repeat) return;

  if (hostRoomCode && e.code === "Space") {
    e.preventDefault();
    toggleBuzzerBtn.click();
  } else if (playerRoomCode && (e.code === "Space" || e.code === "Enter")) {
    if (!giantBuzzerBtn.disabled) {
      e.preventDefault();
      triggerPlayerPress();
    }
  }
});

function leavePlayerRoom() {
  if (playerUnsub) playerUnsub();
  playerUnsub = null;
  if (playerRoomCode && playerId && rtdbOk) {
    rtdbApi.remove(rtdbApi.ref(rtdb, `buzzer_rooms/${playerRoomCode}/teams/${playerId}`)).catch(() => {});
  }
  playerRoomCode = null;
  playerId = null;
  playerName = null;
  playerRoundId = null;
  playerHasPressedThisRound = false;
  playerWinSoundRoundId = null;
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
