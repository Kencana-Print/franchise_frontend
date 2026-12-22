<script setup lang="ts">
import { ref, computed } from "vue";
import { useRouter } from "vue-router";
import PageLayout from "@/components/PageLayout.vue";
import IdentitasPerusahaanDialog from "@/components/dialogs/IdentitasPerusahaanDialog.vue";
import { useAuthStore } from "@/stores/authStore";

// Tools > Perusahaan (menu_id 3): dialog langsung terbuka saat menu dipilih.
const MENU_ID = "3";
const router = useRouter();
const authStore = useAuthStore();

const showDialog = ref(true);
const canEdit = computed(() => authStore.can(MENU_ID, "edit"));

// Dialog ditutup (Simpan/Batal) -> kembali ke halaman utama, seperti form Delphi yang di-release.
const handleClosed = () => router.push("/");
</script>

<template>
  <PageLayout title="Perusahaan" icon="mdi-domain">
    <div class="d-flex flex-column align-center justify-center pa-10 text-grey">
      <v-btn
        v-if="!showDialog"
        color="primary"
        variant="tonal"
        prepend-icon="mdi-domain"
        @click="showDialog = true"
        >Buka Identitas Perusahaan</v-btn
      >
    </div>
  </PageLayout>

  <IdentitasPerusahaanDialog
    v-model="showDialog"
    :can-edit="canEdit"
    @closed="handleClosed"
  />
</template>
