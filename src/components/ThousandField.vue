<script setup lang="ts">
import { computed } from "vue";

// Input angka dengan pemisah ribuan (id-ID: 91.500) yang diformat saat mengetik.
// Posisi kursor dijaga, jadi mengedit di tengah angka tidak membuat kursor loncat.
const props = defineProps<{ modelValue: number | null | undefined }>();
const emit = defineEmits<{ (e: "update:modelValue", v: number): void }>();

const nf = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });
const display = computed(() =>
  props.modelValue ? nf.format(Number(props.modelValue)) : "",
);

const onInput = (e: Event) => {
  const el = e.target as HTMLInputElement;
  const caret = el.selectionStart ?? el.value.length;
  // banyaknya digit di kiri kursor sebelum diformat ulang
  const digitsLeft = el.value.slice(0, caret).replace(/\D/g, "").length;

  const digits = el.value.replace(/\D/g, "");
  const num = digits ? Number(digits) : 0;
  const formatted = digits ? nf.format(num) : "";
  el.value = formatted;

  // kembalikan kursor ke posisi digit yang sama
  let pos = 0;
  let seen = 0;
  while (pos < formatted.length && seen < digitsLeft) {
    if (/\d/.test(formatted.charAt(pos))) seen++;
    pos++;
  }
  el.setSelectionRange(pos, pos);

  emit("update:modelValue", num);
};
</script>

<template>
  <v-text-field
    :model-value="display"
    inputmode="numeric"
    @input="onInput"
    @focus="($event.target as HTMLInputElement).select()"
  />
</template>
