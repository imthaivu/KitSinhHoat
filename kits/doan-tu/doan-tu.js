import { initFirebase, ensureAnonAuth, isFirebaseConfigured, firestoreApi } from "../../js/firebase-config.js";
import { audioFX } from "../../js/audio-fx.js";

const BUILTIN_PACKS = [
  {
    id: "builtin_do_an",
    name: "Đồ ăn & Thức uống Việt",
    icon: "🍜",
    words: ["Phở bò", "Bánh mì", "Bún chả", "Cơm tấm", "Gỏi cuốn", "Bánh xèo", "Bún đậu mắm tôm", "Trà sữa", "Cà phê sữa đá", "Chè thái", "Bánh chưng", "Xôi xéo", "Hủ tiếu", "Bò kho", "Nem chua rán", "Ốc hương", "Cháo lòng", "Bánh cuốn", "Mì Quảng", "Cao lầu"]
  },
  {
    id: "builtin_dong_vat",
    name: "Động vật quen thuộc",
    icon: "🦁",
    words: ["Con mèo", "Chim cánh cụt", "Cá mập", "Voi châu Phi", "Hươu cao cổ", "Kangaroo", "Gấu trúc", "Bạch tuộc", "Tắc kè hoa", "Chó Shiba", "Con lười", "Đại bàng", "Cá heo", "Chuồn chuồn", "Nhím biển", "Hải cẩu", "Lạc đà", "Bồ nông", "Sóc bay", "Hà mã"]
  },
  {
    id: "builtin_nghe_nghiep",
    name: "Nghề nghiệp",
    icon: "👩‍🚀",
    words: ["Lập trình viên", "Bác sĩ phẫu thuật", "Phi hành gia", "Đầu bếp", "Lính cứu hỏa", "MC dẫn chương trình", "Nhiếp ảnh gia", "Giáo viên", "Kiến trúc sư", "Cầu thủ bóng đá", "Thợ lặn", "Ảo thuật gia", "Shipper", "Streamer", "Luật sư", "Phi công", "Nông dân", "Thợ làm bánh"]
  },
  {
    id: "builtin_dia_danh",
    name: "Địa danh Việt Nam",
    icon: "🗺️",
    words: ["Vịnh Hạ Long", "Phố cổ Hội An", "Đà Lạt", "Phú Quốc", "Sapa", "Cố đô Huế", "Hồ Hoàn Kiếm", "Chợ Bến Thành", "Động Phong Nha", "Cầu Vàng Đà Nẵng", "Mũi Né", "Côn Đảo", "Tràng An", "Tà Xùa", "Đỉnh Fansipan", "Bà Nà Hills"]
  },
  {
    id: "builtin_hanh_dong",
    name: "Hành động (Diễn tả)",
    icon: "🤸",
    words: ["Đánh răng", "Lái xe máy", "Chụp ảnh tự sướng", "Bơi ếch", "Nhảy dây", "Nấu mì tôm", "Ngủ gật trong lớp", "Tập gym", "Hát karaoke", "Đi cà kheo", "Trượt ván", "Câu cá", "Vắt cam", "Thổi nến sinh nhật", "Đá cầu", "Leo núi"]
  },
  {
    id: "builtin_cong_nghe",
    name: "Công nghệ & Gen Z",
    icon: "💻",
    words: ["Wi-Fi mất kết nối", "Sạc dự phòng", "ChatGPT", "TikTok", "Code bug", "Deadline", "Tai nghe Bluetooth", "QR Code", "Livestream", "Meme", "Pin yếu 1%", "Ảo giác", "Chốt đơn", "Flexing", "Cày view", "Check-in"]
  }
];

const LOCAL_PACKS_KEY = "kitsinhhoat_doantu_local_packs_v1";
const { firestore } = initFirebase();
const fsOk = isFirebaseConfigured() && Boolean(firestore);

const fsStatusPill = document.getElementById("fsStatusPill");
const seedFirestoreBtn = document.getElementById("seedFirestoreBtn");
const packsGrid = document.getElementById("packsGrid");
const selectedCountEl = document.getElementById("selectedCount");

let allPacks = [];
let selectedPackIds = new Set(["builtin_do_an"]);
let editingPackId = null;

