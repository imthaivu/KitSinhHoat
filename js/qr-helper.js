// Helper tạo mã QR nhanh bằng QRCode.js (CDN)
let _qrLoadPromise = null;

function ensureQrLib() {
  if (window.QRCode) return Promise.resolve(window.QRCode);
  if (_qrLoadPromise) return _qrLoadPromise;

  _qrLoadPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js";
    script.onload = () => resolve(window.QRCode);
    script.onerror = () => reject(new Error("Không tải được thư viện QR Code"));
    document.head.appendChild(script);
  });
  return _qrLoadPromise;
}

export async function renderQRCode(containerEl, url, size = 190) {
  if (!containerEl) return;
  containerEl.innerHTML = "";
  try {
    const QRCode = await ensureQrLib();
    new QRCode(containerEl, {
      text: url,
      width: size,
      height: size,
      colorDark: "#0b1020",
      colorLight: "#ffffff",
      correctLevel: QRCode.CorrectLevel.M
    });
  } catch (err) {
    containerEl.innerHTML = `<div style="padding:12px;color:#fca5a5;font-size:0.85rem;">Không tạo được QR offline. Dùng link bên dưới!</div>`;
  }
}
