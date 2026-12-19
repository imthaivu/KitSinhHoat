const DEFAULT_TRUTHS = [
  "Nếu chỉ được nghe 3 bài hát suốt đời, bạn chọn những bài nào?",
  "Món đồ đắt nhất bạn từng lỡ tay làm hỏng là gì?",
  "Biệt danh hồi nhỏ hoặc ở nhà của bạn là gì?",
  "Nếu được biến thành một con vật trong 1 ngày, bạn chọn con gì?",
  "Kỷ niệm quê độ nhất mà bạn nhớ mãi tới giờ?",
  "Thói quen kỳ lạ nhất của bạn khi ở một mình là gì?",
  "Bạn từng nhắn nhầm tin nhắn cho ai đó bao giờ chưa?",
  "Món ăn nào ai cũng thích nhưng bạn lại không ăn được?",
  "Nếu trúng 10 tỷ ngay hôm nay, việc đầu tiên bạn làm là gì?",
  "Lần gần nhất bạn khóc vì một bộ phim hoặc bài hát là khi nào?",
  "Ai trong vòng tròn này có khả năng sống sót lâu nhất nếu lạc trên hoang đảo?",
  "Bạn sợ con vật hoặc điều gì nhất?",
  "Ứng dụng bạn tốn nhiều thời gian nhất trên điện thoại là gì?",
  "Nếu được quay lại quá khứ 5 năm trước, bạn sẽ nhắn gì cho bản thân?",
  "Điều gì ở người đối diện khiến bạn ấn tượng nhất?",
  "Bạn từng trốn học hoặc ngủ gật trong giờ bao giờ chưa?",
  "Tài lẻ ít người biết của bạn là gì?",
  "Món quà sinh nhật bạn nhớ nhất từ trước tới nay là gì?",
  "Nếu phải đổi tên của mình, bạn sẽ chọn tên gì?",
  "Điều bạn tự hào nhất về bản thân trong năm nay là gì?"
];

const DEFAULT_DARES = [
  "Đứng dậy nhảy một điệu bất kỳ trong 15 giây không nhạc.",
  "Hát điệp khúc một bài hát thiếu nhi với giọng opera.",
  "Gọi tên 5 loại trái cây trong 5 giây mà không được vấp.",
  "Kể một câu chuyện cười, nếu không ai cười phải làm 5 cái squat.",
  "Giữ thăng bằng bằng 1 chân và vỗ tay 10 cái.",
  "Nói một câu khen thật lòng cho 2 người ngồi cạnh bạn.",
  "Đọc ngược tên đầy đủ của chính bạn trong 10 giây.",
  "Bắt chước tiếng kêu của 3 loài động vật liên tiếp.",
  "Nhắn tin 'Hôm nay trời đẹp quá' cho người bạn thân nhất.",
  "Chụp một tấm ảnh selfie mặt xấu nhất cùng người bên phải.",
  "Nói chuyện bằng giọng địa phương khác trong hết 1 vòng tiếp theo.",
  "Làm 10 cái chống đẩy (hoặc đứng lên ngồi xuống 10 lần).",
  "Nhìn thẳng vào mắt người đối diện 15 giây không được cười.",
  "Vẽ một bức chân dung người bên trái lên giấy (hoặc không khí) trong 10 giây.",
  "Kể tên 5 tỉnh thành Việt Nam bắt đầu bằng chữ H hoặc B.",
  "Đứng tạo dáng siêu anh hùng trong 20 giây.",
  "Hát nối 1 câu có chữ 'yêu' hoặc 'mưa' ngay lập tức.",
  "Bịt mắt và đoán tên 1 người trong nhóm qua giọng nói.",
  "Đi catwalk một vòng quanh nhóm như người mẫu.",
  "Dùng khuỷu tay viết tên mình lên không trung."
];

const CUSTOM_KEY = "kitsinhhoat_tod_custom_v1";
let custom = { truths: [], dares: [] };
try {
  custom = JSON.parse(localStorage.getItem(CUSTOM_KEY)) || { truths: [], dares: [] };
} catch (_) {}

let truthPool = [];
let darePool = [];
let playedCount = 0;

function refillTruths() {
  truthPool = shuffle([...DEFAULT_TRUTHS, ...(custom.truths || [])]);
}
function refillDares() {
  darePool = shuffle([...DEFAULT_DARES, ...(custom.dares || [])]);
}

refillTruths();
refillDares();

const todCard = document.getElementById("todCard");
const truthEl = document.getElementById("truthText");
const dareEl = document.getElementById("dareText");
const deckCount = document.getElementById("deckCount");

function updateCounter() {
  deckCount.textContent = `${truthPool.length + darePool.length} thẻ`;
}
updateCounter();

function animateCard() {
  todCard.style.animation = "none";
  void todCard.offsetWidth;
  todCard.style.animation = "";
}

function nextTruth() {
  if (!truthPool.length) refillTruths();
  return truthPool.pop();
}

function nextDare() {
  if (!darePool.length) refillDares();
  return darePool.pop();
}

function showMode(mode) {
  playedCount++;
  const truthHalf = document.querySelector(".tod-half.truth");
  const dareHalf = document.querySelector(".tod-half.dare");

  if (mode === "truth") {
    truthHalf.classList.remove("hidden");
    dareHalf.classList.add("hidden");
    truthEl.textContent = nextTruth();
  } else if (mode === "dare") {
    truthHalf.classList.add("hidden");
    dareHalf.classList.remove("hidden");
    dareEl.textContent = nextDare();
  } else {
    truthHalf.classList.remove("hidden");
    dareHalf.classList.remove("hidden");
    truthEl.textContent = nextTruth();
    dareEl.textContent = nextDare();
  }
  animateCard();
  updateCounter();
  const idxEl = document.getElementById("cardIndex");
  if (idxEl) idxEl.textContent = "#" + String(playedCount).padStart(2, "0");
}

document.getElementById("drawTruthBtn").addEventListener("click", () => showMode("truth"));
document.getElementById("drawDareBtn").addEventListener("click", () => showMode("dare"));
document.getElementById("drawBothBtn").addEventListener("click", () => showMode("both"));

// Modal add custom card
const addModal = document.getElementById("addModal");
document.getElementById("addCardBtn").addEventListener("click", () => addModal.classList.add("open"));
document.getElementById("closeAddBtn").addEventListener("click", () => addModal.classList.remove("open"));
addModal.addEventListener("click", (e) => {
  if (e.target === addModal) addModal.classList.remove("open");
});

document.getElementById("saveCardBtn").addEventListener("click", () => {
  const type = document.getElementById("newType").value;
  const text = document.getElementById("newContent").value.trim();
  if (!text) return;

  if (type === "truth") {
    custom.truths.push(text);
    truthPool.push(text);
  } else {
    custom.dares.push(text);
    darePool.push(text);
  }
  localStorage.setItem(CUSTOM_KEY, JSON.stringify(custom));
  document.getElementById("newContent").value = "";
  addModal.classList.remove("open");
  updateCounter();
});

// Exit confirmation
document.getElementById("backBtn").addEventListener("click", (e) => {
  if (playedCount > 0 && !confirm("Đang chơi Thật Hay Thách. Bạn có chắc muốn thoát?")) {
    e.preventDefault();
  }
});

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
