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

function random6Digit() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

function format6Digit(code) {
  return String(code).length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code;
}

function extractRoomCode(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  try {
    const u = new URL(s);
    const param = u.searchParams.get("room") || "";
    if (/^[A-Za-z0-9_-]{4,64}$/.test(param)) return param;
  } catch (_) {}
  const digits = s.replace(/\D/g, "");
  if (digits.length === 6) return digits;
  return /^[A-Za-z0-9_-]{4,64}$/.test(s) ? s : "";
}

const TEAM_NAME_STORAGE_KEY = "kitsinhhoat_buzzer_team";
const ROOM_TTL_MS = 24 * 60 * 60 * 1000; // 24 giờ

let selectedColor = "#3b82f6";
let currentAuthUid = null;

const { rtdb } = initFirebase();
const rtdbOk = hasRtdbConfigured() && rtdb;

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
const loadingView = document.getElementById("loadingView");
const loadingText = document.getElementById("loadingText");
const loadingError = document.getElementById("loadingError");
const loadingActions = document.getElementById("loadingActions");
const retryInitBtn = document.getElementById("retryInitBtn");
const openManualFromErrorBtn = document.getElementById("openManualFromErrorBtn");

const entryView = document.getElementById("entryView");
const entryJoinBtn = document.getElementById("entryJoinBtn");
const entryCreateBtn = document.getElementById("entryCreateBtn");

const manualJoinView = document.getElementById("manualJoinView");
const cancelManualJoinBtn = document.getElementById("cancelManualJoinBtn");
const joinCodeInput = document.getElementById("joinCodeInput");
const joinRoomBtn = document.getElementById("joinRoomBtn");
const joinError = document.getElementById("joinError");

const hostView = document.getElementById("hostView");
const hostLayout = document.getElementById("hostLayout");
const qrSection = document.getElementById("qrSection");
const teamsSection = document.getElementById("teamsSection");
const hostMainPanel = document.getElementById("hostMainPanel");
const toggleBuzzerBtn = document.getElementById("toggleBuzzerBtn");
const toggleJoinLockBtn = document.getElementById("toggleJoinLockBtn");

const playerView = document.getElementById("playerView");
const playerColorDot = document.getElementById("playerColorDot");
const renameTeamBtn = document.getElementById("renameTeamBtn");
const giantBuzzerBtn = document.getElementById("giantBuzzerBtn");
const muteBtn = document.getElementById("muteBtn");

muteBtn.addEventListener("click", () => {
  audioFX.muted = !audioFX.muted;
  muteBtn.textContent = audioFX.muted ? "🔇" : "🔊";
});

function showView(name) {
  entryView.classList.toggle("hidden", name !== "entry");
  loadingView.classList.toggle("hidden", name !== "loading");
  manualJoinView.classList.toggle("hidden", name !== "manual");
  hostView.classList.toggle("hidden", name !== "host");
  playerView.classList.toggle("hidden", name !== "player");
}

function showLoading(msg) {
  loadingText.textContent = msg;
  loadingError.classList.add("hidden");
  loadingError.textContent = "";
  loadingActions.classList.add("hidden");
  showView("loading");
}

function showLoadingError(msg) {
  loadingError.textContent = msg;
  loadingError.classList.remove("hidden");
  loadingActions.classList.remove("hidden");
  showView("loading");
}

// ============================================================
// HOST LOGIC (Auto-create 6-digit room on open)
// ============================================================
let hostRoomCode = null;
let hostRoomRef = null;
let hostDisconnectArmed = false;
let hostCurrentRoundId = null;
let hostLockedRound = false;
let hostRoomStatus = "locked";
let hostJoinLocked = false;
let hostTeamCount = 0;
let hostEverHadTeam = false;
let hostUnsubs = [];
let pressUnsubs = [];

