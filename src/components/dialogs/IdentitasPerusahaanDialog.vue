<script setup lang="ts">
import { ref, watch, computed } from "vue";
import type { VForm } from "vuetify/components";
import api from "@/services/api";
import ThousandField from "@/components/ThousandField.vue";
import { useToast } from "vue-toastification";

// Padanan form Delphi "Identitas Perusahaan" (ufrmPerusahaan).
const props = defineProps<{ modelValue: boolean; canEdit?: boolean }>();
const emit = defineEmits(["update:modelValue", "saved", "closed"]);

const toast = useToast();
const dialogVisible = computed({
  get: () => props.modelValue,
  set: (val) => emit("update:modelValue", val),
});

const formRef = ref<VForm | null>(null);
const isLoading = ref(false);
const isSaving = ref(false);
const confirmSaveVisible = ref(false);
const confirmCancelVisible = ref(false);

const emptyForm = () => ({
  kode: "",
  kodeKpr: "",
  nama: "",
  alamat: "",
  kota: "",
  telp: "",
  ig: "",
  fb: "",
  target: 0,
  footer1: "",
  footer2: "",
});
const formData = ref(emptyForm());
const original = ref("");
const isDirty = computed(() => JSON.stringify(formData.value) !== original.value);

const loadData = async () => {
  isLoading.value = true;
  try {
    const res = await api.get("/perusahaan/identitas");
    formData.value = { ...emptyForm(), ...res.data };
    original.value = JSON.stringify(formData.value);
    formRef.value?.resetValidation();
  } catch (e: any) {
    toast.error(e.response?.data?.message || "Gagal memuat identitas perusahaan.");
    close();
  } finally {
    isLoading.value = false;
  }
};

watch(
  () => props.modelValue,
  (open) => {
    if (open) loadData();
  },
  { immediate: true },
);

const requiredRule = (v: string) => !!String(v ?? "").trim() || "Field ini wajib diisi";
const numericRule = (v: string) => /^[0-9]+$/.test(v) || "Hanya boleh berisi angka";

const close = () => {
  confirmCancelVisible.value = false;
  dialogVisible.value = false;
  emit("closed");
};
const handleClose = () => {
  if (isSaving.value) return;
  if (isDirty.value) confirmCancelVisible.value = true;
  else close();
};

const handleSave = async () => {
  const { valid } = await formRef.value!.validate();
  if (!valid) {
    toast.warning("Mohon lengkapi semua field wajib.");
    return;
  }
  confirmSaveVisible.value = true;
};

const executeSave = async () => {
  isSaving.value = true;
  try {
    const f = formData.value;
    await api.put("/perusahaan/identitas", {
      alamat: f.alamat,
      kota: f.kota,
      telp: f.telp,
      ig: f.ig,
      fb: f.fb,
      target: f.target || 0,
      footer1: f.footer1,
      footer2: f.footer2,
    });
    toast.success("Identitas perusahaan berhasil disimpan.");
    confirmSaveVisible.value = false;
    original.value = JSON.stringify(formData.value);
    emit("saved");
    close();
  } catch (e: any) {
    toast.error(e.response?.data?.message || "Gagal menyimpan data.");
  } finally {
    isSaving.value = false;
  }
};
</script>

