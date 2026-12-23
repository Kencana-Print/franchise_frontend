<script setup lang="ts">
import {
  ref,
  computed,
  toRaw,
  watch,
  onActivated,
  onDeactivated,
  onBeforeUnmount,
} from "vue";
import { useRouter } from "vue-router";
import { format } from "date-fns";
import { useToast } from "vue-toastification";
import { useTabsStore } from "@/stores/tabsStore";
import PageLayout from "@/components/PageLayout.vue";

// 1. Definisikan Props
const props = withDefaults(
  defineProps<{
    title: string;
    menuId: string;
    icon?: string;
    headers: any[];
    items: any[];
    isLoading?: boolean;
    searchPlaceholder?: string;
    itemValue?: string;
    canInsert?: boolean;
    canEdit?: boolean;
    canDelete?: boolean;
    canExport?: boolean;
    selectStrategy?: "single" | "page" | "all";
    rowPropsFn?: (data: any) => any;
    showExpand?: boolean;
    expanded?: any[];
    selected?: any[];
    loadingDetails?: Set<string>;
    fixedLayout?: boolean;
    /** Nama dasar file Excel hasil Export (default: judul browse) */
    exportName?: string;
  }>(),
  {
    icon: "mdi-table",
    isLoading: false,
    searchPlaceholder: "Cari data...",
    itemValue: "Kode",
    canInsert: false,
    canEdit: false,
    canDelete: false,
    canExport: false,
    selectStrategy: "single",
    selected: () => [],
    showExpand: false,
    expanded: () => [],
    loadingDetails: () => new Set<string>(),
    fixedLayout: true,
  },
);

// 2. Definisikan Emits
const emit = defineEmits([
  "refresh",
  "add",
  "edit",
  "delete",
  "row-click",
  "update:expanded",
  "update:selected",
]);

// 3. State Internal
const search = ref("");
const internalSelected = computed({
  get: () => props.selected || [],
  set: (val) => emit("update:selected", val),
});

const finalHeaders = computed(() => {
  if (!props.showExpand) return props.headers;

  return [
    {
      title: "",
      key: "data-table-expand",
      width: "48px",
      sortable: false,
    },
    ...props.headers,
  ];
});

const isSingleSelected = computed(() => internalSelected.value.length === 1);

// Bandingkan baris berdasarkan identitas objek, BUKAN field kunci.
// Membandingkan itemValue (default "Kode") bikin semua baris ikut terblok
// bila field itu tidak ada (undefined === undefined) atau nilainya tidak unik.
const isSameRow = (a: any, b: any) => toRaw(a) === toRaw(b);

// 4. Logika Klik Baris
const handleRowClick = (event: PointerEvent, { item }: { item: any }) => {
  const raw = item?.raw || item;

  if (props.selectStrategy === "single") {
    if (
      internalSelected.value.length > 0 &&
      isSameRow(internalSelected.value[0], raw)
    ) {
      internalSelected.value = [];
    } else {
      internalSelected.value = [raw];
    }
  }

  emit("row-click", raw);
};

// 5. Highlight Warna Baris
const resolvedRowProps = (data: any) => {
  let customProps: any = {};
  if (props.rowPropsFn) customProps = props.rowPropsFn(data);

  const raw = data.item?.raw || data.item;
  const isSelected = internalSelected.value.some((s) => isSameRow(s, raw));

  const baseClass = Array.isArray(customProps.class)
    ? customProps.class.join(" ")
    : customProps.class || "";
  const classes = isSelected
    ? `${baseClass} v-data-table__selected`.trim()
    : baseClass;

  return {
    ...customProps,
    class: classes,
    style: "cursor: pointer; " + (customProps.style || ""),
  };
};

const clearSelection = () => {
  internalSelected.value = [];
};

// 6. Filter Kolom (dropdown checklist ala Excel) ─────────────────────────
// Yang disimpan adalah nilai yang DISEMBUNYIKAN (bukan yang diizinkan),
// supaya nilai baru hasil refresh/edit otomatis tampil dan tidak "hilang".
const hiddenVals = ref<Record<string, Set<string>>>({});
const activeFilterCol = ref<string | null>(null);
const filterDropdownStyle = ref<Record<string, string>>({});
const colFilterSearch = ref<Record<string, string>>({});

const isDataCol = (key?: string | null) => !!key && key !== "data-table-expand";