function syncHostEmptyCleanup() {
  if (!hostRoomRef || !rtdbOk) return;
  const od = rtdbApi.onDisconnect(hostRoomRef);
  // Only auto-remove via onDisconnect if nobody has ever joined this room
  if (!hostEverHadTeam && hostTeamCount === 0 && !hostDisconnectArmed) {
    hostDisconnectArmed = true;
    od.remove().catch(() => {});
  } else if (hostEverHadTeam && hostDisconnectArmed) {
    hostDisconnectArmed = false;
    od.cancel().catch(() => {});
  }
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

function updateHostDynamicLayout() {
  const hasTeams = hostTeamCount > 0;
  hostLayout.classList.toggle("is-empty", !hasTeams);
  teamsSection.classList.toggle("hidden", !hasTeams);
  hostMainPanel.classList.toggle("hidden", !hasTeams);
  // When room is locked and teams are already playing, tuck QR away to reduce clutter
  qrSection.classList.toggle("hidden", hasTeams && hostJoinLocked);
}

function showHostError(msg) {
  const sub = document.getElementById("winnerSub");
  sub.textContent = msg;
  sub.classList.remove("hidden");
}

async function createHostRoomAuto() {
  showLoading("Đang tạo phòng...");
  clearHostListeners();

  if (!rtdbOk) {
    rtdbWarning.classList.remove("hidden");
    showLoadingError("Chưa cấu hình Firebase RTDB.");
    return;
  }

  try {
    const authUser = await requireAnonUser();
    if (!authUser) {
      showLoadingError("Không kết nối được xác thực Firebase.");
      return;
    }

    // Generate a 6-digit room code (900,000 possibilities) and check availability + 24h TTL
    let code = null;
    let roomRef = null;
    for (let attempt = 0; attempt < 20; attempt++) {
      const candidate = random6Digit();
      const candidateRef = rtdbApi.ref(rtdb, `buzzer_rooms/${candidate}`);
      const existingSnap = await rtdbApi.get(candidateRef);
      if (!existingSnap.exists() || isRoomExpired(existingSnap.val())) {
        code = candidate;
        roomRef = candidateRef;
        break;
      }
    }

    if (!code || !roomRef) {
      showLoadingError("Chưa tìm được mã phòng trống. Thử lại!");
      return;
    }

    hostRoomCode = code;
    hostRoomRef = roomRef;
    hostDisconnectArmed = false;
    hostCurrentRoundId = "r_" + Date.now();
    hostLockedRound = true;
    hostRoomStatus = "locked";
    hostJoinLocked = false;
    hostTeamCount = 0;
    hostEverHadTeam = false;

    await rtdbApi.set(roomRef, {
      ownerUid: authUser.uid,
      createdAt: rtdbApi.serverTimestamp(),
      status: "locked",
      joinLocked: false,
      roundId: hostCurrentRoundId,
      winner: null
    });
    syncHostEmptyCleanup();

    document.getElementById("hostRoomCode").textContent = format6Digit(code);
    const joinUrl = `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(code)}`;
    renderQRCode(document.getElementById("hostQr"), joinUrl, 220);

    updateHostDynamicLayout();
    showView("host");

    // Listen to teams
    const teamsRef = rtdbApi.ref(rtdb, `buzzer_rooms/${code}/teams`);
    const unsubTeams = rtdbApi.onValue(
      teamsRef,
      (snap) => {
        const data = snap.val() || {};
        const list = Object.values(data);
        hostTeamCount = list.length;
        if (hostTeamCount > 0) hostEverHadTeam = true;
        document.getElementById("teamCount").textContent = list.length;
        syncHostEmptyCleanup();
        updateHostDynamicLayout();

        const hostTeamList = document.getElementById("hostTeamList");
        hostTeamList.innerHTML = "";
        list.forEach((t) => {
          const div = document.createElement("div");
          div.className = "team-item";
          div.innerHTML = `
            <div style="display:flex;align-items:center;gap:8px;">
              <span class="color-dot" style="background:${t.color || "#3b82f6"}"></span>
              <strong>${escapeHtml(t.name)}</strong>
            </div>
            <button class="btn btn-sm btn-surface" data-kick="${t.id}" aria-label="Xóa đội" style="padding:4px 8px;">✕</button>
          `;
          div.querySelector("[data-kick]").addEventListener("click", () => {
            if (!confirm(`Xóa "${t.name}" khỏi phòng?`)) return;
            rtdbApi.remove(rtdbApi.ref(rtdb, `buzzer_rooms/${code}/teams/${t.id}`)).catch(() => {});
            if (t.uid) {
              rtdbApi.remove(rtdbApi.ref(rtdb, `buzzer_rooms/${code}/allowedUids/${t.uid}`)).catch(() => {});
            }
          });
          hostTeamList.appendChild(div);
        });
      },
      () => {
        showHostError("Mất kết nối danh sách đội.");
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
        showHostError("Mất kết nối tới phòng.");
      }
    );
    hostUnsubs.push(unsubRoom);

    watchPressesForRound(code, hostCurrentRoundId);
  } catch (err) {
    console.error("[Buzzer] createHostRoomAuto error:", err);
    hostRoomCode = null;
    clearHostListeners();
    const detail = err?.code || err?.message || "";
    showLoadingError(
      detail.includes("PERMISSION_DENIED") || detail.includes("permission_denied")
        ? "Bị từ chối quyền Firebase RTDB (PERMISSION_DENIED). Hãy cập nhật database.rules.json trên Firebase Console!"
        : `Không tạo được phòng.${detail ? ` (${detail})` : " Thử lại!"}`
    );
  }
}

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
      snap.forEach((child) => items.push(child.val()));
      items.sort((a, b) => (a.ts || 0) - (b.ts || 0) || String(a.teamId || "").localeCompare(String(b.teamId || "")));

      const logWrap = document.getElementById("pressLogWrap");
      const logEl = document.getElementById("pressLog");
      if (items.length === 0) {
        logWrap.classList.add("hidden");
        logEl.innerHTML = "";
        return;
      }

      logWrap.classList.remove("hidden");
      const firstTs = items[0].ts || 0;
      logEl.innerHTML = "";
      items.forEach((p, idx) => {
        const delta = idx === 0 ? "Nhanh nhất" : `+${Math.max(0, (p.ts || 0) - firstTs)} ms`;
        const row = document.createElement("div");
        row.className = "team-item";
        if (idx === 0) row.style.borderColor = "rgba(245, 158, 11, 0.7)";
        row.innerHTML = `
          <div style="display:flex;align-items:center;gap:8px;">
            <span class="text-muted" style="font-size:0.82rem;font-weight:700;min-width:18px;">${idx + 1}</span>
            <span class="color-dot" style="background:${p.color || "#3b82f6"}"></span>
            <strong>${escapeHtml(p.teamName)}</strong>
          </div>
          <span class="text-muted" style="font-size:0.85rem;font-weight:${idx === 0 ? 700 : 500};">${delta}</span>
        `;
        logEl.appendChild(row);
      });

      if (!hostLockedRound && items[0]) {
        hostLockedRound = true;
        audioFX.playTing();
        try {
          await rtdbApi.update(rtdbApi.ref(rtdb, `buzzer_rooms/${code}`), {
            status: "locked",
            winner: {
              teamId: items[0].teamId,
              teamName: items[0].teamName,
              color: items[0].color || "#f59e0b",
              ts: items[0].ts
            }
          });
        } catch (_) {
          hostLockedRound = false;
        }
      }
    },
    () => {
      showHostError("Mất kết nối lượt bấm.");
    }
  );
  pressUnsubs.push(unsub);
}

