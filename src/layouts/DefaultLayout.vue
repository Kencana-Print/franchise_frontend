<script setup lang="ts">
import { computed, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useAuthStore } from "@/stores/authStore";
import { useTabsStore } from "@/stores/tabsStore";
import { MENU_TABS } from "@/config/menuTabs";
import { useToast } from "vue-toastification";
import api from "@/services/api";

import Navbar from "@/components/Navbar.vue";
import ChangePasswordDialog from "@/components/ChangePasswordDialog.vue";
import MandatoryAgreement from "@/components/dialogs/MandatoryAgreement.vue"; // <-- Import Komponen

const authStore = useAuthStore();
const toast = useToast();
const route = useRoute();
const router = useRouter();
const tabsStore = useTabsStore();

// ── Tab navigasi ala browser ───────────────────────────────────────────
// 1 tab = 1 menu (key `menu:<menuId>`; Dashboard pin). Membuka menu otomatis menambah tab;
// klik tab = kembali ke halaman terakhir menu itu; isi halaman dipertahankan via <keep-alive>.
const TAB_STRIP_HEIGHT = 34; // px, dipakai PageLayout untuk menghitung tinggi halaman

const tabKeyOf = (r: typeof route): string | null => {
  const menuId = r.meta?.menuId as string | undefined;
  if (menuId) return `menu:${menuId}`;
  if (r.path === "/") return "dashboard";
  return null; // halaman tanpa menu (unauthorized, 404, login) tidak dibuatkan tab
};

const syncTab = () => {
  if (!authStore.isAuthenticated) return;
  // Rute belum selesai diproses (saat aplikasi baru dimuat): tunggu, jangan buat tab dari data kosong
  if (route.matched.length === 0) return;
  // Setiap navigasi biasa membuat halaman baru; klik tab memakai cache (lihat tabsStore)
  tabsStore.onRouteEntered(route.fullPath);
  const key = tabKeyOf(route);
  if (!key) return;
  const menuId = route.meta?.menuId as string | undefined;
  const info = menuId ? MENU_TABS[menuId] : undefined;
  tabsStore.ensureTab(
    key,
    key === "dashboard"
      ? "Dashboard"
      : (info?.title ?? String(route.meta?.title ?? route.name ?? key)),
    route.fullPath,
    info?.icon ?? (key === "dashboard" ? "mdi-view-dashboard-outline" : undefined),
    key !== "dashboard",
  );
};
watch(() => route.fullPath, syncTab, { immediate: true });

const onTabClick = (key: string) => {
  const t = tabsStore.tabs.find((x) => x.key === key);
  if (!t || key === tabsStore.activeKey) return;
  tabsStore.markReuse(t.fullPath);
  router.push(t.fullPath);
};

const onTabClose = (e: Event, key: string) => {
  e.stopPropagation();
  const next = tabsStore.close(key);
  if (next) router.push(next.fullPath);
};

// Kunci cache <keep-alive>: alamat halaman + generasinya
const cacheKey = (r: typeof route) => `${r.fullPath}#${tabsStore.genOf(r.fullPath)}`;

// Computed property untuk memunculkan dialog persetujuan
const showMandatoryAgreement = computed(() => {
  // Tampil HANYA jika user sudah login TAPI belum menyetujui terms
  return authStore.isAuthenticated && !authStore.termsAccepted;
});

// Fungsi saat user klik "Saya Setuju & Mengerti" di dialog
const handleAgreement = async () => {
  try {
    // 1. Tembak API untuk update status di database
    await api.post("/users/accept-terms");

    // 2. Update state di Pinia agar kotak otomatis hilang
    authStore.setTermsAccepted();
    toast.success("Terima kasih telah menyetujui Ketentuan Layanan kami.");
  } catch (error) {
    toast.error("Gagal menyimpan persetujuan. Silakan coba lagi.");
  }
};
</script>