const uniqueValuesPerCol = computed(() => {
  const result: Record<string, string[]> = {};
  for (const h of props.headers) {
    const key = h.key;
    if (!isDataCol(key)) continue;
    const vals = new Set<string>();
    for (const item of props.items) vals.add(String(item[key] ?? ""));
    result[key] = Array.from(vals).sort((a, b) =>
      a.localeCompare(b, "id", { numeric: true }),
    );
  }
  return result;
});
const uniqueSetPerCol = computed(() => {
  const result: Record<string, Set<string>> = {};
  for (const [k, v] of Object.entries(uniqueValuesPerCol.value))
    result[k] = new Set(v);
  return result;
});

const filteredUniqueVals = (key: string) => {
  const s = (colFilterSearch.value[key] ?? "").toLowerCase();
  const all = uniqueValuesPerCol.value[key] ?? [];
  return s ? all.filter((v) => v.toLowerCase().includes(s)) : all;
};
// Filter dianggap aktif hanya bila ada nilai tersembunyi yang masih ada di data
const colHasFilter = (key: string) => {
  const hidden = hiddenVals.value[key];
  const uniq = uniqueSetPerCol.value[key];
  if (!hidden || !uniq) return false;
  for (const v of hidden) if (uniq.has(v)) return true;
  return false;
};
const activeFilterCount = computed(
  () => Object.keys(hiddenVals.value).filter((k) => colHasFilter(k)).length,
);
const setHidden = (key: string, set: Set<string>) => {
  hiddenVals.value = { ...hiddenVals.value, [key]: set };
};
const toggleColFilter = (key: string, val: string) => {
  const s = new Set(hiddenVals.value[key] ?? []);
  s.has(val) ? s.delete(val) : s.add(val);
  setHidden(key, s);
};
const selectAllCol = (key: string) => setHidden(key, new Set());
const hideAllCol = (key: string) =>
  setHidden(key, new Set(uniqueValuesPerCol.value[key] ?? []));
const selectOnly = (key: string, keep: string[]) => {
  const keepSet = new Set(keep);
  setHidden(
    key,
    new Set((uniqueValuesPerCol.value[key] ?? []).filter((v) => !keepSet.has(v))),
  );
};
const selectOnlySearch = (key: string) => selectOnly(key, filteredUniqueVals(key));
const selectOnlyThis = (key: string, val: string) => selectOnly(key, [val]);
const resetAllFilters = () => {
  hiddenVals.value = {};
  colFilterSearch.value = {};
};
const openColFilter = (key: string, event: MouseEvent) => {
  if (activeFilterCol.value === key) {
    activeFilterCol.value = null;
    return;
  }
  const th = (event.currentTarget as HTMLElement).closest("th");
  if (th) {
    const rect = th.getBoundingClientRect();
    // jaga agar dropdown (lebar ±260px) tidak keluar dari layar kanan
    const left = Math.max(4, Math.min(rect.left, window.innerWidth - 270));
    filterDropdownStyle.value = {
      position: "fixed",
      top: `${rect.bottom + 2}px`,
      left: `${left}px`,
      zIndex: "9999",
    };
  }
  activeFilterCol.value = key;
  if (colFilterSearch.value[key] === undefined) colFilterSearch.value[key] = "";
};
const closeColFilter = () => {
  activeFilterCol.value = null;
};
const onDocMouseDown = (e: MouseEvent) => {
  if (!activeFilterCol.value) return;
  const t = e.target as HTMLElement;
  if (!t.closest(".bb-filter-dropdown") && !t.closest(".bb-filter-btn"))
    closeColFilter();
};
// Listener hanya aktif saat tab ini terlihat (halaman disimpan <keep-alive> saat pindah tab)
onActivated(() => document.addEventListener("mousedown", onDocMouseDown));
onDeactivated(() => document.removeEventListener("mousedown", onDocMouseDown));
onBeforeUnmount(() =>
  document.removeEventListener("mousedown", onDocMouseDown),
);

// Tombol Tutup: menutup tab menu ini lalu pindah ke tab tetangganya (Dashboard bila tak ada)
const router = useRouter();
const tabsStore = useTabsStore();
const closeThisTab = () => {
  const next = tabsStore.close(tabsStore.activeKey);
  router.push(next?.fullPath ?? "/");
};