<template>
  <v-dialog v-model="dialogVisible" persistent max-width="600px">
    <v-card class="dialog-card">
      <v-form ref="formRef" @submit.prevent="handleSave">
        <v-card-title
          class="d-flex align-center bg-grey-lighten-4 border-b px-4 py-2"
        >
          <span class="text-subtitle-2 font-weight-bold text-primary">
            IDENTITAS PERUSAHAAN
          </span>
          <v-spacer></v-spacer>
          <v-btn
            icon
            variant="text"
            size="x-small"
            density="comfortable"
            aria-label="Tutup"
            :disabled="isSaving"
            @click="handleClose"
          >
            <v-icon size="18">mdi-close</v-icon>
          </v-btn>
        </v-card-title>

        <v-progress-linear v-if="isLoading" indeterminate color="primary" />

        <v-card-text class="pa-4">
          <v-container class="pa-0">
            <v-row dense>
              <v-col cols="12" sm="4">
                <v-text-field
                  v-model="formData.kode"
                  label="Kode"
                  variant="outlined"
                  density="compact"
                  disabled
                  hide-details="auto"
                ></v-text-field>
              </v-col>
              <v-col cols="12" sm="8">
                <v-text-field
                  v-model="formData.kodeKpr"
                  label="Kode KPR"
                  variant="outlined"
                  density="compact"
                  disabled
                  hide-details="auto"
                ></v-text-field>
              </v-col>
              <v-col cols="12">
                <v-text-field
                  v-model="formData.nama"
                  label="Nama Perusahaan"
                  variant="outlined"
                  density="compact"
                  disabled
                  hide-details="auto"
                ></v-text-field>
              </v-col>
              <v-col cols="12">
                <v-textarea
                  v-model="formData.alamat"
                  label="Alamat *"
                  variant="outlined"
                  density="compact"
                  rows="2"
                  maxlength="200"
                  :rules="[requiredRule]"
                  :readonly="!canEdit"
                  hide-details="auto"
                ></v-textarea>
              </v-col>
              <v-col cols="12" sm="6">
                <v-text-field
                  v-model="formData.kota"
                  label="Kota *"
                  variant="outlined"
                  density="compact"
                  maxlength="40"
                  :rules="[requiredRule]"
                  :readonly="!canEdit"
                  hide-details="auto"
                ></v-text-field>
              </v-col>
              <v-col cols="12" sm="6">
                <v-text-field
                  v-model="formData.telp"
                  label="No WA *"
                  variant="outlined"
                  density="compact"
                  maxlength="20"
                  inputmode="numeric"
                  :rules="[requiredRule, numericRule]"
                  :readonly="!canEdit"
                  hide-details="auto"
                ></v-text-field>
              </v-col>
              <v-col cols="12">
                <v-text-field
                  v-model="formData.ig"
                  label="Instagram"
                  variant="outlined"
                  density="compact"
                  maxlength="40"
                  :readonly="!canEdit"
                  hide-details="auto"
                ></v-text-field>
              </v-col>
              <v-col cols="12">
                <v-text-field
                  v-model="formData.fb"
                  label="Facebook"
                  variant="outlined"
                  density="compact"
                  maxlength="50"
                  :readonly="!canEdit"
                  hide-details="auto"
                ></v-text-field>
              </v-col>
              <v-col cols="12">
                <ThousandField
                  v-model="formData.target"
                  label="Target Omset Bulanan (Rp)"
                  variant="outlined"
                  density="compact"
                  prefix="Rp"
                  hint="Dipakai di dashboard. Kosongkan untuk memakai bawaan Rp 150.000.000"
                  persistent-hint
                  :readonly="!canEdit"
                />
              </v-col>
              <v-col cols="12">
                <v-textarea
                  v-model="formData.footer1"
                  label="Footer 1 *"
                  variant="outlined"
                  density="compact"
                  rows="2"
                  maxlength="120"
                  counter
                  :rules="[requiredRule]"
                  :readonly="!canEdit"
                  hide-details="auto"
                ></v-textarea>
              </v-col>
              <v-col cols="12">
                <v-text-field
                  v-model="formData.footer2"
                  label="Footer 2 *"
                  variant="outlined"
                  density="compact"
                  maxlength="40"
                  counter
                  :rules="[requiredRule]"
                  :readonly="!canEdit"
                  hide-details="auto"
                ></v-text-field>
              </v-col>
            </v-row>
          </v-container>
        </v-card-text>

        <v-card-actions class="bg-grey-lighten-4 border-t pa-3">
          <v-spacer></v-spacer>
          <v-btn
            variant="text"
            class="font-weight-bold"
            :disabled="isSaving"
            @click="handleClose"
            >Batal</v-btn
          >
          <v-btn
            v-if="canEdit"
            color="primary"
            type="submit"
            variant="elevated"
            class="font-weight-bold px-6"
            :loading="isSaving"
            :disabled="isLoading"
            >Simpan</v-btn
          >
        </v-card-actions>
      </v-form>
    </v-card>
  </v-dialog>

  <v-dialog v-model="confirmSaveVisible" max-width="400px">
    <v-card class="rounded-lg">
      <v-card-title class="text-subtitle-1 font-weight-bold pa-4"
        ><v-icon color="primary" class="mr-2">mdi-help-circle</v-icon
        >Konfirmasi</v-card-title
      >
      <v-card-text class="pa-4 pt-0"
        >Yakin ingin menyimpan identitas perusahaan?</v-card-text
      >
      <v-card-actions class="pa-4">
        <v-spacer></v-spacer>
        <v-btn
          variant="text"
          :disabled="isSaving"
          @click="confirmSaveVisible = false"
          >Batal</v-btn
        >
        <v-btn
          color="primary"
          variant="elevated"
          :loading="isSaving"
          @click="executeSave"
          >Ya, Simpan</v-btn
        >
      </v-card-actions>
    </v-card>
  </v-dialog>

  <v-dialog v-model="confirmCancelVisible" max-width="400px">
    <v-card class="rounded-lg">
      <v-card-title class="text-subtitle-1 font-weight-bold pa-4"
        ><v-icon color="error" class="mr-2">mdi-alert</v-icon
        >Peringatan</v-card-title
      >
      <v-card-text class="pa-4 pt-0"
        >Perubahan belum disimpan. Yakin ingin membatalkan?</v-card-text
      >
      <v-card-actions class="pa-4">
        <v-spacer></v-spacer>
        <v-btn variant="text" @click="confirmCancelVisible = false"
          >Lanjut Edit</v-btn
        >
        <v-btn color="error" variant="elevated" @click="close">Ya, Buang</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.dialog-card :deep(*) {
  font-size: 11px !important;
}
.dialog-card :deep(.v-icon) {
  font-size: 18px !important;
}
.dialog-card :deep(.v-field__input) {
  padding-top: 6px !important;
  padding-bottom: 6px !important;
}
.dialog-card :deep(input:not([type="number"])):not(:disabled) {
  min-height: 32px !important;
}
</style>
