<script setup lang="ts">
import {
  ref,
  computed,
  watch,
  onMounted,
  onUnmounted,
  onActivated,
  onDeactivated,
  nextTick,
} from "vue";
import { useRouter, useRoute } from "vue-router";
import api from "@/services/api";
import { useToast } from "vue-toastification";
import { format } from "date-fns";
import { formatRupiah } from "@/utils/formatRupiah";

// Components & Composables
import BaseForm from "@/components/BaseForm.vue";
import CustomerSearchModal from "@/components/lookup/CustomerSearchModal.vue";
import ThousandField from "@/components/ThousandField.vue";
import { beep } from "@/utils/beep";
import BankSearchModal from "@/components/lookup/BankSearchModal.vue";
import ItemLookupModal from "@/components/lookup/ItemLookupModal.vue";
import PaymentModal from "@/components/PaymentModal.vue";
import KasirPrintPreviewModal from "@/components/KasirPrintPreviewModal.vue";
import { useForm } from "@/composables/useForm";

const router = useRouter();
const route = useRoute();
const toast = useToast();
const MENU_ID = "31";

// 1. Setup Composable dengan Rute Pulang
const {
  isEditMode,
  isSaving,
  isLoading,
  showSaveDialog,
  showCancelDialog,
  showCloseDialog,
  executeClose,
  goBack,
} = useForm({
  menuId: MENU_ID,
  initialData: {},
  onSuccessRoute: "/transaksi/kasir",
  submitApi: async () => {}, // Dikosongkan karena kita pakai custom executeSave
});

const pageTitle = computed(() =>
  isEditMode.value ? "Ubah Invoice" : "Kasir Baru / Input Invoice",
);

// 2. State Form Header
const formHeader = ref({
  nomor: "",
  tanggal: format(new Date(), "yyyy-MM-dd"),
  kdCus: "",
  namaCus: "",
  noHp: "", // No. WhatsApp (tinv_hdr.inv_hp); default dari tcustomer.cus_telp
  diskonGlobal: 0, // Diskon Rp faktur
  diskonPersen1: 0, // Disc 1 (%)
  diskonPersen2: 0, // Disc 2 (%), bertingkat dari sisa setelah Disc 1
  biayaKirim: 0,
  rpTunai: 0,
  rpCard: 0,
  noRek: "",
  namaBank: "",
  noSetor: "", // inv_nosetor: dipakai ulang saat ubah (Delphi: edtNoSetor)
  tglTransfer: format(new Date(), "yyyy-MM-dd"),
  pundiAmal: 0,
  keterangan: "",
});

// 3. State Grid Detail & Pendukung
const items = ref<any[]>([]);
const nextItemId = ref(1);
const scanBarcode = ref("");
const isLookupLoading = ref(false);

// State Modal Lookup
const showCustomerModal = ref(false);
const showBankModal = ref(false);
const isItemLookupVisible = ref(false);

// State Modal Transaksi
const showPaymentModal = ref(false);
const showPrintModal = ref(false);
const savedInvoiceNomor = ref("");

// State Modal Konfirmasi Khusus Kasir
const isConfirmDialogVisible = ref(false);
const confirmTitle = ref("Konfirmasi");
const confirmText = ref("Yakin ingin memproses transaksi ini?");

// Hak ganti harga (users.gantiharga = 'Y'); default terkunci sampai terkonfirmasi server
const canChangePrice = ref(false);
// Batas Pundi Amal perusahaan (tperusahaan.perush_pundiamal = zMaxPundi di Delphi)
const maxPundi = ref(0);
const loadPengaturan = async () => {
  try {
    const res = await api.get("/kasir/pengaturan");
    canChangePrice.value = !!res.data?.gantiHarga;
    maxPundi.value = Number(res.data?.maxPundi) || 0;
  } catch {
    canChangePrice.value = false;
  }
};