const filteredItems = computed(() => {
  let result = props.items;
  for (const [key, hidden] of Object.entries(hiddenVals.value)) {
    if (!hidden || hidden.size === 0) continue;
    result = result.filter((item) => !hidden.has(String(item[key] ?? "")));
  }
  return result;
});
// Baris terpilih yang tersaring keluar tidak boleh tetap jadi target Ubah/Hapus
watch(filteredItems, (list) => {
  if (internalSelected.value.length === 0) return;
  const visible = new Set(list.map((i) => toRaw(i)));
  if (!internalSelected.value.every((s) => visible.has(toRaw(s))))
    internalSelected.value = [];
});

// 6b. Export Excel ───────────────────────────────────────────────────────
// Kolom = kolom yang tampil di browse (judul header yang sama), baris = baris yang tampil:
// sudah melewati filter kolom + kotak pencarian, dengan urutan sortir yang sedang aktif.
const toast = useToast();
const sortBy = ref<{ key: string; order?: "asc" | "desc" | boolean }[]>([]);

const exportColumns = computed(() =>
  props.headers.filter(
    (h: any) => isDataCol(h.key) && h.key !== "actions" && h.title,
  ),
);

const exportRows = computed(() => {
  let rows = filteredItems.value;
  const term = search.value.trim().toLowerCase();
  if (term) {
    rows = rows.filter((item: any) =>
      exportColumns.value.some((h: any) =>
        String(item[h.key] ?? "")
          .toLowerCase()
          .includes(term),
      ),
    );
  }
  const sort = sortBy.value[0];
  if (sort?.key) {
    const dir = sort.order === "desc" ? -1 : 1;
    const num = (v: any) =>
      v !== "" && v !== null && v !== undefined && !isNaN(Number(v));
    rows = [...rows].sort((a: any, b: any) => {
      const x = a[sort.key];
      const y = b[sort.key];
      if (num(x) && num(y)) return (Number(x) - Number(y)) * dir;
      return (
        String(x ?? "").localeCompare(String(y ?? ""), "id", { numeric: true }) *
        dir
      );
    });
  }
  return rows;
});

const exportValue = (h: any, raw: any) => {
  if (raw === null || raw === undefined) return "";
  if (typeof raw === "number") return raw;
  if (typeof raw === "boolean") return raw ? "YA" : "TIDAK";
  const str = String(raw);
  // Tanggal ISO: "...Z" = kolom DATE dari server (tanpa jam); tanpa Z = tanggal+jam lokal
  if (/^\d{4}-\d{2}-\d{2}T/.test(str)) {
    const d = new Date(str);
    if (!isNaN(d.getTime())) {
      return str.endsWith("Z") || /T00:00:00/.test(str)
        ? format(d, "dd/MM/yyyy")
        : format(d, "dd/MM/yyyy HH:mm");
    }
  }
  // Kolom angka (rata kanan) dari DECIMAL MySQL datang sebagai string → jadikan angka
  if (h.align === "end" && /^-?\d+(\.\d+)?$/.test(str)) return Number(str);
  return str;
};

const exportExcel = async (fileName?: string) => {
  const cols = exportColumns.value;
  const rows = exportRows.value;
  if (rows.length === 0) {
    toast.warning("Tidak ada data untuk diekspor.");
    return;
  }
  const aoa: any[][] = [
    cols.map((h: any) => String(h.title)),
    ...rows.map((item: any) => cols.map((h: any) => exportValue(h, item[h.key]))),
  ];
  const XLSX = await import("xlsx");
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws["!cols"] = cols.map((_: any, ci: number) => ({
    wch: Math.min(
      45,
      Math.max(...aoa.map((r) => String(r[ci] ?? "").length), 8) + 2,
    ),
  }));
  const wb = XLSX.utils.book_new();
  const label = fileName ?? props.exportName ?? props.title;
  XLSX.utils.book_append_sheet(
    wb,
    ws,
    label.replace(/[\\/?*[\]:]/g, " ").slice(0, 31) || "Data",
  );
  const base = label.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "_");
  XLSX.writeFile(wb, `${base}_${format(new Date(), "yyyyMMdd_HHmm")}.xlsx`);
};

