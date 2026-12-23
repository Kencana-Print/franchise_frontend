import { watch, type Ref } from "vue";

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Tanggal "yyyy-MM-dd" yang lengkap & masuk akal (tahun 2000–2100). */
export const isValidIsoDate = (v: string | null | undefined): boolean => {
  if (!v) return false;
  const m = ISO.exec(v);
  if (!m) return false;
  const y = Number(m[1]);
  const d = new Date(`${v}T00:00:00`);
  return y >= 2000 && y <= 2100 && !Number.isNaN(d.getTime());
};

/**
 * Memuat ulang data saat rentang tanggal berubah. Kolom <input type="date"> memicu perubahan
 * di setiap ketikan (tahun "0002", "0020", … ), jadi: tunggu input berhenti (debounce) dan
 * hanya muat bila kedua tanggal lengkap, valid, dan awal <= akhir.
 */
export function watchDateRange(
  start: Ref<string>,
  end: Ref<string>,
  onChange: () => void,
  delay = 450,
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  watch([start, end], () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      if (
        isValidIsoDate(start.value) &&
        isValidIsoDate(end.value) &&
        start.value <= end.value
      ) {
        onChange();
      }
    }, delay);
  });
}
