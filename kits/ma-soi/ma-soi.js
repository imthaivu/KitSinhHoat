import { initFirebase, ensureAnonAuth, hasRtdbConfigured, rtdbApi } from "../../js/firebase-config.js";

const ROLES = {
  wolf: { name: "Ma Sói", emoji: "🐺", desc: "Ban đêm cùng đồng bọn chọn cắn 1 người." },
  seer: { name: "Tiên Tri", emoji: "🔮", desc: "Mỗi đêm soi 1 người để biết là Sói hay Người tốt." },
  guard: { name: "Bảo Vệ", emoji: "🛡️", desc: "Mỗi đêm chọn bảo vệ 1 người khỏi bị Sói cắn." },
  witch: { name: "Phù Thủy", emoji: "🧪", desc: "Có 1 bình cứu người bị cắn và 1 bình độc." },
  hunter: { name: "Thợ Săn", emoji: "🏹", desc: "Nếu bị loại, có thể kéo theo 1 người." },
  villager: { name: "Dân Làng", emoji: "🧑‍🌾", desc: "Tìm và bỏ phiếu loại hết Ma Sói vào ban ngày." }
};

const PHASE_LABELS = {
  lobby: "Phòng chờ",
  night: "🌙 Ban Đêm",
  day: "☀️ Ban Ngày",
  vote: "🗳️ Bỏ Phiếu"
};

const { rtdb } = initFirebase();
const rtdbOk = hasRtdbConfigured() && rtdb;
if (rtdbOk) ensureAnonAuth();

const lobbyView = document.getElementById("lobbyView");
const hostView = document.getElementById("hostView");
const playerView = document.getElementById("playerView");
const phaseBadge = document.getElementById("phaseBadge");

if (!rtdbOk) {
  document.getElementById("rtdbWarning").classList.remove("hidden");
}

const urlRoom = new URLSearchParams(window.location.search).get("room");
if (urlRoom) {
  document.getElementById("joinCodeInput").value = urlRoom.slice(0, 4);
}

// Lazy load QR helper
import("../../js/qr-helper.js").then(({ renderQRCode }) => {
  window._renderMaSoiQR = renderQRCode;
});

// ============================================================
// HOST
// ============================================================
let hostCode = null;
let hostRoomData = null;
let hostUnsub = null;

document.getElementById("createGameBtn").addEventListener("click", async () => {
  if (!rtdbOk) return alert("Vui lòng cấu hình Firebase RTDB ở Trang Chủ trước!");
  hostCode = String(Math.floor(1000 + Math.random() * 9000));
  const roomRef = rtdbApi.ref(rtdb, `werewolf_rooms/${hostCode}`);
  await rtdbApi.set(roomRef, {
    createdAt: rtdbApi.serverTimestamp(),
    phase: "lobby",
    announcement: "Chờ mọi người vào phòng...",
    nightActions: {},
    votes: {}
  });

  lobbyView.classList.add("hidden");
  hostView.classList.remove("hidden");
  document.getElementById("hostRoomCode").textContent = hostCode;

  const joinUrl = `${window.location.origin}${window.location.pathname}?room=${hostCode}`;
  window._renderMaSoiQR?.(document.getElementById("hostQr"), joinUrl, 150);

  hostUnsub = rtdbApi.onValue(roomRef, (snap) => {
    hostRoomData = snap.val();
    if (!hostRoomData) return;
    renderHost(hostRoomData);
  });
});