// 7. Ubah Lebar Kolom (drag) ──────────────────────────────────────────────
const colWidths = ref<Record<string, number>>({});
let resizeCleanup: (() => void) | null = null;
const onResizeStart = (key: string, e: MouseEvent) => {
  e.preventDefault();
  e.stopPropagation();
  const th = (e.currentTarget as HTMLElement).closest("th") as HTMLElement;
  const startW = th ? th.getBoundingClientRect().width : (colWidths.value[key] ?? 80);
  const startX = e.clientX;
  const onMove = (ev: MouseEvent) => {
    colWidths.value = {
      ...colWidths.value,
      [key]: Math.max(40, startW + ev.clientX - startX),
    };
  };
  const onUp = () => resizeCleanup?.();
  resizeCleanup = () => {
    window.removeEventListener("mousemove", onMove);
    window.removeEventListener("mouseup", onUp);
    document.body.style.cursor = "";
    document.body.style.userSelect = "";
    resizeCleanup = null;
  };
  document.body.style.cursor = "col-resize";
  document.body.style.userSelect = "none";
  window.addEventListener("mousemove", onMove);
  window.addEventListener("mouseup", onUp);
};
onBeforeUnmount(() => resizeCleanup?.());

const colStyle = (col: any) => {
  const w = colWidths.value[col.key];
  if (w) return { width: `${w}px`, minWidth: `${w}px`, maxWidth: `${w}px` };
  // Pada table-layout: fixed, min-width pada sel diabaikan sehingga kolom yang hanya punya
  // minWidth menyusut jadi 0px. Jadikan minWidth sebagai lebar awal; kolom tanpa lebar sama
  // sekali diberi lebar dasar agar tidak hilang.
  if (col.width || col.minWidth) {
    const w = col.width ?? col.minWidth;
    return { width: w, minWidth: col.minWidth ?? w };
  }
  return col.key === "data-table-expand" ? {} : { width: "120px", minWidth: "120px" };
};
const alignJustify = (align?: string) =>
  align === "center" ? "center" : align === "end" ? "flex-end" : "flex-start";

const tableLayout = computed(() => (props.fixedLayout ? "fixed" : "auto"));
const tdMaxWidth = computed(() => (props.fixedLayout ? "0" : "none"));

defineExpose({ clearSelection, search, filteredItems, exportExcel, exportRows });
</script>

