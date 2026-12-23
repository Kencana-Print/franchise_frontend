<script setup lang="ts">
import { ref, watch, computed } from 'vue';
import api from '@/services/api';
import { useToast } from 'vue-toastification';
import Logo from '@/assets/logo.png';

const props = defineProps<{
  modelValue: boolean;
  nomorFsk: string | null;
}>();

const emit = defineEmits(['update:modelValue']);
const toast = useToast();
const printData = ref<any>(null);
const isLoading = ref(false);

const formatRupiah = (v: any) => new Intl.NumberFormat('id-ID').format(Number(v) || 0);

/** * Menghitung Total Keseluruhan Setoran
 */
const totalDetail1 = computed(() => {
  return printData.value?.detail1?.reduce((sum: number, item: any) => sum + Number(item.nominal), 0) || 0;
});

const fetchData = async () => {
  if (!props.nomorFsk) return;
  isLoading.value = true;
  try {
    const res = await api.get(`/fsk/print/${props.nomorFsk}`);
    printData.value = res.data;
  } catch (err) {
    toast.error("Gagal memuat data cetak.");
  } finally { isLoading.value = false; }
};

// Satu CSS untuk pratinjau DAN cetak, supaya tampilannya sama persis.
const fskCss = `
  .fsk-doc { font-family: Arial, Helvetica, sans-serif; font-size: 11px; line-height: 1.35; color: #000; }
  .fsk-doc * { box-sizing: border-box; }
  .fsk-doc .head { display: flex; align-items: center; gap: 12px; }
  .fsk-doc .head img { height: 42px; width: auto; }
  .fsk-doc .head .co { flex: 1; }
  .fsk-doc .head .co .nm { font-size: 13px; font-weight: bold; text-transform: uppercase; }
  .fsk-doc .head .co .sub { font-size: 10px; color: #333; }
  .fsk-doc .head .created { font-size: 10px; color: #333; text-align: right; align-self: flex-end; }
  .fsk-doc .title { margin: 10px 0 8px; padding: 5px 0; border-top: 1.5px solid #000; border-bottom: 1.5px solid #000;
    text-align: center; font-size: 14px; font-weight: bold; letter-spacing: 1px; text-transform: uppercase; }
  .fsk-doc .meta { display: flex; gap: 40px; margin-bottom: 8px; }
  .fsk-doc .meta .row { display: flex; }
  .fsk-doc .meta .lbl { width: 90px; }
  .fsk-doc .meta .val { font-weight: bold; }
  .fsk-doc table.grid { width: 100%; border-collapse: collapse; table-layout: fixed; }
  .fsk-doc table.grid th, .fsk-doc table.grid td { border: 1px solid #000; padding: 4px 6px; overflow: hidden; }
  .fsk-doc table.grid th { background: #e8e8e8; font-weight: bold; text-transform: uppercase; font-size: 10px; text-align: center;
    -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .fsk-doc table.grid thead { display: table-header-group; }
  .fsk-doc table.grid tr { break-inside: avoid; page-break-inside: avoid; }
  .fsk-doc table.grid tfoot td { background: #f2f2f2; font-weight: bold; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .fsk-doc .c { text-align: center; }
  .fsk-doc .r { text-align: right; }
  .fsk-doc .up { text-transform: uppercase; }
  .fsk-doc .bottom { display: flex; justify-content: space-between; align-items: flex-start; margin-top: 16px;
    break-inside: avoid; page-break-inside: avoid; }
  .fsk-doc table.sum { width: 300px; border-collapse: collapse; }
  .fsk-doc table.sum td { border: 1px solid #000; padding: 4px 8px; }
  .fsk-doc table.sum tr.tot td { background: #f2f2f2; font-weight: bold; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .fsk-doc .sigs { display: flex; gap: 28px; }
  .fsk-doc .sig { width: 150px; text-align: center; }
  .fsk-doc .sig .sp { height: 48px; }
  .fsk-doc .sig .nm { border-top: 1px solid #000; padding-top: 3px; font-weight: bold; min-height: 16px; }
  .fsk-doc .sig .role { font-size: 9px; color: #333; }
`;

const triggerPrint = () => {
  const content = document.getElementById("fsk-print-area");
  if (!content) return;
  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed"; iframe.style.width = "0"; iframe.style.height = "0"; iframe.style.border = "0";
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!doc) return;

  doc.open();
  doc.write(`
    <html>
      <head>
        <style>
          @page { size: A4 landscape; margin: 10mm; }
          html, body { margin: 0; padding: 0; }
          ${fskCss}
        </style>
      </head>
      <body>${content.innerHTML}</body>
    </html>
  `);
  doc.close();

  iframe.onload = () => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => document.body.removeChild(iframe), 1000);
  };
};