function renderHostState(room) {
  const statusLabel = document.getElementById("hostStatusLabel");
  const banner = document.getElementById("winnerBanner");
  const title = document.getElementById("winnerTitle");
  const sub = document.getElementById("winnerSub");

  hostRoomStatus = room.status;
  hostJoinLocked = Boolean(room.joinLocked);
  toggleJoinLockBtn.textContent = hostJoinLocked ? "Mở phòng" : "Khóa phòng";
  toggleJoinLockBtn.className = hostJoinLocked ? "btn btn-sm btn-warning" : "btn btn-sm btn-surface";
  updateHostDynamicLayout();

  banner.classList.remove("is-open", "has-winner");
  sub.classList.add("hidden");
  sub.textContent = "";

  if (room.status === "open") {
    statusLabel.textContent = "Đang mở";
    toggleBuzzerBtn.className = "btn btn-danger btn-lg hero-action";
    toggleBuzzerBtn.textContent = "Khóa chuông";
    banner.classList.add("is-open");
    title.style.color = "";
    title.textContent = "Chờ bấm";
  } else if (room.winner) {
    statusLabel.textContent = "Nhanh nhất";
    toggleBuzzerBtn.className = "btn btn-success btn-lg hero-action";
    toggleBuzzerBtn.textContent = "Câu tiếp";
    banner.classList.add("has-winner");
    title.textContent = room.winner.teamName;
    title.style.color = room.winner.color || "#f59e0b";
  } else {
    statusLabel.textContent = "Đang khóa";
    toggleBuzzerBtn.className = "btn btn-success btn-lg hero-action";
    toggleBuzzerBtn.textContent = "Mở chuông";
    title.style.color = "";
    title.textContent = "Sẵn sàng";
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
    showHostError("Không mở được chuông. Thử lại!");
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
    showHostError("Không khóa được chuông. Thử lại!");
  }
}