function renderHost(room) {
  phaseBadge.textContent = PHASE_LABELS[room.phase] || room.phase;
  const players = Object.values(room.players || {});
  document.getElementById("hostPlayerCount").textContent = players.length;

  const night = room.nightActions || {};
  const summaryParts = [];
  if (night.wolfTarget) summaryParts.push(`🐺 Cắn: ${room.players?.[night.wolfTarget]?.name || "?"}`);
  if (night.guardTarget) summaryParts.push(`🛡️ Bảo vệ: ${room.players?.[night.guardTarget]?.name || "?"}`);
  if (night.seerTarget) summaryParts.push(`🔮 Soi: ${room.players?.[night.seerTarget]?.name || "?"}`);
  if (night.witchSave) summaryParts.push(`🧪 Cứu người`);
  if (night.witchPoison) summaryParts.push(`☠️ Độc: ${room.players?.[night.witchPoison]?.name || "?"}`);
  document.getElementById("hostNightSummary").textContent =
    summaryParts.length ? summaryParts.join(" | ") : room.announcement || "Sẵn sàng.";

  const listEl = document.getElementById("hostPlayerList");
  listEl.innerHTML = "";
  const votes = room.votes || {};
  const voteCounts = {};
  Object.values(votes).forEach((targetId) => {
    voteCounts[targetId] = (voteCounts[targetId] || 0) + 1;
  });

  players.forEach((p) => {
    const roleInfo = p.role ? ROLES[p.role] : null;
    const vCount = voteCounts[p.id] || 0;
    const row = document.createElement("div");
    row.className = "player-chip" + (p.alive === false ? " dead" : "");
    row.innerHTML = `
      <div>
        <strong>${escapeHtml(p.name)}</strong>
        ${roleInfo ? `<span class="pill" style="margin-left:6px;">${roleInfo.emoji} ${roleInfo.name}</span>` : ""}
        ${vCount ? `<span class="pill pill-red" style="margin-left:4px;">🗳️ ${vCount} phiếu</span>` : ""}
      </div>
      <div style="display:flex;gap:6px;">
        <button class="btn btn-sm" data-toggle="${p.id}">${p.alive === false ? "Hồi sinh" : "Loại"}</button>
        <button class="btn btn-sm btn-ghost" data-kick="${p.id}">✕</button>
      </div>
    `;
    row.querySelector("[data-toggle]").addEventListener("click", () => {
      rtdbApi.update(rtdbApi.ref(rtdb, `werewolf_rooms/${hostCode}/players/${p.id}`), {
        alive: p.alive === false
      });
    });
    row.querySelector("[data-kick]").addEventListener("click", () => {
      rtdbApi.remove(rtdbApi.ref(rtdb, `werewolf_rooms/${hostCode}/players/${p.id}`));
    });
    listEl.appendChild(row);
  });
}

document.getElementById("dealRolesBtn").addEventListener("click", async () => {
  if (!hostRoomData) return;
  const players = Object.values(hostRoomData.players || {});
  if (players.length < 3) return alert("Cần ít nhất 3 người chơi để chia bài!");

  const deck = [];
  const pushRole = (key, count) => {
    for (let i = 0; i < count; i++) deck.push(key);
  };
  pushRole("wolf", Number(document.getElementById("cntWolf").value) || 0);
  pushRole("seer", Number(document.getElementById("cntSeer").value) || 0);
  pushRole("guard", Number(document.getElementById("cntGuard").value) || 0);
  pushRole("witch", Number(document.getElementById("cntWitch").value) || 0);
  pushRole("hunter", Number(document.getElementById("cntHunter").value) || 0);

  while (deck.length < players.length) deck.push("villager");
  const finalDeck = shuffle(deck.slice(0, players.length));

  const updates = {};
  players.forEach((p, idx) => {
    updates[`players/${p.id}/role`] = finalDeck[idx];
    updates[`players/${p.id}/alive`] = true;
  });
  updates["phase"] = "night";
  updates["nightActions"] = {};
  updates["votes"] = {};
  updates["announcement"] = "🌙 Đã chia bài! Cả làng nhắm mắt, các vai chức năng thực hiện hành động.";

  await rtdbApi.update(rtdbApi.ref(rtdb, `werewolf_rooms/${hostCode}`), updates);
});

document.getElementById("nightPhaseBtn").addEventListener("click", async () => {
  if (!hostCode) return;
  await rtdbApi.update(rtdbApi.ref(rtdb, `werewolf_rooms/${hostCode}`), {
    phase: "night",
    nightActions: {},
    votes: {},
    announcement: "🌙 Màn đêm buông xuống... Cả làng đi ngủ!"
  });
});

