import { audioFX } from "../../js/audio-fx.js";

const PROMPTS = [
  "Kể tên 1 loại trái cây",
  "Kể tên 1 tỉnh / thành phố ở Việt Nam",
  "Kể tên 1 món ăn sáng",
  "Kể tên 1 loài động vật có 4 chân",
  "Kể tên 1 bài hát V-Pop",
  "Kể tên 1 đồ vật trong lớp học",
  "Kể tên 1 môn thể thao",
  "Kể tên 1 quốc gia trên thế giới",
  "Kể tên 1 nhân vật hoạt hình / anime",
  "Kể tên 1 ứng dụng trên điện thoại",
  "Kể tên 1 màu sắc bằng tiếng Anh",
  "Kể tên 1 nghề nghiệp"
];

let promptIdx = 0;
let running = false;
let endTime = 0;
let totalDurationMs = 0;
let rafId = null;
let lastTickAt = 0;

const promptText = document.getElementById("promptText");
const bombStage = document.getElementById("bombStage");
const bombEmoji = document.getElementById("bombEmoji");
const fuseTimer = document.getElementById("fuseTimer");
const bombSub = document.getElementById("bombSub");
const startBtn = document.getElementById("startBombBtn");
const stopBtn = document.getElementById("stopBombBtn");
const muteBtn = document.getElementById("muteBtn");

muteBtn.addEventListener("click", () => {
  audioFX.muted = !audioFX.muted;
  muteBtn.textContent = audioFX.muted ? "🔇" : "🔊";
});

document.getElementById("nextPromptBtn").addEventListener("click", () => {
  promptIdx = (promptIdx + 1) % PROMPTS.length;
  promptText.textContent = PROMPTS[promptIdx];
});

function startBomb() {
  let minS = Math.max(3, Number(document.getElementById("minSec").value) || 15);
  let maxS = Math.max(minS, Number(document.getElementById("maxSec").value) || 40);
  const randomSec = minS + Math.random() * (maxS - minS);

  totalDurationMs = randomSec * 1000;
  endTime = performance.now() + totalDurationMs;
  lastTickAt = 0;
  running = true;

  bombStage.classList.remove("exploded");
  bombEmoji.textContent = "💣";
  bombSub.textContent = "Nhanh lên! Chuyền bom đi!";
  startBtn.classList.add("hidden");
  stopBtn.classList.remove("hidden");

  audioFX.playTick(false);
  rafId = requestAnimationFrame(tickLoop);
}

function tickLoop(now) {
  if (!running) return;
  const remainMs = endTime - now;

  if (remainMs <= 0) {
    explodeBomb();
    return;
  }

  fuseTimer.textContent = "⏳ ???";

  // Progress 0 -> 1: speed up ticking from 900ms down to 160ms
  const progress = 1 - remainMs / totalDurationMs;
  const intervalMs = Math.max(160, 900 - progress * 740);

  if (now - lastTickAt >= intervalMs) {
    lastTickAt = now;
    const urgent = progress > 0.72;
    audioFX.playTick(urgent);
    bombEmoji.classList.add("pulse");
    setTimeout(() => bombEmoji.classList.remove("pulse"), 90);
  }

  rafId = requestAnimationFrame(tickLoop);
}

function explodeBomb() {
  running = false;
  cancelAnimationFrame(rafId);
  audioFX.playBoom();
  navigator.vibrate?.([300, 100, 400]);

  bombStage.classList.add("exploded");
  bombEmoji.textContent = "💥";
  fuseTimer.textContent = "BÙM!!!";
  bombSub.textContent = "Hết giờ! Ai đang giữ bom thì chịu phạt nhé!";
  startBtn.textContent = "🔥 Chơi Lại Ván Mới";
  startBtn.classList.remove("hidden");
  stopBtn.classList.add("hidden");
}

function stopBomb() {
  running = false;
  cancelAnimationFrame(rafId);
  bombStage.classList.remove("exploded");
  bombEmoji.textContent = "💣";
  fuseTimer.textContent = "Đã gỡ bom";
  bombSub.textContent = "Bom đã được vô hiệu hóa.";
  startBtn.textContent = "🔥 Kích Hoạt Bom";
  startBtn.classList.remove("hidden");
  stopBtn.classList.add("hidden");
}

startBtn.addEventListener("click", startBomb);
stopBtn.addEventListener("click", stopBomb);

document.querySelector('a[href="../../index.html"]')?.addEventListener("click", (e) => {
  if (running && !confirm("Bom đang chạy! Bạn có chắc muốn thoát?")) {
    e.preventDefault();
  }
});

window.addEventListener("beforeunload", (e) => {
  if (running) {
    e.preventDefault();
    e.returnValue = "";
  }
});