toggleBuzzerBtn.addEventListener("click", () => {
  if (hostRoomStatus === "open") lockHostBuzzer();
  else openHostBuzzer();
});

toggleJoinLockBtn.addEventListener("click", async () => {
  if (!hostRoomCode) return;
  const nextLocked = !hostJoinLocked;
  toggleJoinLockBtn.disabled = true;
  try {
    await rtdbApi.update(rtdbApi.ref(rtdb, `buzzer_rooms/${hostRoomCode}`), {
      joinLocked: nextLocked
    });
  } catch (_) {
    showHostError("Không đổi được khóa phòng. Thử lại!");
  } finally {
    toggleJoinLockBtn.disabled = false;
  }
});

// ============================================================
// PLAYER LOGIC (Direct auto-join on QR scan, no form needed)
// ============================================================
let playerRoomCode = null;
let playerId = null;
let playerName = null;
let playerRoundId = null;
let playerHasPressedThisRound = false;
let playerWinSoundRoundId = null;
let playerUnsub = null;

function pickAutoTeamName(existingTeams) {
  let saved = "";
  try {
    saved = (localStorage.getItem(TEAM_NAME_STORAGE_KEY) || "").trim();
  } catch (_) {}

  const existingNames = new Set(existingTeams.map((t) => (t.name || "").trim().toLowerCase()));
  if (saved) {
    if (!existingNames.has(saved.toLowerCase())) return saved;
    let suffix = 2;
    while (existingNames.has(`${saved} (${suffix})`.toLowerCase())) suffix++;
    return `${saved} (${suffix})`;
  }

  let n = 1;
  while (existingNames.has(`đội ${n}`)) n++;
  return `Đội ${n}`;
}

