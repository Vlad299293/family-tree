import { mockApi } from "./mock.js";

// В Electron preload кладёт treeApi в window; в обычном браузере — localStorage.
export const api = window.treeApi || mockApi;
export const isDesktop = !!window.treeApi;

// Уменьшаем большие фото перед сохранением: быстрее база и интерфейс, меньше места на диске.
export function fileToDataUrl(file, max = 900) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Не удалось прочитать файл"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Это не изображение"));
      img.onload = () => {
        const side = Math.min(img.width, img.height);
        const out = Math.min(max, side);
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = out; // фото квадратное: берём центральный квадрат
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, out, out);
        resolve(canvas.toDataURL("image/jpeg", 0.88));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}