// Header Tabel Grid
const tableHeaders = [
  { title: "#", key: "no", sortable: false, width: "40px" },
  { title: "BARCODE", key: "barcode", width: "130px" },
  { title: "NAMA BARANG", key: "nama", minWidth: "250px" },
  { title: "SIZE", key: "ukuran", align: "center" as const, width: "80px" },
  { title: "STOK", key: "stok", align: "end" as const, width: "80px" },
  { title: "QTY", key: "jumlah", align: "end" as const, width: "90px" },
  { title: "HARGA", key: "harga", align: "end" as const, width: "120px" },
  { title: "DISC %", key: "disc", align: "end" as const, width: "80px" },
  { title: "DISKON RP", key: "diskon", align: "end" as const, width: "100px" },
  { title: "TOTAL", key: "total", align: "end" as const, width: "130px" },
  {
    title: "AKSI",
    key: "actions",
    sortable: false,
    width: "50px",
    align: "center" as const,
  },
];

// --- 4. Logic Perhitungan dengan Math.round() ---
const subTotal = computed(() =>
  items.value.reduce((acc, item) => acc + (item.total || 0), 0),
);

// Total Invoice = jumlah total semua baris (di Delphi: edtTotal)
const totalInvoice = subTotal;

// Netto = Total Invoice - Diskon Rp; bila <= 0 menjadi 0 (sama seperti hitung() di Delphi)
const netto = computed(() => {
  const net = totalInvoice.value - (Number(formHeader.value.diskonGlobal) || 0);
  return net <= 0 ? 0 : net;
});

// Total akhir = Netto + Biaya Kirim; bila Netto 0 maka 0 (perilaku Delphi)
const grandTotal = computed(() =>
  netto.value <= 0
    ? 0
    : Math.round(netto.value + (Number(formHeader.value.biayaKirim) || 0)),
);

const calculateItemTotal = (item: any) => {
  item.total = Math.round(
    (item.jumlah || 0) * ((item.harga || 0) - (item.diskon || 0)),
  );
};

watch(items, () => items.value.forEach(calculateItemTotal), { deep: true });

