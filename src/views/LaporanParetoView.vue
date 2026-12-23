<script setup lang="ts">
import { ref, computed, onMounted } from "vue";
import { format, startOfMonth } from "date-fns";
import api from "@/services/api";
import { useToast } from "vue-toastification";
import { useAuthStore } from "@/stores/authStore";
import * as XLSX from "xlsx";
import { formatRupiah } from "@/utils/formatRupiah";

import BaseBrowse from "@/components/BaseBrowse.vue";
import { useBrowse } from "@/composables/useBrowse";
import { watchDateRange } from "@/composables/useDateRange";

// Laporan > Pareto (Delphi: Pareto Barang Terjual) - menu_id 53
const MENU_ID = "53";
const toast = useToast();
const authStore = useAuthStore();

const filterStartDate = ref(format(startOfMonth(new Date()), "yyyy-MM-dd"));
const filterEndDate = ref(format(new Date(), "yyyy-MM-dd"));
const filterItem = ref<number | string>(20); // jumlah item teratas (default Delphi: 20)
const baseBrowseRef = ref<any>(null);

const { items, isLoading, fetchData } = useBrowse({
  menuId: MENU_ID,
  immediate: false,
  fetchApi: async () => {
    const limit = Number(filterItem.value);
    if (!Number.isInteger(limit) || limit < 1) filterItem.value = 20;
    const res = await api.get("/laporan-pareto", {
      params: {
        startDate: filterStartDate.value,
        endDate: filterEndDate.value,
        limit: Number(filterItem.value),
      },
    });
    return res.data;
  },
});

const sizeKeys = ["ALLSIZE", "XS", "S", "M", "L", "XL", "2XL", "3XL", "4XL", "5XL"];

const headers = [
  { title: "KODE", key: "Kode", width: "110px" },
  { title: "NAMA", key: "Nama", minWidth: "260px" },
  ...sizeKeys.map((k) => ({
    title: k,
    key: k,
    align: "end" as const,
    width: "62px",
  })),
  { title: "TOTAL", key: "Total", align: "end" as const, width: "80px" },
  {
    title: "NOMINAL SALES",
    key: "NominalSales",
    align: "end" as const,
    width: "130px",
  },
  {
    title: "STOK PARETO",
    key: "StokPareto",
    align: "end" as const,
    width: "100px",
  },
  { title: "STOK REAL", key: "StokReal", align: "end" as const, width: "90px" },
];

const nf = new Intl.NumberFormat("id-ID");
const qty = (v: any) => (Number(v) ? nf.format(Number(v)) : "-");

const rows = computed(() => baseBrowseRef.value?.filteredItems ?? items.value ?? []);
const total = (key: string) =>
  rows.value.reduce((s: number, r: any) => s + (Number(r[key]) || 0), 0);

watchDateRange(filterStartDate, filterEndDate, fetchData);

const handleExport = () => {
  const data = rows.value;
  if (!data.length) return toast.warning("Tidak ada data untuk diekspor.");
  const ws = XLSX.utils.json_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Pareto");
  XLSX.writeFile(
    wb,
    `Pareto_${filterStartDate.value}_sd_${filterEndDate.value}.xlsx`,
  );
};

onMounted(() => {
  if (authStore.can(MENU_ID, "view")) fetchData();
});
</script>

<template>
  <BaseBrowse
    ref="baseBrowseRef"
    title="Pareto Barang Terjual"
    :menu-id="MENU_ID"
    icon="mdi-chart-bar"
    item-value="Kode"
    search-placeholder="Cari..."
    :headers="headers"
    :items="items || []"
    :is-loading="isLoading"
    :can-export="true"
    @refresh="fetchData"
    @export="handleExport"
  >
    <template #filter-left>
      <div class="d-flex align-center flex-wrap ga-2">
        <span class="text-caption font-weight-bold text-grey-darken-1"
          >Tanggal:</span
        >
        <v-text-field
          v-model="filterStartDate"
          type="date"
          density="compact"
          variant="outlined"
          hide-details
          class="input-date bg-white"
        />
        <span class="text-caption text-grey-darken-1">sd</span>
        <v-text-field
          v-model="filterEndDate"
          type="date"
          density="compact"
          variant="outlined"
          hide-details
          class="input-date bg-white"
        />
        <v-divider vertical class="mx-2"></v-divider>
        <span class="text-caption font-weight-bold text-grey-darken-1"
          >Item:</span
        >
        <v-text-field
          v-model="filterItem"
          type="number"
          min="1"
          max="1000"
          density="compact"
          variant="outlined"
          hide-details
          class="input-item bg-white"
          @keydown.enter="fetchData"
          @blur="fetchData"
        />
      </div>
    </template>

    <template v-for="k in sizeKeys" :key="k" #[`item.${k}`]="{ value }">
      <span :class="{ 'text-grey': !Number(value) }">{{ qty(value) }}</span>
    </template>
    <template #[`item.Total`]="{ value }"
      ><b>{{ qty(value) }}</b></template
    >
    <template #[`item.NominalSales`]="{ value }">{{
      formatRupiah(value)
    }}</template>
    <template #[`item.StokPareto`]="{ value }">{{ nf.format(value) }}</template>
    <template #[`item.StokReal`]="{ value }">{{ nf.format(value) }}</template>

    <template #tfoot>
      <tfoot v-if="rows.length > 0">
        <tr class="grand-total-row">
          <td colspan="2" class="text-right font-weight-black text-primary">
            TOTAL
          </td>
          <td
            v-for="k in sizeKeys"
            :key="k"
            class="text-right font-weight-bold"
          >
            {{ qty(total(k)) }}
          </td>
          <td class="text-right font-weight-bold">{{ qty(total("Total")) }}</td>
          <td class="text-right font-weight-bold">
            {{ formatRupiah(total("NominalSales")) }}
          </td>
          <td class="text-right font-weight-bold">
            {{ nf.format(total("StokPareto")) }}
          </td>
          <td class="text-right font-weight-bold">
            {{ nf.format(total("StokReal")) }}
          </td>
        </tr>
      </tfoot>
    </template>
  </BaseBrowse>
</template>

<style scoped>
.input-date {
  max-width: 130px;
}
.input-item {
  max-width: 80px;
}
.grand-total-row td {
  background-color: #f5f5f5 !important;
  border-top: 2px solid #1976d2 !important;
  height: 32px !important;
}
</style>