<template>
  <PageLayout :title="title" :menu-id="menuId" :icon="icon">
    <template #header-actions>
      <v-btn
        v-if="canInsert"
        size="small"
        color="primary"
        prepend-icon="mdi-plus"
        @click="emit('add')"
        >Baru</v-btn
      >
      <v-btn
        v-if="canEdit"
        size="small"
        prepend-icon="mdi-pencil"
        :disabled="!isSingleSelected"
        @click="emit('edit', internalSelected[0])"
        >Ubah</v-btn
      >
      <v-btn
        v-if="canDelete"
        size="small"
        color="error"
        prepend-icon="mdi-delete"
        :disabled="!isSingleSelected"
        @click="emit('delete', internalSelected[0])"
        >Hapus</v-btn
      >
      <v-btn
        v-if="canExport"
        size="small"
        color="green"
        prepend-icon="mdi-file-excel"
        @click="exportExcel()"
        >Export</v-btn
      >
      <slot name="extra-actions" :selected="internalSelected"></slot>
      <v-btn
        size="small"
        variant="text"
        prepend-icon="mdi-close"
        @click="closeThisTab"
        >Tutup</v-btn
      >
    </template>

    <div class="browse-content">
      <div
        class="filter-section d-flex align-center bg-grey-lighten-4 pa-2 rounded mb-3 border ga-3"
      >
        <slot name="filter-left"></slot>
        <slot name="filter-right-prepend"></slot>
        <v-text-field
          v-model="search"
          :placeholder="searchPlaceholder"
          density="compact"
          variant="outlined"
          hide-details
          prepend-inner-icon="mdi-magnify"
          style="width: 300px; flex: none"
          class="bg-white"
        />
        <v-btn
          @click="emit('refresh')"
          color="primary"
          icon="mdi-refresh"
          variant="text"
          :loading="isLoading"
          size="small"
        ></v-btn>
        <v-btn
          v-if="activeFilterCount > 0"
          size="small"
          color="warning"
          variant="tonal"
          prepend-icon="mdi-filter-off"
          @click="resetAllFilters"
          >Reset Filter ({{ activeFilterCount }})</v-btn
        >

        <v-spacer></v-spacer>

        <slot name="filter-right"></slot>
      </div>

      <div class="table-container">
        <v-data-table
          v-model="internalSelected"
          :headers="finalHeaders"
          :items="filteredItems"
          :search="search"
          :loading="isLoading"
          :item-value="itemValue"
          :select-strategy="selectStrategy"
          :expanded="expanded"
          @update:expanded="emit('update:expanded', $event)"
          return-object
          density="compact"
          fixed-header
          class="desktop-table fill-height-table colored-header zebra-table"
          :row-props="resolvedRowProps"
          @click:row="handleRowClick"
          v-model:sort-by="sortBy"
          :items-per-page="50"
        >
          <!-- Header kustom: sort + tombol filter kolom + handle ubah lebar -->
          <template #headers="{ columns, isSorted, getSortIcon, toggleSort }">
            <tr>
              <th
                v-for="col in columns"
                :key="String(col.key ?? col.title ?? '')"
                :style="colStyle(col)"
                :class="['bb-th', col.align ? `text-${col.align}` : '']"
              >
                <div
                  class="bb-th-inner"
                  :style="{ justifyContent: alignJustify(col.align) }"
                >
                  <span
                    class="bb-th-title"
                    :class="{ sortable: col.sortable !== false }"
                    @click="col.sortable !== false && toggleSort(col)"
                  >
                    {{ col.title }}
                    <v-icon
                      v-if="isSorted(col)"
                      size="12"
                      :icon="
                        getSortIcon(col) === '$sortAsc'
                          ? 'mdi-arrow-up'
                          : 'mdi-arrow-down'
                      "
                    />
                  </span>
                  <button
                    v-if="isDataCol(col.key)"
                    type="button"
                    class="bb-filter-btn"
                    :class="{ active: colHasFilter(col.key!) }"
                    :title="`Filter ${col.title}`"
                    @click.stop="openColFilter(col.key!, $event)"
                  >
                    <v-icon
                      size="11"
                      :icon="
                        colHasFilter(col.key!) ? 'mdi-filter' : 'mdi-filter-outline'
                      "
                    />
                  </button>
                </div>
                <div
                  v-if="isDataCol(col.key)"
                  class="bb-resize-handle"
                  @mousedown.stop="onResizeStart(col.key!, $event)"
                  @click.stop
                />
              </th>
            </tr>
          </template>

          <template
            v-for="slotName in Object.keys($slots).filter(
              (k) =>
                ![
                  'extra-actions',
                  'filter-left',
                  'filter-right-prepend',
                  'detail',
                ].includes(k),
            )"
            v-slot:[slotName]="slotProps"
          >
            <slot :name="slotName" v-bind="slotProps"></slot>
          </template>

          <template v-slot:loading>
            <v-skeleton-loader type="table-row@10"></v-skeleton-loader>
          </template>

          <template v-slot:no-data>
            <div class="text-center pa-6 text-grey font-weight-medium">
              <v-icon size="48" class="mb-2 opacity-50"
                >mdi-database-remove</v-icon
              >
              <div>Tidak ada data tersedia.</div>
            </div>
          </template>

          <template #expanded-row="{ columns, item }">
            <tr>
              <td :colspan="columns.length" class="expanded-detail-cell">
                <div class="detail-container w-100">
                  <div class="detail-table-wrapper elevation-1 w-100">
                    <slot name="detail" :item="item.raw || item"></slot>
                  </div>
                </div>
              </td>
            </tr>
          </template>
        </v-data-table>
      </div>
    </div>
  </PageLayout>

  <Teleport to="body">
    <div
      v-if="activeFilterCol"
      class="bb-filter-dropdown"
      :style="filterDropdownStyle"
    >
      <div class="bbf-search">
        <input
          v-model="colFilterSearch[activeFilterCol]"
          type="text"
          placeholder="Cari..."
          class="bbf-search-input"
        />
      </div>
      <div class="bbf-actions">
        <template v-if="colFilterSearch[activeFilterCol]">
          <button
            type="button"
            class="bbf-action-btn bbf-ok"
            @click="selectOnlySearch(activeFilterCol)"
          >
            Pilih Hasil Cari Saja
          </button>
        </template>
        <template v-else>
          <button
            type="button"
            class="bbf-action-btn"
            @click="selectAllCol(activeFilterCol)"
          >
            Pilih Semua
          </button>
        </template>
        <span class="bbf-sep">|</span>
        <button
          type="button"
          class="bbf-action-btn bbf-err"
          @click="hideAllCol(activeFilterCol)"
        >
          Kosongkan
        </button>
      </div>
      <div class="bbf-divider" />
      <div class="bbf-list">
        <div
          v-for="val in filteredUniqueVals(activeFilterCol)"
          :key="val"
          class="bbf-item"
        >
          <label class="bbf-item-lbl">
            <input
              type="checkbox"
              :checked="!hiddenVals[activeFilterCol]?.has(val)"
              @change="toggleColFilter(activeFilterCol, val)"
            />
            <span class="bbf-val" :title="val">{{
              val === "" ? "(Kosong)" : val
            }}</span>
          </label>
          <button
            type="button"
            class="bbf-only-btn"
            title="Pilih hanya item ini"
            @click="selectOnlyThis(activeFilterCol, val)"
          >
            Hanya
          </button>
        </div>
        <div
          v-if="filteredUniqueVals(activeFilterCol).length === 0"
          class="bbf-empty"
        >
          Tidak ada hasil
        </div>
      </div>
      <div class="bbf-footer">
        <button type="button" class="bbf-done-btn" @click="closeColFilter">
          OK
        </button>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.browse-content :deep(*) {
  font-size: 11px !important;
}
.browse-content {
  display: flex;
  flex-direction: column;
  height: 100%; /* mengisi area konten PageLayout (bukan 100vh - angka tetap) */
  min-height: 0;
}
.table-container {
  flex-grow: 1;
  overflow: hidden;
  border: 1px solid #e0e0e0;
  border-radius: 4px;
}
.colored-header :deep(thead th) {
  background-color: #1976d2 !important;
  color: white !important;
  font-weight: bold !important;
  text-transform: uppercase;
  height: 36px !important;
}
/* Cegah blok teks bawaan browser saat klik cepat/double-click/shift-click pada baris */
.desktop-table :deep(tbody tr) {
  user-select: none;
}
.desktop-table :deep(tbody tr:hover) {
  background-color: #f5f5f5 !important;
}
.zebra-table :deep(tbody tr:nth-of-type(odd)) {
  background-color: #fcfcfc !important;
}
/* Baris terpilih: biru langit muda. Selector sengaja lebih spesifik
   agar menang atas hover & zebra (sebelumnya kalah sehingga tidak terlihat). */