// Load packs from Firestore or LocalStorage + Builtin
async function loadPacks() {
  let remotePacks = [];
  if (fsOk) {
    try {
      await ensureAnonAuth();
      const q = firestoreApi.query(firestoreApi.collection(firestore, "word_packs"));
      const snap = await firestoreApi.getDocs(q);
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        if (d && d.name && Array.isArray(d.words)) {
          remotePacks.push({
            id: docSnap.id,
            name: d.name,
            icon: d.icon || "☁️",
            words: d.words,
            source: "firestore"
          });
        }
      });
      fsStatusPill.className = "pill pill-green";
      fsStatusPill.textContent = `☁️ Firestore: ${remotePacks.length} bộ từ`;
      if (remotePacks.length === 0) {
        seedFirestoreBtn.classList.remove("hidden");
      } else {
        seedFirestoreBtn.classList.add("hidden");
      }
    } catch (err) {
      console.warn("Lỗi đọc Firestore:", err);
      fsStatusPill.className = "pill pill-amber";
      fsStatusPill.textContent = "⚠️ Lỗi Firestore (đang dùng bộ mẫu)";
    }
  } else {
    fsStatusPill.className = "pill pill-amber";
    fsStatusPill.textContent = "💾 Chế độ Offline (chưa cấu hình Firestore)";
  }

  let localPacks = [];
  try {
    localPacks = JSON.parse(localStorage.getItem(LOCAL_PACKS_KEY) || "[]").map((p) => ({
      ...p,
      source: "local"
    }));
  } catch (_) {}

  const builtins = BUILTIN_PACKS.map((p) => ({ ...p, source: "builtin" }));
  allPacks = [...remotePacks, ...localPacks, ...builtins];

  // Ensure at least 1 pack selected
  if (![...selectedPackIds].some((id) => allPacks.some((p) => p.id === id)) && allPacks.length) {
    selectedPackIds = new Set([allPacks[0].id]);
  }
  renderPacks();
}