document.getElementById("resolveNightBtn").addEventListener("click", async () => {
  if (!hostRoomData) return;
  const night = hostRoomData.nightActions || {};
  const players = hostRoomData.players || {};
  const deadIds = new Set();

  if (night.wolfTarget && night.wolfTarget !== night.guardTarget && !night.witchSave) {
    deadIds.add(night.wolfTarget);
  }
  if (night.witchPoison) {
    deadIds.add(night.witchPoison);
  }

  const updates = {
    phase: "day",
    votes: {}
  };
  deadIds.forEach((id) => {
    if (players[id]) updates[`players/${id}/alive`] = false;
  });

  if (deadIds.size === 0) {
    updates["announcement"] = "☀️ Trời sáng rồi! Đêm qua bình yên, không ai bị loại.";
  } else {
    const names = [...deadIds].map((id) => players[id]?.name || "?").join(", ");
    updates["announcement"] = `☀️ Trời sáng rồi! Đêm qua ${names} đã bị loại khỏi làng.`;
  }
  await rtdbApi.update(rtdbApi.ref(rtdb, `werewolf_rooms/${hostCode}`), updates);
});

document.getElementById("votePhaseBtn").addEventListener("click", async () => {
  if (!hostCode) return;
  await rtdbApi.update(rtdbApi.ref(rtdb, `werewolf_rooms/${hostCode}`), {
    phase: "vote",
    votes: {},
    announcement: "🗳️ Bỏ phiếu treo cổ! Người còn sống hãy chọn 1 nghi phạm."
  });
});

document.getElementById("closeHostRoomBtn").addEventListener("click", async () => {
  if (!hostCode || !confirm("Xóa phòng Ma Sói này?")) return;
  await rtdbApi.remove(rtdbApi.ref(rtdb, `werewolf_rooms/${hostCode}`));
  hostUnsub?.();
  hostCode = null;
  hostView.classList.add("hidden");
  lobbyView.classList.remove("hidden");
});

// ============================================================
// PLAYER
// ============================================================
let pCode = null;
let pId = null;
let pUnsub = null;
let roleVisible = false;

document.getElementById("roleCard").addEventListener("click", () => {
  roleVisible = !roleVisible;
  document.getElementById("roleHiddenHint").classList.toggle("hidden", roleVisible);
  document.getElementById("roleRevealed").classList.toggle("hidden", !roleVisible);
});

document.getElementById("joinGameBtn").addEventListener("click", async () => {
  const errEl = document.getElementById("joinError");
  errEl.textContent = "";
  if (!rtdbOk) return (errEl.textContent = "Chưa cấu hình Firebase RTDB!");

  const code = document.getElementById("joinCodeInput").value.trim();
  const name = document.getElementById("playerNameInput").value.trim();
  if (!/^\d{4}$/.test(code)) return (errEl.textContent = "Mã phòng phải gồm 4 chữ số.");
  if (!name) return (errEl.textContent = "Vui lòng nhập tên của bạn.");

  const roomRef = rtdbApi.ref(rtdb, `werewolf_rooms/${code}`);
  const snap = await rtdbApi.get(roomRef);
  if (!snap.exists()) return (errEl.textContent = `Không tìm thấy phòng ${code}.`);

  pCode = code;
  pId = "p_" + Math.random().toString(36).slice(2, 10);
  const pRef = rtdbApi.ref(rtdb, `werewolf_rooms/${code}/players/${pId}`);
  await rtdbApi.set(pRef, { id: pId, name, alive: true });
  rtdbApi.onDisconnect(pRef).remove();

  lobbyView.classList.add("hidden");
  playerView.classList.remove("hidden");
  document.getElementById("pNameLabel").textContent = name;
  document.getElementById("pRoomLabel").textContent = code;

  pUnsub = rtdbApi.onValue(roomRef, (rSnap) => {
    const room = rSnap.val();
    if (!room) {
      alert("Quản trò đã đóng phòng!");
      leavePlayer();
      return;
    }
    renderPlayer(room);
  });
});

