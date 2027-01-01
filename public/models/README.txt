Taruh file karakter 3D modular Anda di folder ini dengan nama:
  player.glb

Setelah file tersedia:
1. Buka src/components/lobby/playerModelLoader.ts
2. Ubah ENABLE_CUSTOM_GLB = false menjadi true
3. Jika mengganti versi model di kemudian hari, naikkan ?v=1 menjadi ?v=2 di CUSTOM_GLB_PATH
   supaya cache PWA (sw.js) otomatis mengambil file terbaru.

Nama node modular yang otomatis dikenali:
- Body_Base (warna kulit otomatis di-tint)
- Kit_Jersey (otomatis dipasang nama & nomor punggung; UV dada & punggung jangan di-mirror)
- Kit_Shorts (warna celana seragam per tim)
- Feet_Bare (tampil saat tanah merah/nyeker) & Feet_Shoes (tampil saat rumput)
- Accessory_GK_Gloves (tampil khusus kiper)
- Hair_Spiky, Hair_Afro, Hair_Wavy, Hair_Bandana (parent ke tulang Head)

Klip animasi in-place yang dikenali:
- Wajib: idle, run, kick, celebrate
- Opsional: jog, sprint, pass, slide, throw_in, gk_dive_l, gk_dive_r, disappoint