.desktop-table :deep(tbody tr.v-data-table__selected),
.desktop-table :deep(tbody tr.v-data-table__selected:hover),
.zebra-table :deep(tbody tr.v-data-table__selected:nth-of-type(odd)) {
  background-color: #b3e5fc !important;
}
/* Warna HANYA di <tr>, <td> transparan & tanpa transisi. Vuetify memberi td
   transisi background 0.28s; bila td ikut diwarnai, baris lama memudar pelan
   saat baris baru dipilih sehingga terlihat 2-3 baris biru sekaligus. */
.desktop-table :deep(tbody td) {
  background-color: transparent !important;
  transition: none !important;
}
.desktop-table {
  height: 100%;
}

/* Layout tetap agar lebar kolom hasil drag benar-benar dipatuhi */
.desktop-table :deep(table) {
  table-layout: v-bind(tableLayout) !important;
  width: 100% !important;
}
.desktop-table :deep(tbody td:not(.expanded-detail-cell)) {
  max-width: v-bind(tdMaxWidth) !important;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Header kustom */
.bb-th {
  position: relative;
  overflow: visible !important;
  padding: 0 8px !important;
  user-select: none;
  white-space: nowrap;
}
.bb-th-inner {
  display: flex;
  align-items: center;
  gap: 4px;
  width: 100%;
  padding-right: 6px;
}
.bb-th-title {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.bb-th-title.sortable {
  cursor: pointer;
}
.bb-filter-btn {
  flex-shrink: 0;
  width: 16px;
  height: 16px;
  border: 1px solid rgba(255, 255, 255, 0.4);
  border-radius: 3px;
  background: transparent;
  color: rgba(255, 255, 255, 0.85);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
}
.bb-filter-btn:hover {
  background: rgba(255, 255, 255, 0.2);
}
.bb-filter-btn.active {
  background: #ffd54f;
  border-color: #ffd54f;
  color: #1a1a1a;
}
.bb-resize-handle {
  position: absolute;
  right: 0;
  top: 0;
  width: 5px;
  height: 100%;
  cursor: col-resize;
  z-index: 10;
  border-right: 2px solid rgba(255, 255, 255, 0.25);
}
.bb-resize-handle:hover,
.bb-resize-handle:active {
  border-right-color: rgba(255, 255, 255, 0.9);
}
.desktop-table :deep(.v-table__wrapper) {
  height: 100%;
  overflow-y: auto;
}
.filter-section {
  display: flex;
  align-items: center;
  gap: 12px;
  overflow-x: auto;
  white-space: nowrap;
}
.filter-section :deep(.v-text-field) {
  flex: none !important;
}

/* KUNCI RATA KIRI: Hilangkan padding yang bikin miring dan paksa w-100 */
.expanded-detail-cell {
  padding: 0 !important;
  background-color: #f8f9fa;
  /* Pastikan cell-nya tidak membatasi elemen sticky di dalamnya */
  position: relative;
}
.expanded-detail-cell {
  white-space: normal;
}
.detail-container {
  /* Trik "Retailku": Bikin container sticky ke kiri */
  position: sticky !important;
  left: 0;
  z-index: 2;

  display: flex;
  justify-content: flex-start;
  align-items: flex-start;

  padding: 12px;
  /* Sesuaikan lebar table-nya agar tidak bablas,
     gunakan fit-content atau max-width sesuai kebutuhan */
  width: fit-content;
  min-width: 100%;
  box-sizing: border-box;
}
.detail-table-wrapper {
  border: 1px solid #ddd;
  border-radius: 4px;
  overflow: hidden;
  background-color: white;

  /* Supaya tidak terlalu lebar di layar besar */
  width: 100%;
  max-width: 1000px;
}
</style>

<style>
/* Dropdown filter kolom (di-teleport ke body, jadi tidak scoped) */
.bb-filter-dropdown {
  background: #fff;
  border: 1px solid #d0d0d0;
  border-radius: 6px;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.18);
  width: 260px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  font-size: 12px;
  color: #212121;
}
.bbf-search { padding: 8px 8px 4px; }
.bbf-search-input {
  width: 100%;
  height: 28px;
  border: 1px solid #ccc;
  border-radius: 4px;
  padding: 0 8px;
  font-size: 12px;
  outline: none;
  box-sizing: border-box;
}
.bbf-search-input:focus { border-color: #1976d2; }
.bbf-actions { display: flex; align-items: center; gap: 4px; padding: 4px 8px; }
.bbf-action-btn {
  background: none; border: none; font-size: 11px;
  color: #1976d2; cursor: pointer; padding: 2px 0;
}
.bbf-action-btn:hover { text-decoration: underline; }
.bbf-action-btn.bbf-err { color: #c62828; }
.bbf-action-btn.bbf-ok { color: #2e7d32; font-weight: 700; }
.bbf-sep { color: #bbb; font-size: 11px; }
.bbf-divider { height: 1px; background: #e0e0e0; }
.bbf-list { max-height: 240px; overflow-y: auto; padding: 4px 0; }
.bbf-item {
  display: flex; align-items: center; justify-content: space-between;
  padding: 3px 8px;
}
.bbf-item:hover { background: #e3f2fd; }
.bbf-item-lbl { display: flex; align-items: center; gap: 6px; flex: 1; min-width: 0; cursor: pointer; }
.bbf-item-lbl input[type="checkbox"] { width: 13px; height: 13px; accent-color: #1976d2; flex-shrink: 0; }
.bbf-val { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bbf-only-btn {
  display: none; background: #e3f2fd; color: #1976d2; border: 1px solid #bbdefb;
  border-radius: 3px; font-size: 10px; font-weight: 600; padding: 1px 6px;
  cursor: pointer; margin-left: 6px; flex-shrink: 0;
}
.bbf-item:hover .bbf-only-btn { display: inline-block; }
.bbf-only-btn:hover { background: #1976d2; color: #fff; }
.bbf-empty { padding: 8px 10px; font-size: 11px; color: #999; text-align: center; }
.bbf-footer { padding: 6px 8px; border-top: 1px solid #e0e0e0; display: flex; justify-content: flex-end; }
.bbf-done-btn {
  background: #1976d2; color: #fff; border: none; border-radius: 4px;
  padding: 4px 16px; font-size: 12px; font-weight: 600; cursor: pointer;
}
.bbf-done-btn:hover { opacity: 0.88; }
</style>
