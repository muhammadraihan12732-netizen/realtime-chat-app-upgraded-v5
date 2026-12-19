import { useEffect, useRef } from "react";

/** `ref.current` bernilai true selama render pertama, lalu false. Dipakai agar stagger hanya berjalan saat halaman pertama muncul. */
export function useFirstPaint() {
  const ref = useRef(true);
  useEffect(() => {
    ref.current = false;
  }, []);
  return ref;
}
