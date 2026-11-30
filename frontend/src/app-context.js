import { createContext, useContext } from "react";
import { fromUtc } from "./api.js";

// What every caregiver page needs: `call` (api with the login token), the elders and the
// selected elder.
export const AppContext = createContext(null);
export const useApp = () => useContext(AppContext);

export const LOCALES = { en: "en-IN", hi: "hi-IN", kn: "kn-IN" };

// "YYYY-MM-DD" for a moment, in a timezone.
export const dayIn = (date, timeZone) => date.toLocaleDateString("en-CA", { timeZone });

export const doseTime = (dose, timeZone, lang) =>
  fromUtc(dose.scheduled_at).toLocaleTimeString(LOCALES[lang], {
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  });

// Appointments are stored in the elder's local time, without a timezone.
export const localDate = (text) => new Date(text);

export const readAsDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });

// Shrink a photo to at most `size` px so it can be stored with the medicine.
export async function smallPhoto(file, size = 480) {
  const image = new Image();
  image.src = await readAsDataUrl(file);
  await image.decode();
  const scale = Math.min(1, size / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.8);
}