// --- Diskon per baris (sama dengan Delphi ufrmInv) ---
// Delphi memakai Round() bergaya "banker's rounding" (x.5 dibulatkan ke genap).
const roundHalfEven = (x: number) => {
  const r = Math.round(x);
  return Math.abs(x % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r;
};

// Edit Disc %: diskon Rp = Round(disc/100 * harga) per unit.
// Baris kosong / qty 0 / disc 0 / harga 0 -> disc dan diskon dikembalikan ke 0.
const onDiscPercentChange = (item: any) => {
  let disc = Number(item.disc) || 0;
  if (disc > 100) disc = 100; // lebih dari 100% tidak masuk akal
  if (disc < 0) disc = 0;
  item.disc = disc;
  if (!item.nama || !item.jumlah || !disc || !item.harga) {
    item.disc = 0;
    item.diskon = 0;
  } else {
    item.diskon = roundHalfEven((disc / 100) * item.harga);
  }
};

// Qty / Harga berubah: jika Disc % terisi, Diskon Rp dihitung ulang dari Disc %.
// (Total baris dihitung ulang oleh watcher items.) Disc % tidak di-reset di sini,
// agar mengosongkan qty sesaat saat mengetik tidak menghapus persen yang sudah diisi.
const onQtyOrPriceChange = (item: any) => {
  const disc = Number(item.disc) || 0;
  if (disc > 0 && Number(item.harga) > 0)
    item.diskon = roundHalfEven((disc / 100) * item.harga);
};

// Edit Diskon Rp: mengisi nominal langsung, sehingga Disc % direset ke 0.
const onDiskonRpChange = (item: any) => {
  item.disc = 0;
  if (!item.nama) item.diskon = 0;
};

// --- Diskon faktur (header): Diskon Rp atau Diskon % bertingkat (Disc1 & Disc2) ---
// Logika mengikuti edtDiskonExit / edtPersenExit / edtPersen2Exit di Delphi.
const clampPct = (v: any) => Math.min(100, Math.max(0, Number(v) || 0));
const resetFakturDiscount = () => {
  formHeader.value.diskonPersen1 = 0;
  formHeader.value.diskonPersen2 = 0;
  formHeader.value.diskonGlobal = 0;
};

// Menghitung Diskon Rp dari Disc1 lalu Disc2 (dari sisa setelah Disc1)
const calcFakturDiscountRp = () => {
  const total = totalInvoice.value;
  const p1 = clampPct(formHeader.value.diskonPersen1);
  const p2 = clampPct(formHeader.value.diskonPersen2);
  let rp = roundHalfEven((p1 / 100) * total);
  if (p2 !== 0) rp += roundHalfEven((p2 / 100) * (total - rp));
  return rp;
};

const diskonRpAtFocus = ref(0);
const onDiskonFakturRpFocus = () => {
  diskonRpAtFocus.value = Number(formHeader.value.diskonGlobal) || 0;
};
// Keluar dari Diskon Rp: bila nilainya diubah manual, Diskon % dikosongkan
const onDiskonFakturRpExit = () => {
  const rp = Number(formHeader.value.diskonGlobal) || 0;
  if (rp === diskonRpAtFocus.value) return;
  if (totalInvoice.value === 0) return resetFakturDiscount();
  formHeader.value.diskonPersen1 = 0;
  formHeader.value.diskonPersen2 = 0;
};

const disc1Ref = ref<any>(null);
// Keluar dari Disc 1: Diskon Rp diisi otomatis, Disc 2 direset
const onDisc1Exit = () => {
  const p1 = clampPct(formHeader.value.diskonPersen1);
  formHeader.value.diskonPersen1 = p1;
  if (totalInvoice.value === 0) return resetFakturDiscount();
  formHeader.value.diskonPersen2 = 0;
  formHeader.value.diskonGlobal = p1 === 0 ? 0 : roundHalfEven((p1 / 100) * totalInvoice.value);
};
// Keluar dari Disc 2: dihitung bertingkat; Disc 1 wajib diisi dulu
const onDisc2Exit = () => {
  const p1 = clampPct(formHeader.value.diskonPersen1);
  const p2 = clampPct(formHeader.value.diskonPersen2);
  formHeader.value.diskonPersen2 = p2;
  if (totalInvoice.value === 0) return resetFakturDiscount();
  if (p1 === 0 && p2 !== 0) {
    toast.warning("Diskon % 1 silahkan diisi dulu.");
    formHeader.value.diskonPersen2 = 0;
    disc1Ref.value?.focus?.();
    return;
  }
  formHeader.value.diskonGlobal = calcFakturDiscountRp();
};

// Total Invoice berubah (qty/harga/baris): bila Disc % terisi, Diskon Rp ikut dihitung ulang
watch(totalInvoice, (total) => {
  if (total === 0) return resetFakturDiscount();
  if (clampPct(formHeader.value.diskonPersen1) > 0)
    formHeader.value.diskonGlobal = calcFakturDiscountRp();
});

// --- 5. Lookup & Scan Logic ---
const handleGlobalKeyDown = (event: KeyboardEvent) => {
  if (event.key === "F1") {
    event.preventDefault();
    if (!formHeader.value.kdCus)
      return toast.warning("Pilih customer dulu sebelum mencari barang.");
    isItemLookupVisible.value = true;
  }
};

const onScanBarcode = async () => {
  if (!scanBarcode.value.trim() || isLookupLoading.value) return;
  if (!formHeader.value.kdCus) {
    toast.warning("Pilih customer dulu!");
    scanBarcode.value = "";
    return;
  }

  const barcode = scanBarcode.value.trim();
  isLookupLoading.value = true;

  try {
    const existingItem = items.value.find((i) => i.barcode === barcode);
    if (existingItem) {
      existingItem.jumlah = (existingItem.jumlah || 0) + 1;
      beep(); // barang sama: jumlah +1, cukup bunyi "tit"
      scanBarcode.value = "";
      return;
    }

    const response = await api.get(`/kasir/lookup/barcode/${barcode}`);
    const res = response.data;

    items.value.unshift({
      id: nextItemId.value++,
      kode: res.kode,
      barcode: res.barcode,
      nama: res.nama,
      ukuran: res.ukuran,
      stok: res.stok || 0,
      jumlah: 1,
      harga: res.jual,
      hpp: res.hpp || 0,
      disc: 0,
      diskon: 0,
      total: res.jual,
    });
    scanBarcode.value = "";
  } catch (error: any) {
    toast.error(error.response?.data?.message || "Barcode tidak ditemukan.");
  } finally {
    isLookupLoading.value = false;
  }
};

const onItemSelected = (selectedItem: any) => {
  // PERBAIKAN: Wajib mengecek kode DAN ukuran agar size berbeda menjadi baris baru
  const existing = items.value.find(
    (i) => i.kode === selectedItem.kode && i.ukuran === selectedItem.ukuran,
  );

  if (existing) {
    existing.jumlah = (existing.jumlah ?? 0) + 1;
    beep(); // barang sama: jumlah +1, cukup bunyi "tit" (tanpa toast)
  } else {
    items.value.unshift({
      id: nextItemId.value++,
      kode: selectedItem.kode,
      barcode: selectedItem.barcode || "",
      nama: selectedItem.nama,
      ukuran: selectedItem.ukuran || "",
      stok: selectedItem.stok || 0,
      jumlah: 1,
      harga: selectedItem.harga || selectedItem.hpp || 0,
      hpp: selectedItem.hpp || 0,
      disc: 0,
      diskon: 0,
      total: selectedItem.harga || selectedItem.hpp || 0,
    });
  }
};

const loadEditData = async () => {
  try {
    isLoading.value = true;

    const nomor = route.params.nomor;

    if (!nomor) return;

    const response = await api.get(`/kasir/form/${nomor}`);
    const data = response.data;

    formHeader.value = {
      // Nama kolom dari DB berhuruf kecil (inv_nomor); tetap terima huruf besar sebagai cadangan
      nomor: data.header.inv_nomor ?? data.header.Inv_nomor,
      tanggal: data.header.Inv_tanggal,
      kdCus: data.header.inv_cus_kode ?? data.header.Inv_cus_kode,
      namaCus: data.header.cus_nama || "",
      noHp: data.header.inv_hp || "",
      diskonGlobal: data.header.inv_disc || 0,
      diskonPersen1: data.header.inv_disc1 || 0,
      diskonPersen2: data.header.inv_disc2 || 0,
      biayaKirim: data.header.inv_bkrm || 0,
      rpTunai: data.header.inv_rptunai || 0,
      rpCard: data.header.inv_rpcard || 0,
      noRek: data.header.inv_norek || "",
      namaBank: data.header.namaBank || "",
      noSetor: data.header.inv_nosetor || "",
      tglTransfer:
        data.header.tglTransfer || data.header.Inv_tanggal || format(new Date(), "yyyy-MM-dd"),
      pundiAmal: data.header.inv_pundiamal || 0,
      keterangan: data.header.keterangan || "",
    };

    items.value = data.items.map((item: any, index: number) => ({
      id: index + 1,
      kode: item.kode,
      barcode: item.barcode,
      nama: item.nama,
      ukuran: item.ukuran,
      stok: item.stok || 0,
      jumlah: item.jumlah,
      harga: item.harga,
      hpp: item.hpp || 0,
      disc: item.disc || 0,
      diskon: item.diskon || 0,
      total: item.total || 0,
    }));

    nextItemId.value = items.value.length + 1;
  } catch (error: any) {
    toast.error(error.response?.data?.message || "Gagal memuat data invoice.");

    goBack();
  } finally {
    isLoading.value = false;
  }
};

// --- 6. Save & Payment Logic ---
const openPayment = () => {
  if (items.value.length === 0) return toast.error("Barang masih kosong!");
  if (!formHeader.value.kdCus) return toast.error("Pilih customer dulu!");

  const overStockItem = items.value.find(
    (item) => (item.jumlah || 0) > item.stok,
  );
  if (overStockItem)
    return toast.error(
      `Stok tidak cukup untuk: ${overStockItem.nama} (${overStockItem.ukuran}). Sisa stok: ${overStockItem.stok}`,
    );

  showPaymentModal.value = true;
};

// Nilai awal dialog pembayaran saat Ubah: data pembayaran yang sudah tersimpan
const paymentInitial = computed(() => ({
  rpTunai: Number(formHeader.value.rpTunai) || 0,
  rpCard: Number(formHeader.value.rpCard) || 0,
  noRek: formHeader.value.noRek || "",
  namaBank: formHeader.value.namaBank || "",
  tglTransfer: formHeader.value.tglTransfer,
}));

const handleFinalSave = async (paymentData: any) => {
  const gtot = grandTotal.value;
  const bayar = (paymentData.rpTunai || 0) + (paymentData.rpCard || 0);

  formHeader.value.rpTunai = paymentData.rpTunai;
  formHeader.value.rpCard = paymentData.rpCard;
  formHeader.value.noRek = paymentData.noRek;
  formHeader.value.namaBank = paymentData.namaBank;
  formHeader.value.tglTransfer = paymentData.tglTransfer;
  formHeader.value.pundiAmal = paymentData.pundiAmal;

  if (
    paymentData.rpCard !== 0 &&
    (!paymentData.noRek || paymentData.noRek.trim() === "")
  ) {
    return toast.warning("No. Rekening harus diisi untuk pembayaran kartu.");
  }

  if (bayar !== 0 && bayar < gtot) {
    confirmTitle.value = "Konfirmasi Pembayaran";
    confirmText.value = `Total bayar kurang ${formatRupiah(gtot - bayar)}. Akan tetap disimpan?`;
  } else {
    confirmTitle.value = "Konfirmasi Simpan";
    confirmText.value = "Yakin ingin memproses transaksi ini?";
  }

  isConfirmDialogVisible.value = true;
};

const executeSave = async () => {
  isSaving.value = true;
  try {
    const payload = {
      header: formHeader.value,
      items: items.value.filter((item) => (item.jumlah || 0) > 0),
      isNew: !isEditMode.value,
    };
    const response = await api.post("/kasir/save", payload);

    savedInvoiceNomor.value = response.data.nomor;
    toast.success(response.data.message || "Invoice berhasil disimpan.");

    isConfirmDialogVisible.value = false;
    showPaymentModal.value = false;

    await nextTick();
    showPrintModal.value = true;
  } catch (error: any) {
    toast.error(error.response?.data?.message || "Gagal menyimpan invoice.");
  } finally {
    isSaving.value = false;
  }
};

// No. WhatsApp mengikuti customer: transaksi baru selalu diisi dari tcustomer.cus_telp
// saat customer dipilih/diganti; saat Ubah hanya diisi bila nomor tersimpan masih kosong.
const applyCustomerPhone = (c: any) => {
  if (!isEditMode.value || !formHeader.value.noHp)
    formHeader.value.noHp = String(c?.Telp ?? "").replace(/[^0-9+]/g, "");
};

// Transaksi baru: customer diisi otomatis dengan customer urutan pertama (aktif).
// Gagal memuat (mis. tidak punya hak lihat customer) tidak boleh menghalangi form.
const applyDefaultCustomer = async () => {
  try {
    const res = await api.get("/customers");
    const list: any[] = res.data || [];
    const first = list.find((c) => c.Aktif !== "N") ?? list[0];
    if (first && !formHeader.value.kdCus) {
      formHeader.value.kdCus = first.Kode;
      formHeader.value.namaCus = first.Nama;
      applyCustomerPhone(first);
    }
  } catch {
    /* biarkan kosong, user bisa memilih manual */
  }
};

const handleConfirmCancel = async () => {
  showCancelDialog.value = false;
  // Mode Ubah: batal = kembalikan ke data tersimpan (bukan form kosong tanpa nomor invoice)
  if (isEditMode.value) {
    await loadEditData();
    toast.info("Inputan di-reset.");
    return;
  }
  formHeader.value = {
    nomor: "",
    tanggal: format(new Date(), "yyyy-MM-dd"),
    kdCus: "",
    namaCus: "",
    noHp: "",
    diskonGlobal: 0,
    diskonPersen1: 0,
    diskonPersen2: 0,
    biayaKirim: 0,
    rpTunai: 0,
    rpCard: 0,
    noRek: "",
    namaBank: "",
    noSetor: "",
    tglTransfer: format(new Date(), "yyyy-MM-dd"),
    pundiAmal: 0,
    keterangan: "",
  };
  items.value = [];
  if (!isEditMode.value) await applyDefaultCustomer();
  toast.info("Inputan di-reset.");
};

const onPrintModalClosed = () => {
  showPrintModal.value = false;
  goBack();
};

// --- 7. Lifecycle ---
onMounted(async () => {
  loadPengaturan();

  if (isEditMode.value) {
    await loadEditData();
  } else {
    await applyDefaultCustomer();
    isLoading.value = false;
  }
});
// Pintasan F1 hanya aktif saat tab ini terlihat (halaman disimpan <keep-alive> saat pindah tab)
onActivated(() => window.addEventListener("keydown", handleGlobalKeyDown));
onDeactivated(() =>
  window.removeEventListener("keydown", handleGlobalKeyDown),
);
onUnmounted(() => window.removeEventListener("keydown", handleGlobalKeyDown));
</script>

<template>
  <BaseForm
    :title="pageTitle"
    menu-id="31"
    icon="mdi-cash-register"
    :is-loading="isLoading"
    :is-saving="isSaving"
    v-model:show-save-dialog="showSaveDialog"
    v-model:show-cancel-dialog="showCancelDialog"
    v-model:show-close-dialog="showCloseDialog"
    @validate-save="openPayment"
    @confirm-cancel="handleConfirmCancel"
    @confirm-close="executeClose"
  >
    <template #left-column>
      <div class="desktop-form-section header-section border-l-primary mb-3">
        <v-text-field
          label="No. Invoice"
          v-model="formHeader.nomor"
          readonly
          variant="filled"
          density="compact"
          hide-details
          class="mb-2"
          placeholder="<Otomatis>"
        />
        <v-text-field
          label="Tanggal"
          v-model="formHeader.tanggal"
          type="date"
          variant="outlined"
          density="compact"
          hide-details
          class="mb-2 bg-white"
        />
        <v-text-field
          label="Customer *"
          v-model="formHeader.namaCus"
          readonly
          variant="outlined"
          density="compact"
          hide-details
          prepend-inner-icon="mdi-account"
          append-inner-icon="mdi-magnify"
          @click="showCustomerModal = true"
          class="cursor-pointer bg-white"
          placeholder="Pilih Customer"
        />
        <v-text-field
          label="No. WhatsApp"
          v-model="formHeader.noHp"
          variant="outlined"
          density="compact"
          hide-details
          maxlength="20"
          inputmode="tel"
          prepend-inner-icon="mdi-whatsapp"
          placeholder="08xxxxxxxxxx"
          class="bg-white mt-3"
          @update:model-value="formHeader.noHp = String($event ?? '').replace(/[^0-9+]/g, '')"
        />
      </div>

      <div
        class="desktop-form-section bg-grey-lighten-4 pa-4 rounded-lg border"
      >
        <div
          class="d-flex justify-space-between align-center mb-2 font-weight-bold text-grey-darken-2"
        >
          <span>Subtotal</span>
          <span>{{ formatRupiah(totalInvoice) }}</span>
        </div>
        <div
          class="d-flex justify-space-between align-center mb-2 font-weight-bold text-grey-darken-2"
        >
          <span>Diskon Rp</span>
          <ThousandField
            v-model="formHeader.diskonGlobal"
            density="compact"
            hide-details
            variant="underlined"
            class="small-input text-right-input text-primary"
            @focus="onDiskonFakturRpFocus"
            @blur="onDiskonFakturRpExit"
          />
        </div>
        <div
          class="d-flex justify-space-between align-center mb-2 font-weight-bold text-grey-darken-2"
        >
          <span>Diskon %</span>
          <div class="d-flex ga-2">
            <v-text-field
              ref="disc1Ref"
              v-model.number="formHeader.diskonPersen1"
              type="number"
              min="0"
              max="100"
              step="0.01"
              label="Disc1"
              density="compact"
              hide-details
              variant="underlined"
              class="pct-input text-right-input text-primary"
              @focus="$event.target.select()"
              @blur="onDisc1Exit"
              @keydown.enter="onDisc1Exit"
            />
            <v-text-field
              v-model.number="formHeader.diskonPersen2"
              type="number"
              min="0"
              max="100"
              step="0.01"
              label="Disc2"
              density="compact"
              hide-details
              variant="underlined"
              class="pct-input text-right-input text-primary"
              @focus="$event.target.select()"
              @blur="onDisc2Exit"
              @keydown.enter="onDisc2Exit"
            />
          </div>
        </div>
        <div
          class="d-flex justify-space-between align-center mb-2 font-weight-bold text-grey-darken-2"
        >
          <span>Netto</span> <span>{{ formatRupiah(netto) }}</span>
        </div>
        <div
          class="d-flex justify-space-between align-center mb-3 font-weight-bold text-grey-darken-2"
        >
          <span>Biaya Kirim</span>
          <ThousandField
            v-model="formHeader.biayaKirim"
            density="compact"
            hide-details
            variant="underlined"
            class="small-input text-right-input text-primary"
          />
        </div>
        <v-divider class="my-2 border-opacity-50"></v-divider>
        <div
          class="d-flex justify-space-between align-center text-h6 font-weight-black text-primary mt-2"
        >
          <span>TOTAL</span> <span>{{ formatRupiah(grandTotal) }}</span>
        </div>
      </div>
    </template>

    <template #right-column>
      <div class="d-flex flex-column fill-height">
        <div
          class="desktop-form-section mb-3 pa-2 bg-blue-lighten-5 border-primary border-opacity-50"
        >
          <div class="d-flex align-center">
            <div class="mr-3 ml-2 d-flex align-center">
              <v-kbd
                class="bg-white text-primary border px-2 py-1 rounded font-weight-bold shadow-sm"
                >F1</v-kbd
              >
            </div>
            <v-text-field
              v-model="scanBarcode"
              placeholder="Scan barcode di sini... (Atau tekan F1)"
              prepend-inner-icon="mdi-barcode-scan"
              variant="plain"
              hide-details
              class="px-4 py-1 barcode-scanner flex-grow-1"
              autofocus
              @keyup.enter="onScanBarcode"
            />
            <v-btn
              variant="text"
              color="primary"
              icon="mdi-text-search"
              @click="
                () =>
                  formHeader.kdCus
                    ? (isItemLookupVisible = true)
                    : toast.warning('Pilih customer dulu!')
              "
            ></v-btn>
          </div>
        </div>

        <div
          class="desktop-form-section pa-0 overflow-hidden flex-grow-1 elevation-1"
        >
          <v-data-table
            :headers="tableHeaders"
            :items="items"
            density="compact"
            class="desktop-table colored-header zebra-table"
            fixed-header
            :items-per-page="-1"
            hide-default-footer
          >
            <template #[`item.no`]="{ index }">{{ index + 1 }}</template>

            <template #[`item.stok`]="{ item }">
              <span
                :class="
                  item.stok - (item.jumlah || 0) < 0
                    ? 'text-error font-weight-bold'
                    : ''
                "
              >
                {{ item.stok }}
              </span>
            </template>

            <template #[`item.jumlah`]="{ item }">
              <v-text-field
                v-model.number="item.jumlah"
                @update:model-value="onQtyOrPriceChange(item)"
                type="number"
                variant="underlined"
                density="compact"
                hide-details
                class="text-right-input"
                :color="(item.jumlah || 0) > item.stok ? 'error' : 'primary'"
                @focus="$event.target.select()"
              />
            </template>

            <template #[`item.harga`]="{ item, value }">
              <ThousandField
                v-if="canChangePrice"
                v-model="item.harga"
                @update:model-value="onQtyOrPriceChange(item)"
                variant="underlined"
                density="compact"
                hide-details
                class="text-right-input"
              />
              <span v-else>{{ formatRupiah(value) }}</span>
            </template>

            <template #[`item.disc`]="{ item }">
              <v-text-field
                v-model.number="item.disc"
                type="number"
                min="0"
                max="100"
                step="0.01"
                variant="underlined"
                density="compact"
                hide-details
                class="text-right-input text-error"
                @focus="$event.target.select()"
                @update:model-value="onDiscPercentChange(item)"
              />
            </template>

            <template #[`item.diskon`]="{ item }">
              <ThousandField
                v-model="item.diskon"
                variant="underlined"
                density="compact"
                hide-details
                class="text-right-input text-error"
                @update:model-value="onDiskonRpChange(item)"
              />
            </template>

            <template #[`item.total`]="{ value }">
              <span class="font-weight-bold text-primary">{{
                formatRupiah(value)
              }}</span>
            </template>

            <template #[`item.actions`]="{ item }">
              <v-icon
                size="small"
                color="error"
                class="cursor-pointer"
                @click="items = items.filter((i) => i.id !== item.id)"
                >mdi-delete</v-icon
              >
            </template>
            <template #bottom></template>
          </v-data-table>
        </div>
      </div>
    </template>
  </BaseForm>

  <CustomerSearchModal
    v-model="showCustomerModal"
    @customer-selected="
      (c) => {
        formHeader.kdCus = c.Kode;
        formHeader.namaCus = c.Nama;
        applyCustomerPhone(c);
      }
    "
  />
  <BankSearchModal
    v-model="showBankModal"
    @bank-selected="
      (b) => {
        formHeader.noRek = b.NoRekening;
        formHeader.namaBank = b.NamaBank;
      }
    "
  />
  <ItemLookupModal
    v-model="isItemLookupVisible"
    source="kasir"
    @item-selected="onItemSelected"
  />

  <PaymentModal
    v-model="showPaymentModal"
    :total-invoice="grandTotal"
    :max-pundi="maxPundi"
    :initial="isEditMode ? paymentInitial : null"
    @confirm-payment="handleFinalSave"
  />

  <KasirPrintPreviewModal
    v-model="showPrintModal"
    :nomor-invoice="savedInvoiceNomor"
    @update:modelValue="(val) => !val && onPrintModalClosed()"
  />

  <v-dialog v-model="isConfirmDialogVisible" max-width="400px" persistent>
    <v-card class="rounded-lg">
      <v-card-title
        class="bg-primary text-white text-subtitle-1 pa-4 d-flex align-center"
      >
        <v-icon color="white" class="mr-2">mdi-help-circle</v-icon>
        {{ confirmTitle }}
      </v-card-title>
      <v-card-text class="pa-6 text-center font-weight-medium">{{
        confirmText
      }}</v-card-text>
      <v-card-actions class="pa-4 border-t">
        <v-spacer></v-spacer>
        <v-btn
          variant="text"
          @click="isConfirmDialogVisible = false"
          :disabled="isSaving"
          >Tidak</v-btn
        >
        <v-btn
          color="primary"
          variant="elevated"
          @click="executeSave"
          :loading="isSaving"
          >Ya, Simpan</v-btn
        >
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.text-right-input :deep(input) {
  text-align: right;
  font-weight: bold;
}
.small-input {
  max-width: 90px;
}
.pct-input {
  width: 64px;
}
.pct-input :deep(input) {
  text-align: right;
  padding: 0;
  font-weight: bold;
}
.small-input :deep(input) {
  text-align: right;
  padding: 0;
  font-weight: bold;
}
.border-l-primary {
  border-left: 4px solid #1976d2 !important;
}
.barcode-scanner :deep(input) {
  font-size: 13px !important;
  font-weight: bold;
  color: #1976d2;
}
.cursor-pointer :deep(input) {
  cursor: pointer;
}
.colored-header :deep(thead th) {
  background-color: #1976d2 !important;
  color: white !important;
  font-weight: bold !important;
  text-transform: uppercase;
}
:deep(input::-webkit-outer-spin-button),
:deep(input::-webkit-inner-spin-button) {
  -webkit-appearance: none;
  margin: 0;
}
</style>