async function joinRoomByCode(rawCode, { fromManual = false } = {}) {
  const code = extractRoomCode(rawCode);
  if (!code) {
    if (fromManual) {
      joinError.textContent = "Mã phòng gồm 6 chữ số.";
      joinCodeInput.focus();
    } else {
      showLoadingError("Link phòng không hợp lệ.");
    }
    return;
  }

  if (!rtdbOk) {
    rtdbWarning.classList.remove("hidden");
    if (fromManual) joinError.textContent = "Chưa cấu hình Firebase RTDB.";
    else showLoadingError("Chưa cấu hình Firebase RTDB.");
    return;
  }

  if (fromManual) {
    joinError.textContent = "";
    joinRoomBtn.disabled = true;
    joinRoomBtn.textContent = "Đang vào...";
  } else {
    showLoading("Đang vào phòng...");
  }

  try {
    const authUser = await requireAnonUser();
    if (!authUser) {
      const msg = "Không kết nối được xác thực Firebase.";
      if (fromManual) joinError.textContent = msg;
      else showLoadingError(msg);
      return;
    }

    const roomRef = rtdbApi.ref(rtdb, `buzzer_rooms/${code}`);
    const snap = await rtdbApi.get(roomRef);
    if (!snap.exists()) {
      const msg = "Không tìm thấy phòng.";
      if (fromManual) joinError.textContent = msg;
      else showLoadingError(msg);
      return;
    }
    const roomData = snap.val();
    if (isRoomExpired(roomData)) {
      const msg = "Phòng đã hết hạn.";
      if (fromManual) joinError.textContent = msg;
      else showLoadingError(msg);
      return;
    }
    const isReturningMember = Boolean(roomData.allowedUids && roomData.allowedUids[authUser.uid]);
    if (roomData.joinLocked && !isReturningMember) {
      const msg = "Phòng đã khóa.";
      if (fromManual) joinError.textContent = msg;
      else showLoadingError(msg);
      return;
    }

    // If user previously auto-created an empty host room, clean it up when switching to player
    if (hostRoomCode && hostRoomCode !== code && hostTeamCount === 0) {
      const emptyCode = hostRoomCode;
      clearHostListeners();
      hostRoomCode = null;
      hostRoomRef = null;
      hostDisconnectArmed = false;
      rtdbApi.remove(rtdbApi.ref(rtdb, `buzzer_rooms/${emptyCode}`)).catch(() => {});
    }

    const existingTeams = Object.values(roomData.teams || {});
    const myExistingTeam = roomData.teams && roomData.teams[authUser.uid];
    const usedColors = new Set(existingTeams.filter((t) => t.id !== authUser.uid).map((t) => t.color).filter(Boolean));
    selectedColor = myExistingTeam?.color || pickUniqueColor(usedColors);

    playerRoomCode = code;
    playerName = myExistingTeam?.name || pickAutoTeamName(existingTeams.filter((t) => t.id !== authUser.uid));
    playerId = authUser.uid;
    playerRoundId = null;
    playerHasPressedThisRound = false;
    playerWinSoundRoundId = null;

    // Remember this uid in allowedUids so turning off screen / closing tab can rejoin even if room is locked
    if (!isReturningMember && !roomData.joinLocked) {
      await rtdbApi.set(rtdbApi.ref(rtdb, `buzzer_rooms/${code}/allowedUids/${authUser.uid}`), true).catch(() => {});
    }

    const teamRef = rtdbApi.ref(rtdb, `buzzer_rooms/${code}/teams/${playerId}`);
    await rtdbApi.set(teamRef, {
      id: playerId,
      uid: authUser.uid,
      name: playerName,
      color: selectedColor,
      joinedAt: myExistingTeam?.joinedAt || rtdbApi.serverTimestamp()
    });
    rtdbApi.onDisconnect(teamRef).remove();

    // If student rejoined mid-round after already pressing, restore pressed state
    if (roomData.roundId) {
      const pressSnap = await rtdbApi.get(
        rtdbApi.ref(rtdb, `buzzer_rooms/${code}/presses/${roomData.roundId}/${playerId}`)
      ).catch(() => null);
      if (pressSnap && pressSnap.exists()) {
        playerRoundId = roomData.roundId;
        playerHasPressedThisRound = true;
      }
    }

    document.getElementById("playerTeamLabel").textContent = playerName;
    playerColorDot.style.background = selectedColor;
    showView("player");

    playerUnsub = rtdbApi.onValue(
      roomRef,
      (roomSnap) => {
        const room = roomSnap.val();
        if (!room) {
          alert("Phòng đã đóng.");
          leavePlayerRoom();
          return;
        }
        // Detect if host kicked this team using the existing room snapshot (0 extra listeners/bytes)
        if (playerId && !(room.teams && room.teams[playerId])) {
          if (playerUnsub) playerUnsub();
          playerUnsub = null;
          playerRoomCode = null;
          playerId = null;
          playerName = null;
          playerRoundId = null;
          playerHasPressedThisRound = false;
          playerWinSoundRoundId = null;
          giantBuzzerBtn.disabled = true;
          showLoadingError("Bạn đã bị mời khỏi phòng.");
          return;
        }
        if (room.roundId !== playerRoundId) {
          playerRoundId = room.roundId;
          playerHasPressedThisRound = false;
        }
        renderPlayerState(room);
      },
      () => {
        document.getElementById("playerSubMsg").textContent = "Mất kết nối tới phòng.";
      }
    );
  } catch (err) {
    console.error("[Buzzer] joinRoomByCode error:", err);
    const detail = err?.code || err?.message || "";
    const msg =
      detail.includes("PERMISSION_DENIED") || detail.includes("permission_denied")
        ? "Bị từ chối quyền Firebase RTDB (PERMISSION_DENIED)."
        : `Không vào được phòng.${detail ? ` (${detail})` : " Thử lại!"}`;
    if (fromManual) joinError.textContent = msg;
    else showLoadingError(msg);
  } finally {
    if (fromManual) {
      joinRoomBtn.disabled = false;
      joinRoomBtn.textContent = "Vào phòng";
    }
  }
}