<template>
  <div>
    <Navbar v-if="authStore.isAuthenticated" />

    <v-main
      style="background-color: #f8f9fa"
      :style="{ '--tab-strip-h': authStore.isAuthenticated ? TAB_STRIP_HEIGHT + 'px' : '0px' }"
    >
      <!-- Tab strip: tiap menu yang dibuka jadi satu tab -->
      <div v-if="authStore.isAuthenticated" class="tab-strip" :style="{ height: TAB_STRIP_HEIGHT + 'px' }">
        <div
          v-for="tab in tabsStore.tabs"
          :key="tab.key"
          class="tab-btn"
          :class="{ active: tab.key === tabsStore.activeKey }"
          :title="tab.title"
          role="tab"
          @click="onTabClick(tab.key)"
        >
          <v-icon v-if="tab.icon" size="14" class="tab-icon">{{ tab.icon }}</v-icon>
          <span class="tab-label">{{ tab.title }}</span>
          <button
            v-if="tab.closable"
            type="button"
            class="tab-close"
            title="Tutup tab"
            @click="onTabClose($event, tab.key)"
          >
            <v-icon size="12">mdi-close</v-icon>
          </button>
        </div>
      </div>

      <router-view v-slot="{ Component, route: r }">
        <keep-alive :max="15">
          <component :is="Component" v-if="Component" :key="cacheKey(r)" />
        </keep-alive>
      </router-view>
    </v-main>

    <!-- Footer dari kode lamamu -->
    <v-footer
      v-if="authStore.isAuthenticated"
      app
      class="pa-2"
      style="font-size: 12px; border-top: 1px solid #e0e0e0"
    >
      <div class="d-flex align-center">
        <v-icon size="small" class="mr-2">mdi-account-circle-outline</v-icon>
        <strong>{{ authStore.userName }}</strong>
        <span class="mx-2 text-disabled">|</span>
        <span>{{ authStore.userCabangNama }}</span>
      </div>

      <v-spacer></v-spacer>

      <div class="d-flex align-center">
        <div v-if="authStore.isOnline" class="d-flex align-center">
          <v-icon color="success" size="small" class="mr-1">mdi-circle</v-icon>
          <span class="mr-4">Online</span>
        </div>
        <div v-else class="d-flex align-center">
          <v-icon color="error" size="small" class="mr-1"
            >mdi-circle-off-outline</v-icon
          >
          <span class="mr-4 font-weight-bold text-error">Offline</span>
        </div>
        <span class="text-medium-emphasis">© 2026 IT Kencana</span>
      </div>
    </v-footer>

    <ChangePasswordDialog v-if="authStore.isAuthenticated" />

    <!-- Dialog Persetujuan Wajib -->
    <MandatoryAgreement
      :model-value="showMandatoryAgreement"
      @agreed="handleAgreement"
    />
  </div>
</template>

<style scoped>
.tab-strip {
  position: sticky;
  top: var(--v-layout-top, 64px);
  z-index: 5;
  display: flex;
  align-items: flex-end;
  gap: 2px;
  padding: 0 8px;
  overflow-x: auto;
  background: #e3e8ee;
  border-bottom: 1px solid #cfd6de;
  box-sizing: border-box;
}
.tab-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 8px 0 10px;
  max-width: 200px;
  flex-shrink: 0;
  font-size: 12px;
  color: #455a64;
  background: #cfd8e1;
  border: 1px solid #c3ccd6;
  border-bottom: none;
  border-radius: 6px 6px 0 0;
  cursor: pointer;
  user-select: none;
}
.tab-btn:hover {
  background: #dbe2ea;
}
.tab-btn.active {
  height: 30px;
  background: #f8f9fa;
  color: #1976d2;
  font-weight: 600;
  border-color: #cfd6de;
  border-top: 2px solid #1976d2;
}
.tab-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tab-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: inherit;
  cursor: pointer;
  opacity: 0.7;
}
.tab-close:hover {
  background: rgba(0, 0, 0, 0.12);
  opacity: 1;
}
</style>