watch(() => props.modelValue, (v) => { if (v) fetchData(); });
</script>

<template>
  <v-dialog :model-value="modelValue" max-width="1100px" persistent>
    <v-card rounded="lg">
      <v-toolbar color="blue-grey-darken-4" density="compact">
        <v-toolbar-title class="text-body-2 font-weight-bold">Pratinjau Cetak FSK</v-toolbar-title>
        <v-spacer></v-spacer>
        <v-btn icon="mdi-close" @click="$emit('update:modelValue', false)" variant="text" density="compact"></v-btn>
      </v-toolbar>

      <v-card-text class="pa-4 bg-grey-lighten-3 overflow-y-auto" style="max-height: 85vh;">
        <v-progress-circular v-if="isLoading" indeterminate color="primary" class="d-block mx-auto my-6"></v-progress-circular>
        <component :is="'style'">{{ fskCss }}</component>

        <div v-if="printData && !isLoading" id="fsk-print-area" class="fsk-doc bg-white elevation-2 mx-auto" style="width: 1000px; padding: 28px 32px;">

          <div class="head">
            <img :src="Logo" alt="Logo" />
            <div class="co">
              <div class="nm">{{ printData.perusahaan.perush_nama }}</div>
              <div class="sub">{{ printData.perusahaan.perush_alamat }}</div>
              <div class="sub">WA: {{ printData.perusahaan.perush_telp }}</div>
            </div>
            <div class="created">Dibuat: {{ printData.header.created_at }}</div>
          </div>

          <div class="title">Form Setoran Kasir</div>

          <div class="meta">
            <div class="row"><span class="lbl">Nomor Setoran</span><span>:&nbsp;</span><span class="val">{{ printData.header.fsk_nomor }}</span></div>
            <div class="row"><span class="lbl">Tanggal Setor</span><span>:&nbsp;</span><span class="val">{{ printData.header.fsk_tanggal }}</span></div>
          </div>

          <table class="grid">
            <colgroup>
              <col style="width: 38px" />
              <col style="width: 90px" />
              <col style="width: 105px" />
              <col style="width: 80px" />
              <col />
              <col style="width: 150px" />
              <col style="width: 120px" />
            </colgroup>
            <thead>
              <tr>
                <th>No</th>
                <th>Jenis</th>
                <th>Tgl Transfer</th>
                <th>KdCus</th>
                <th>Nama Customer</th>
                <th>Invoice</th>
                <th>Nominal</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(d, i) in printData.detail1" :key="i">
                <td class="c">{{ Number(i) + 1 }}</td>
                <td>{{ d.jenis }}</td>
                <td class="c">{{ d.tgl_trf || '' }}</td>
                <td class="c">{{ d.kdcus }}</td>
                <td>{{ d.nmcus }}</td>
                <td>{{ d.inv }}</td>
                <td class="r">{{ formatRupiah(d.nominal) }}</td>
              </tr>
            </tbody>
            <tfoot>
              <tr>
                <td colspan="6" class="r">TOTAL SETORAN</td>
                <td class="r">{{ formatRupiah(totalDetail1) }}</td>
              </tr>
            </tfoot>
          </table>

          <div class="bottom">
            <table class="sum">
              <tr class="tot">
                <td>Total Setoran</td>
                <td class="r" style="width: 110px">{{ formatRupiah(totalDetail1) }}</td>
              </tr>
              <tr v-for="r in printData.detail2" :key="r.jenis">
                <td class="up">{{ r.jenis }}</td>
                <td class="r">{{ formatRupiah(r.nominal) }}</td>
              </tr>
            </table>

            <div class="sigs">
              <div class="sig">
                <div>Kasir,</div>
                <div class="sp"></div>
                <div class="nm">{{ printData.header.fsk_kasir }}</div>
                <div class="role">Sales Counter</div>
              </div>
              <div class="sig">
                <div>Mengetahui,</div>
                <div class="sp"></div>
                <div class="nm">&nbsp;</div>
                <div class="role">Ka. TOKO</div>
              </div>
              <div class="sig">
                <div>Diterima,</div>
                <div class="sp"></div>
                <div class="nm">&nbsp;</div>
                <div class="role">Finance</div>
              </div>
            </div>
          </div>

        </div>
      </v-card-text>

      <v-divider></v-divider>
      <v-card-actions class="pa-4 bg-white">
        <v-spacer></v-spacer>
        <v-btn color="primary" variant="elevated" prepend-icon="mdi-printer" @click="triggerPrint"
          :disabled="!printData">
          Cetak Laporan
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