renameTeamBtn.addEventListener("click", async () => {
  if (!playerRoomCode || !playerId) return;
  const next = prompt("Tên đội:", playerName);
  if (next === null) return;
  const trimmed = next.trim().slice(0, 24);
  if (!trimmed || trimmed === playerName) return;

  playerName = trimmed;
  document.getElementById("playerTeamLabel").textContent = playerName;
  try {
    localStorage.setItem(TEAM_NAME_STORAGE_KEY, playerName);
  } catch (_) {}
  await rtdbApi.update(rtdbApi.ref(rtdb, `buzzer_rooms/${playerRoomCode}/teams/${playerId}`), {
    name: playerName
  }).catch(() => {});
});

function renderPlayerState(room) {
  const text = document.getElementById("buzzerText");
  const sub = document.getElementById("playerSubMsg");

  giantBuzzerBtn.classList.remove("state-waiting", "state-open", "state-won", "state-locked", "is-pressed");

  if (room.winner) {
    giantBuzzerBtn.disabled = true;
    if (room.winner.teamId === playerId) {
      giantBuzzerBtn.classList.add("state-won");
      text.textContent = "TRƯỚC";
      sub.textContent = "";
      if (playerWinSoundRoundId !== room.roundId) {
        playerWinSoundRoundId = room.roundId;
        audioFX.playTing();
        navigator.vibrate?.([80, 40, 120]);
      }
    } else {
      giantBuzzerBtn.classList.add("state-locked");
      text.textContent = "ĐÃ KHÓA";
      sub.textContent = room.winner.teamName;
    }
    return;
  }

  if (room.status === "open" && !playerHasPressedThisRound) {
    giantBuzzerBtn.disabled = false;
    giantBuzzerBtn.classList.add("state-open");
    text.textContent = "BẤM";
    sub.textContent = "";
  } else if (playerHasPressedThisRound) {
    giantBuzzerBtn.disabled = true;
    giantBuzzerBtn.classList.add("state-waiting");
    text.textContent = "ĐÃ BẤM";
    sub.textContent = "";
  } else {
    giantBuzzerBtn.disabled = true;
    giantBuzzerBtn.classList.add("state-waiting");
    text.textContent = "CHỜ";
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
    document.getElementById("playerSubMsg").textContent = "Lỗi mạng — chạm lại!";
  }
}

giantBuzzerBtn.addEventListener("pointerdown", (e) => {
  if (giantBuzzerBtn.disabled) return;
  e.preventDefault();
  triggerPlayerPress();
});

giantBuzzerBtn.addEventListener("click", (e) => {
  if (e.detail === 0) triggerPlayerPress();
});