function renderPlayer(room) {
  phaseBadge.textContent = PHASE_LABELS[room.phase] || room.phase;
  document.getElementById("playerAnnouncement").textContent = room.announcement || "";

  const me = room.players?.[pId];
  if (!me) return;

  const aliveBadge = document.getElementById("pAliveBadge");
  aliveBadge.className = "pill " + (me.alive !== false ? "pill-green" : "pill-red");
  aliveBadge.textContent = me.alive !== false ? "Còn sống" : "Đã bị loại";

  const role = me.role ? ROLES[me.role] : null;
  if (role) {
    document.getElementById("roleEmoji").textContent = role.emoji;
    document.getElementById("roleTitle").textContent = role.name;
    document.getElementById("roleDesc").textContent = role.desc;
  }

  const actionPanel = document.getElementById("playerActionPanel");
  const actionTitle = document.getElementById("actionTitle");
  const targetsEl = document.getElementById("actionTargets");
  const feedbackEl = document.getElementById("actionFeedback");

  actionPanel.classList.add("hidden");
  targetsEl.innerHTML = "";
  feedbackEl.textContent = "";

  if (me.alive === false) return;

  const aliveOthers = Object.values(room.players || {}).filter((x) => x.alive !== false);

  if (room.phase === "night" && me.role && ["wolf", "seer", "guard", "witch"].includes(me.role)) {
    actionPanel.classList.remove("hidden");
    if (me.role === "wolf") actionTitle.textContent = "🐺 Chọn người để cắn đêm nay:";
    if (me.role === "seer") actionTitle.textContent = "🔮 Chọn 1 người để soi thân phận:";
    if (me.role === "guard") actionTitle.textContent = "🛡️ Chọn 1 người để bảo vệ:";
    if (me.role === "witch") actionTitle.textContent = "🧪 Phù thủy: Dùng bình độc hoặc cứu người bị cắn:";

    if (me.role === "witch") {
      const saveBtn = document.createElement("button");
      saveBtn.className = "btn btn-success";
      saveBtn.textContent = "💚 Cứu người bị cắn";
      saveBtn.onclick = () => {
        rtdbApi.update(rtdbApi.ref(rtdb, `werewolf_rooms/${pCode}/nightActions`), { witchSave: true });
        feedbackEl.textContent = "✅ Đã dùng bình cứu đêm nay.";
      };
      targetsEl.appendChild(saveBtn);
    }

    aliveOthers.forEach((target) => {
      if (me.role === "seer" && target.id === pId) return;
      const btn = document.createElement("button");
      btn.className = "btn";
      btn.textContent = target.name;
      btn.onclick = () => {
        const keyMap = { wolf: "wolfTarget", seer: "seerTarget", guard: "guardTarget", witch: "witchPoison" };
        rtdbApi.update(rtdbApi.ref(rtdb, `werewolf_rooms/${pCode}/nightActions`), {
          [keyMap[me.role]]: target.id
        });
        if (me.role === "seer") {
          const isWolf = target.role === "wolf";
          feedbackEl.textContent = `🔮 Kết quả soi ${target.name}: ${isWolf ? "🐺 LÀ MA SÓI!" : "🧑‍🌾 NGƯỜI TỐT"}`;
        } else {
          feedbackEl.textContent = `✅ Đã chọn: ${target.name}`;
        }
      };
      targetsEl.appendChild(btn);
    });
  } else if (room.phase === "vote") {
    actionPanel.classList.remove("hidden");
    actionTitle.textContent = "🗳️ Bỏ phiếu treo cổ:";
    aliveOthers.forEach((target) => {
      const btn = document.createElement("button");
      btn.className = "btn";
      btn.textContent = target.name;
      btn.onclick = () => {
        rtdbApi.update(rtdbApi.ref(rtdb, `werewolf_rooms/${pCode}/votes`), { [pId]: target.id });
        feedbackEl.textContent = `🗳️ Bạn đã bỏ phiếu cho ${target.name}`;
      };
      targetsEl.appendChild(btn);
    });
  }
}

function leavePlayer() {
  pUnsub?.();
  pUnsub = null;
  if (pCode && pId && rtdbOk) {
    rtdbApi.remove(rtdbApi.ref(rtdb, `werewolf_rooms/${pCode}/players/${pId}`)).catch(() => {});
  }
  pCode = null;
  playerView.classList.add("hidden");
  lobbyView.classList.remove("hidden");
}

document.getElementById("leaveGameBtn").addEventListener("click", () => {
  if (confirm("Rời phòng Ma Sói?")) leavePlayer();
});

document.querySelector('a[href="../../index.html"]')?.addEventListener("click", (e) => {
  if ((hostCode || pCode) && !confirm("Đang trong phòng Ma Sói. Bạn có chắc muốn thoát?")) {
    e.preventDefault();
  }
});

window.addEventListener("beforeunload", (e) => {
  if (hostCode || pCode) {
    e.preventDefault();
    e.returnValue = "";
  }
});

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function escapeHtml(str) {
  return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