function renderPacks() {
  packsGrid.innerHTML = "";
  selectedCountEl.textContent = selectedPackIds.size;

  allPacks.forEach((pack) => {
    const card = document.createElement("div");
    card.className = "pack-card" + (selectedPackIds.has(pack.id) ? " selected" : "");
    const badge =
      pack.source === "firestore"
        ? `<span class="pill pill-blue">☁️ Firestore</span>`
        : pack.source === "local"
        ? `<span class="pill pill-amber">💾 Máy này</span>`
        : `<span class="pill">📦 Có sẵn</span>`;

    card.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <span style="font-size:1.8rem;">${pack.icon || "🎯"}</span>
        ${badge}
      </div>
      <strong>${escapeHtml(pack.name)}</strong>
      <div class="text-muted" style="font-size:0.85rem;">${pack.words.length} từ khóa</div>
      <div style="display:flex;gap:6px;margin-top:auto;">
        ${
          pack.source !== "builtin"
            ? `<button class="btn btn-sm btn-ghost" data-edit="${pack.id}">✏️ Sửa</button>
               <button class="btn btn-sm btn-ghost" data-del="${pack.id}">🗑️</button>`
            : ""
        }
      </div>
    `;

    card.addEventListener("click", (e) => {
      if (e.target.closest("[data-edit]") || e.target.closest("[data-del]")) return;
      if (selectedPackIds.has(pack.id)) {
        if (selectedPackIds.size > 1) selectedPackIds.delete(pack.id);
      } else {
        selectedPackIds.add(pack.id);
      }
      renderPacks();
    });

    card.querySelector("[data-edit]")?.addEventListener("click", () => openPackModal(pack));
    card.querySelector("[data-del]")?.addEventListener("click", () => deletePack(pack));

    packsGrid.appendChild(card);
  });
}

// Seed built-in packs to Firestore
seedFirestoreBtn.addEventListener("click", async () => {
  if (!fsOk) return;
  seedFirestoreBtn.disabled = true;
  seedFirestoreBtn.textContent = "⏳ Đang đẩy lên Firestore...";
  try {
    for (const p of BUILTIN_PACKS) {
      await firestoreApi.addDoc(firestoreApi.collection(firestore, "word_packs"), {
        name: p.name,
        icon: p.icon,
        words: p.words,
        createdAt: firestoreApi.serverTimestamp()
      });
    }
    await loadPacks();
  } catch (err) {
    alert("Lỗi khi lưu lên Firestore: " + err.message);
  } finally {
    seedFirestoreBtn.disabled = false;
    seedFirestoreBtn.textContent = "☁️ Lưu bộ mẫu lên Firestore";
  }
});

// Modal Create / Edit Pack
const packModal = document.getElementById("packModal");
const packNameInput = document.getElementById("packNameInput");
const packIconInput = document.getElementById("packIconInput");
const packWordsInput = document.getElementById("packWordsInput");
const packModalMsg = document.getElementById("packModalMsg");

function openPackModal(pack = null) {
  editingPackId = pack ? pack.id : null;
  document.getElementById("packModalTitle").textContent = pack ? "✏️ Sửa Bộ Từ Khóa" : "➕ Tạo Bộ Từ Khóa Mới";
  packNameInput.value = pack ? pack.name : "";
  packIconInput.value = pack ? pack.icon || "🎯" : "🎯";
  packWordsInput.value = pack ? pack.words.join("\n") : "";
  packModalMsg.textContent = fsOk
    ? "Bộ từ này sẽ được lưu trực tiếp lên Cloud Firestore để mọi máy đều dùng được."
    : "Chưa cấu hình Firestore — bộ từ sẽ lưu tạm trên trình duyệt này.";
  packModal.classList.add("open");
}

document.getElementById("newPackBtn").addEventListener("click", () => openPackModal(null));
document.getElementById("closePackModalBtn").addEventListener("click", () => packModal.classList.remove("open"));
packModal.addEventListener("click", (e) => {
  if (e.target === packModal) packModal.classList.remove("open");
});

document.getElementById("savePackBtn").addEventListener("click", async () => {
  const name = packNameInput.value.trim();
  const icon = packIconInput.value.trim() || "🎯";
  const words = packWordsInput.value
    .split(/[\n,]+/)
    .map((w) => w.trim())
    .filter(Boolean);

  if (!name || words.length < 3) {
    packModalMsg.style.color = "#fca5a5";
    packModalMsg.textContent = "Cần nhập tên bộ từ và ít nhất 3 từ khóa!";
    return;
  }

  if (fsOk) {
    try {
      if (editingPackId && !editingPackId.startsWith("local_")) {
        await firestoreApi.updateDoc(firestoreApi.doc(firestore, "word_packs", editingPackId), {
          name,
          icon,
          words
        });
      } else {
        await firestoreApi.addDoc(firestoreApi.collection(firestore, "word_packs"), {
          name,
          icon,
          words,
          createdAt: firestoreApi.serverTimestamp()
        });
      }
      packModal.classList.remove("open");
      await loadPacks();
    } catch (err) {
      packModalMsg.style.color = "#fca5a5";
      packModalMsg.textContent = "Lỗi Firestore: " + err.message;
    }
  } else {
    const locals = JSON.parse(localStorage.getItem(LOCAL_PACKS_KEY) || "[]");
    if (editingPackId) {
      const idx = locals.findIndex((p) => p.id === editingPackId);
      if (idx >= 0) locals[idx] = { id: editingPackId, name, icon, words };
    } else {
      locals.push({ id: "local_" + Date.now(), name, icon, words });
    }
    localStorage.setItem(LOCAL_PACKS_KEY, JSON.stringify(locals));
    packModal.classList.remove("open");
    await loadPacks();
  }
});

async function deletePack(pack) {
  if (!confirm(`Xóa bộ từ "${pack.name}"?`)) return;
  if (pack.source === "firestore" && fsOk) {
    await firestoreApi.deleteDoc(firestoreApi.doc(firestore, "word_packs", pack.id));
  } else if (pack.source === "local") {
    const locals = JSON.parse(localStorage.getItem(LOCAL_PACKS_KEY) || "[]").filter((p) => p.id !== pack.id);
    localStorage.setItem(LOCAL_PACKS_KEY, JSON.stringify(locals));
  }
  selectedPackIds.delete(pack.id);
  await loadPacks();
}

// ============================================================
// GAMEPLAY & TILT SENSOR
// ============================================================
let tiltEnabled = false;
let tiltCooldown = false;
const tiltToggleBtn = document.getElementById("tiltToggleBtn");

tiltToggleBtn.addEventListener("click", async () => {
  if (!tiltEnabled) {
    if (typeof DeviceOrientationEvent !== "undefined" && typeof DeviceOrientationEvent.requestPermission === "function") {
      try {
        const res = await DeviceOrientationEvent.requestPermission();
        if (res !== "granted") {
          alert("Cần cấp quyền cảm biến chuyển động để dùng chế độ đặt lên trán.");
          return;
        }
      } catch (e) {
        alert("Không bật được cảm biến: " + e.message);
        return;
      }
    }
    tiltEnabled = true;
    tiltToggleBtn.textContent = "📱 Nghiêng máy: Đang bật";
    tiltToggleBtn.classList.add("btn-success");
  } else {
    tiltEnabled = false;
    tiltToggleBtn.textContent = "📱 Nghiêng máy: Đang tắt";
    tiltToggleBtn.classList.remove("btn-success");
  }
});

window.addEventListener("deviceorientation", (e) => {
  if (!tiltEnabled || !isPlaying || tiltCooldown) return;
  const beta = e.beta; // front-back tilt
  if (beta === null) return;
  // When held on forehead vertically (~90deg): tilt forward (>125) = Correct, tilt backward (<55) = Pass
  if (beta > 128) {
    triggerTilt("correct");
  } else if (beta < 52) {
    triggerTilt("pass");
  }
});

function triggerTilt(action) {
  tiltCooldown = true;
  if (action === "correct") handleAnswer(true);
  else handleAnswer(false);
  setTimeout(() => {
    tiltCooldown = false;
  }, 1100);
}

// Game State
const setupView = document.getElementById("setupView");
const gameView = document.getElementById("gameView");
const summaryView = document.getElementById("summaryView");
const gameStage = document.getElementById("gameStage");
const wordDisplay = document.getElementById("wordDisplay");
const timerText = document.getElementById("timerText");
const scoreBadge = document.getElementById("scoreBadge");

let wordPool = [];
let wordIdx = 0;
let score = 0;
let history = [];
let timeLeft = 60;
let timerInterval = null;
let isPlaying = false;

function startRound() {
  const chosenPacks = allPacks.filter((p) => selectedPackIds.has(p.id));
  const combined = chosenPacks.flatMap((p) => p.words);
  if (!combined.length) {
    alert("Hãy chọn ít nhất 1 bộ từ!");
    return;
  }

  wordPool = shuffle([...new Set(combined)]);
  wordIdx = 0;
  score = 0;
  history = [];
  timeLeft = Number(document.getElementById("durationSelect").value) || 60;
  isPlaying = true;

  document.getElementById("gamePackBadge").textContent =
    chosenPacks.length === 1 ? `${chosenPacks[0].icon} ${chosenPacks[0].name}` : `${chosenPacks.length} bộ từ`;
  scoreBadge.textContent = "Điểm: 0";
  timerText.textContent = `${timeLeft}s`;

  setupView.classList.add("hidden");
  summaryView.classList.add("hidden");
  gameView.classList.remove("hidden");

  showNextWord();

  clearInterval(timerInterval);
  timerInterval = setInterval(() => {
    timeLeft--;
    timerText.textContent = `${timeLeft}s`;
    if (timeLeft <= 5 && timeLeft > 0) {
      audioFX.playTick(true);
    }
    if (timeLeft <= 0) {
      endRound();
    }
  }, 1000);
}

function showNextWord() {
  if (wordIdx >= wordPool.length) {
    wordPool = shuffle(wordPool);
    wordIdx = 0;
  }
  wordDisplay.textContent = wordPool[wordIdx];
}

function handleAnswer(isCorrect) {
  if (!isPlaying) return;
  const word = wordPool[wordIdx];
  history.push({ word, isCorrect });
  wordIdx++;

  if (isCorrect) {
    score++;
    scoreBadge.textContent = `Điểm: ${score}`;
    audioFX.playCorrect();
    flashStage("flash-correct");
  } else {
    audioFX.playPass();
    flashStage("flash-pass");
  }
  showNextWord();
}

function flashStage(cls) {
  gameStage.classList.remove("flash-correct", "flash-pass");
  void gameStage.offsetWidth;
  gameStage.classList.add(cls);
  setTimeout(() => gameStage.classList.remove(cls), 220);
}

function endRound() {
  isPlaying = false;
  clearInterval(timerInterval);
  audioFX.playFanfare();

  gameView.classList.add("hidden");
  summaryView.classList.remove("hidden");

  document.getElementById("finalScore").textContent = score;
  const passed = history.filter((h) => !h.isCorrect).length;
  document.getElementById("finalStats").textContent = `Đoán đúng ${score} từ • Bỏ qua ${passed} từ`;

  const list = document.getElementById("summaryList");
  list.innerHTML = "";
  history.forEach((h) => {
    const row = document.createElement("div");
    row.className = "summary-item";
    row.innerHTML = `
      <strong>${escapeHtml(h.word)}</strong>
      <span class="pill ${h.isCorrect ? "pill-green" : "pill-red"}">${h.isCorrect ? "✅ Đúng" : "⏭️ Bỏ qua"}</span>
    `;
    list.appendChild(row);
  });
}

document.getElementById("startGameBtn").addEventListener("click", startRound);
document.getElementById("correctBtn").addEventListener("click", () => handleAnswer(true));
document.getElementById("passBtn").addEventListener("click", () => handleAnswer(false));
document.getElementById("stopEarlyBtn").addEventListener("click", endRound);
document.getElementById("playAgainBtn").addEventListener("click", startRound);
document.getElementById("backToPacksBtn").addEventListener("click", () => {
  summaryView.classList.add("hidden");
  setupView.classList.remove("hidden");
});

document.addEventListener("keydown", (e) => {
  if (!isPlaying) return;
  if (e.code === "Space" || e.code === "ArrowRight") {
    e.preventDefault();
    handleAnswer(true);
  } else if (e.code === "ArrowLeft" || e.key.toLowerCase() === "p") {
    e.preventDefault();
    handleAnswer(false);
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

loadPacks();