function leavePlayerRoom() {
  if (playerUnsub) playerUnsub();
  playerUnsub = null;
  if (playerRoomCode && playerId && rtdbOk) {
    rtdbApi.remove(rtdbApi.ref(rtdb, `buzzer_rooms/${playerRoomCode}/teams/${playerId}`)).catch(() => {});
    if (currentAuthUid) {
      rtdbApi.remove(rtdbApi.ref(rtdb, `buzzer_rooms/${playerRoomCode}/allowedUids/${currentAuthUid}`)).catch(() => {});
    }
  }
  playerRoomCode = null;
  playerId = null;
  playerName = null;
  playerRoundId = null;
  playerHasPressedThisRound = false;
  playerWinSoundRoundId = null;

  // Return cleanly to the 2-button entry screen
  if (window.location.search.includes("room=")) {
    window.history.replaceState({}, "", window.location.pathname);
  }
  showView("entry");
}

document.getElementById("leaveRoomBtn").addEventListener("click", () => {
  if (confirm("Rời phòng?")) leavePlayerRoom();
});

// Entry buttons (clear 2-choice flow: Tham gia / Tạo phòng)
entryJoinBtn.addEventListener("click", () => {
  joinError.textContent = "";
  joinCodeInput.value = "";
  showView("manual");
  setTimeout(() => joinCodeInput.focus(), 40);
});

entryCreateBtn.addEventListener("click", () => {
  createHostRoomAuto();
});

openManualFromErrorBtn.addEventListener("click", () => {
  joinError.textContent = "";
  joinCodeInput.value = "";
  showView("manual");
  setTimeout(() => joinCodeInput.focus(), 40);
});

cancelManualJoinBtn.addEventListener("click", () => {
  showView("entry");
});

joinCodeInput.addEventListener("input", () => {
  const digits = joinCodeInput.value.replace(/\D/g, "").slice(0, 6);
  if (joinCodeInput.value !== digits) joinCodeInput.value = digits;
  joinError.textContent = "";
});

joinCodeInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    joinRoomBtn.click();
  }
});

joinRoomBtn.addEventListener("click", () => {
  joinRoomByCode(joinCodeInput.value, { fromManual: true });
});

retryInitBtn.addEventListener("click", () => {
  const roomFromUrl = new URLSearchParams(window.location.search).get("room");
  if (roomFromUrl) joinRoomByCode(roomFromUrl);
  else createHostRoomAuto();
});

// Keyboard shortcuts: Space for host toggle; Space/Enter for player buzz
document.addEventListener("keydown", (e) => {
  const el = document.activeElement;
  const tag = (el?.tagName || "").toLowerCase();
  if (tag === "input" || tag === "textarea" || tag === "select" || tag === "button" || tag === "a") return;
  if (e.repeat) return;

  if (hostRoomCode && hostTeamCount > 0 && e.code === "Space") {
    e.preventDefault();
    toggleBuzzerBtn.click();
  } else if (playerRoomCode && (e.code === "Space" || e.code === "Enter")) {
    if (!giantBuzzerBtn.disabled) {
      e.preventDefault();
      triggerPlayerPress();
    }
  }
});

document.querySelector('a[href="../../index.html"]')?.addEventListener("click", async (e) => {
  if (hostRoomCode && rtdbOk) {
    if (hostTeamCount > 0 && !confirm("Đóng phòng và thoát?")) {
      e.preventDefault();
      return;
    }
    e.preventDefault();
    const oldCode = hostRoomCode;
    clearHostListeners();
    hostRoomCode = null;
    hostRoomRef = null;
    hostDisconnectArmed = false;
    await rtdbApi.remove(rtdbApi.ref(rtdb, `buzzer_rooms/${oldCode}`)).catch(() => {});
    window.location.href = "../../index.html";
    return;
  }
  if (playerRoomCode && !confirm("Rời phòng và thoát?")) {
    e.preventDefault();
  }
});

window.addEventListener("beforeunload", (e) => {
  if ((hostRoomCode && hostTeamCount > 0) || playerRoomCode) {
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

// ============================================================
// BOOT: ?room= -> auto-join player | no param -> 2-button entry
// ============================================================
const bootRoom = new URLSearchParams(window.location.search).get("room");
if (bootRoom) {
  joinRoomByCode(bootRoom);
} else {
  showView("entry");
}
