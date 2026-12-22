import { defineStore } from "pinia";
import { ref, computed, watch } from "vue";

export interface OpenTab {
  key: string;
  title: string;
  fullPath: string;
  icon?: string | undefined; // nama ikon mdi
  closable: boolean;
}

const DASHBOARD_TAB: OpenTab = {
  key: "dashboard",
  title: "Dashboard",
  fullPath: "/",
  icon: "mdi-view-dashboard-outline",
  closable: false,
};

const STORAGE_PREFIX = "franchise_tabs:";

// Kode user yang sedang login (dibaca langsung dari localStorage agar store ini tidak
// bergantung pada authStore). Tab disimpan per user supaya tidak bocor antar user.
const currentUserKode = (): string => {
  try {
    return JSON.parse(localStorage.getItem("userData") || "null")?.kode || "";
  } catch {
    return "";
  }
};

const loadSaved = (): { tabs: OpenTab[]; activeKey: string } | null => {
  const kode = currentUserKode();
  if (!kode) return null;
  try {
    const raw = JSON.parse(sessionStorage.getItem(STORAGE_PREFIX + kode) || "null");
    if (!raw || !Array.isArray(raw.tabs)) return null;
    const tabs: OpenTab[] = raw.tabs.filter(
      (t: any) =>
        t && typeof t.key === "string" && typeof t.fullPath === "string" && typeof t.title === "string",
    );
    // Dashboard wajib ada di posisi pertama dan tidak bisa ditutup
    const rest = tabs.filter((t) => t.key !== "dashboard");
    return { tabs: [{ ...DASHBOARD_TAB }, ...rest], activeKey: String(raw.activeKey || "dashboard") };
  } catch {
    return null;
  }
};

/**
 * Tab navigasi ala browser (Dashboard | Kasir | Pembelian | ...).
 * - 1 tab = 1 menu (key `menu:<menuId>`); Dashboard selalu pin di depan.
 * - Pindah halaman dalam menu yang sama (browse -> form) menggantikan isi tab itu.
 * - Klik tab = kembali ke halaman terakhir di menu itu, dengan isian yang dipertahankan.
 * - Daftar tab disimpan di sessionStorage (pulih saat browser di-refresh).
 */
export const useTabsStore = defineStore("tabs", () => {
  const saved = loadSaved();
  const tabs = ref<OpenTab[]>(saved?.tabs ?? [{ ...DASHBOARD_TAB }]);
  const activeKey = ref<string>(saved?.activeKey ?? DASHBOARD_TAB.key);

  // Generasi cache per alamat halaman (bagian dari kunci <keep-alive>). Dinaikkan setiap
  // navigasi biasa, sehingga halaman (mis. form "Baru") selalu dibuat segar; tidak dinaikkan
  // saat pindah lewat klik tab, sehingga isian halaman itu tetap dipertahankan.
  const pathGen = ref<Record<string, number>>({});
  let reuseNext: string | null = null;

  const genOf = (fullPath: string) => pathGen.value[fullPath] ?? 0;

  /** Dipanggil pada setiap perpindahan rute. true bila halaman boleh memakai cache lamanya. */
  const onRouteEntered = (fullPath: string): boolean => {
    if (reuseNext === fullPath) {
      reuseNext = null;
      return true;
    }
    reuseNext = null;
    pathGen.value = { ...pathGen.value, [fullPath]: genOf(fullPath) + 1 };
    return false;
  };

  /** Tandai perpindahan berikutnya sebagai klik tab (pakai cache). */
  const markReuse = (fullPath: string) => {
    reuseNext = fullPath;
  };

  const activeTab = computed(() => tabs.value.find((t) => t.key === activeKey.value) ?? null);

  const ensureTab = (key: string, title: string, fullPath: string, icon?: string, closable = true) => {
    const existing = tabs.value.find((t) => t.key === key);
    if (existing) {
      existing.title = title;
      existing.fullPath = fullPath;
      if (icon) existing.icon = icon;
    } else {
      tabs.value.push({ key, title, fullPath, icon, closable });
    }
    activeKey.value = key;
  };

  /** Tutup tab. Mengembalikan tab yang harus dibuka berikutnya bila yang ditutup sedang aktif. */
  const close = (key: string): OpenTab | null => {
    const idx = tabs.value.findIndex((t) => t.key === key);
    const target = tabs.value[idx];
    if (!target || !target.closable) return null;
    const wasActive = activeKey.value === key;
    tabs.value.splice(idx, 1);
    if (wasActive) {
      const next = tabs.value[Math.min(idx, tabs.value.length - 1)];
      if (!next) return null;
      activeKey.value = next.key;
      markReuse(next.fullPath); // kembali ke tab tetangga = pakai cache-nya
      return next;
    }
    return null;
  };

  /** Hapus semua tab (logout) termasuk salinan tersimpan. */
  const reset = () => {
    const kode = currentUserKode();
    if (kode) sessionStorage.removeItem(STORAGE_PREFIX + kode);
    tabs.value = [{ ...DASHBOARD_TAB }];
    activeKey.value = DASHBOARD_TAB.key;
    pathGen.value = {};
  };

  // Simpan otomatis setiap ada perubahan
  watch(
    [tabs, activeKey],
    () => {
      const kode = currentUserKode();
      if (!kode) return;
      try {
        sessionStorage.setItem(
          STORAGE_PREFIX + kode,
          JSON.stringify({ tabs: tabs.value, activeKey: activeKey.value }),
        );
      } catch {
        /* storage penuh/tidak tersedia: abaikan */
      }
    },
    { deep: true },
  );

  return { tabs, activeKey, activeTab, genOf, onRouteEntered, markReuse, ensureTab, close, reset };
});
