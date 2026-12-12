import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { PrismaClient } from '@prisma/client';

const PORT = 5055;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const DATABASE_URL = process.env.DATABASE_URL || 'postgresql://uptbahasa:rahasia123@localhost:5432/upt_bahasa_db';

const prisma = new PrismaClient({
  datasources: { db: { url: DATABASE_URL } },
});

let serverProc = null;
const tokens = {};
const users = {};
const createdIds = {
  idKelas: null,
  idPertemuan: null,
  idPendaftaranPelatihan: null,
  idTagihan: null,
  idSesiToefl: null,
  idPendaftaranToefl: null,
  idTagihanToefl: null,
  idSertifikat: null,
  idSesiOverride: null,
  idOverride: null,
  idPesananTerjemahan: null,
  idTagihanTerjemahan: null,
  idJobOrder: null,
  idPengumuman: null,
  idKomentar: null,
  idKegiatan: null,
  idTempUser: null,
  idMateri: null,
  idKelasPlot: null,
  idSesiPindahAsal: null,
  idSesiPindahTujuan: null,
  idTagihanPindah: null,
  idPendaftaranPindah: null,
  idPembayaranPindah: null,
  idPengajuanPindah: null,
  uploadedFiles: [],
};

async function apiFetch(path, { method = 'GET', token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function apiUpload(urlPath, { method = 'POST', token, fieldName, fileName, mimeType, buffer, fields = {} }) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    form.append(k, String(v));
  }
  form.append(fieldName, new Blob([buffer], { type: mimeType }), fileName);
  const res = await fetch(`${BASE_URL}${urlPath}`, { method, headers, body: form });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function waitForHealth() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`${BASE_URL}/api/health`);
      if (res.ok) return;
    } catch {
      // server masih booting
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Backend server gagal menyala pada port 5055');
}

before(async () => {
  await prisma.$connect();

  serverProc = spawn(process.execPath, ['src/index.js'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      PORT: String(PORT),
      DATABASE_URL,
      NODE_ENV: 'test',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  await waitForHealth();
});

after(async () => {
  try {
    // Cleanup Forum Kelas
    if (createdIds.idKomentar) {
      await prisma.komentar_pengumuman.deleteMany({ where: { id_komentar: createdIds.idKomentar } });
    }
    if (createdIds.idPengumuman) {
      await prisma.pengumuman_kelas.deleteMany({ where: { id_pengumuman: createdIds.idPengumuman } });
    }
    // Cleanup Kuesioner & Pelatihan
    if (createdIds.idPendaftaranPelatihan) {
      const kuesList = await prisma.kuesioner_pengajar.findMany({
        where: { id_pendaftaran: createdIds.idPendaftaranPelatihan },
        select: { id_kuesioner: true },
      });
      if (kuesList.length > 0) {
        const kIds = kuesList.map((k) => k.id_kuesioner);
        await prisma.jawaban_kuesioner.deleteMany({ where: { id_kuesioner: { in: kIds } } });
        await prisma.kuesioner_pengajar.deleteMany({ where: { id_kuesioner: { in: kIds } } });
      }
    }
    if (createdIds.idPertemuan && createdIds.idPendaftaranPelatihan) {
      await prisma.presensi.deleteMany({
        where: { id_pertemuan: createdIds.idPertemuan, id_pendaftaran: createdIds.idPendaftaranPelatihan },
      });
    }
    if (createdIds.idPendaftaranPelatihan) {
      await prisma.pendaftaran_pelatihan.deleteMany({
        where: { id_pendaftaran: createdIds.idPendaftaranPelatihan },
      });
    }
    if (createdIds.idTagihan) {
      await prisma.cicilan.deleteMany({ where: { id_tagihan: createdIds.idTagihan } });
      await prisma.tagihan.deleteMany({ where: { id_tagihan: createdIds.idTagihan } });
    }
    if (createdIds.idPertemuan) {
      await prisma.pertemuan_kelas.deleteMany({ where: { id_pertemuan: createdIds.idPertemuan } });
    }
    if (createdIds.idKelas) {
      await prisma.kelas_pelatihan.deleteMany({ where: { id_kelas: createdIds.idKelas } });
    }
    // Cleanup TOEFL & Sertifikat
    if (createdIds.idPendaftaranToefl) {
      await prisma.pendaftaran_toefl.deleteMany({ where: { id_pendaftaran: createdIds.idPendaftaranToefl } });
    }
    if (createdIds.idTagihanToefl) {
      await prisma.tagihan.deleteMany({ where: { id_tagihan: createdIds.idTagihanToefl } });
    }
    if (createdIds.idSertifikat) {
      await prisma.sertifikat.deleteMany({ where: { id_sertifikat: createdIds.idSertifikat } });
    }
    if (createdIds.idSesiToefl) {
      await prisma.sesi_toefl.deleteMany({ where: { id_sesi: createdIds.idSesiToefl } });
    }
    // Cleanup Override Kuota TOEFL
    if (createdIds.idOverride) {
      await prisma.override_kuota.deleteMany({ where: { id_override: createdIds.idOverride } });
    }
    if (createdIds.idSesiOverride) {
      await prisma.sesi_toefl.deleteMany({ where: { id_sesi: createdIds.idSesiOverride } });
    }
    // Cleanup Penerjemahan
    if (createdIds.idJobOrder) {
      const job = await prisma.job_order.findUnique({
        where: { id_job: createdIds.idJobOrder },
        select: { file_hasil_path: true },
      });
      if (job?.file_hasil_path) createdIds.uploadedFiles.push(job.file_hasil_path);
      await prisma.job_order.deleteMany({ where: { id_job: createdIds.idJobOrder } });
    }
    if (createdIds.idPesananTerjemahan) {
      await prisma.riwayat_status_terjemahan.deleteMany({ where: { id_pesanan: createdIds.idPesananTerjemahan } });
      await prisma.pesanan_terjemahan.deleteMany({ where: { id_pesanan: createdIds.idPesananTerjemahan } });
    }
    if (createdIds.idTagihanTerjemahan) {
      await prisma.tagihan.deleteMany({ where: { id_tagihan: createdIds.idTagihanTerjemahan } });
    }
    // Cleanup Kegiatan Dosen & Temp User
    if (createdIds.idKegiatan) {
      await prisma.kegiatan_dosen.deleteMany({ where: { id_kegiatan: createdIds.idKegiatan } });
    }
    await prisma.kegiatan_dosen.deleteMany({
      where: { judul: { startsWith: 'Rapat Fakultas Integration' } },
    });
    if (createdIds.idTempUser) {
      await prisma.notifikasi.deleteMany({ where: { id_pengguna: createdIds.idTempUser } });
      await prisma.pengguna.deleteMany({ where: { id_pengguna: createdIds.idTempUser } });
    }
    // Cleanup Materi, Kelas Plot, Pembayaran & Pindah Jadwal TOEFL
    if (createdIds.idMateri) {
      await prisma.materi.deleteMany({ where: { id_materi: createdIds.idMateri } });
    }
    if (createdIds.idKelasPlot) {
      await prisma.pertemuan_kelas.deleteMany({ where: { id_kelas: createdIds.idKelasPlot } });
      await prisma.kelas_pelatihan.deleteMany({ where: { id_kelas: createdIds.idKelasPlot } });
    }
    if (createdIds.idPengajuanPindah) {
      await prisma.pengajuan_pindah_jadwal_toefl.deleteMany({ where: { id_pengajuan: createdIds.idPengajuanPindah } });
    }
    if (createdIds.idPembayaranPindah) {
      await prisma.pembayaran.deleteMany({ where: { id_pembayaran: createdIds.idPembayaranPindah } });
    }
    if (createdIds.idPendaftaranPindah) {
      await prisma.pendaftaran_toefl.deleteMany({ where: { id_pendaftaran: createdIds.idPendaftaranPindah } });
    }
    if (createdIds.idTagihanPindah) {
      await prisma.tagihan.deleteMany({ where: { id_tagihan: createdIds.idTagihanPindah } });
    }
    if (createdIds.idSesiPindahAsal) {
      await prisma.sesi_toefl.deleteMany({ where: { id_sesi: createdIds.idSesiPindahAsal } });
    }
    if (createdIds.idSesiPindahTujuan) {
      await prisma.sesi_toefl.deleteMany({ where: { id_sesi: createdIds.idSesiPindahTujuan } });
    }
    // Cleanup uploaded test files
    for (const relPath of createdIds.uploadedFiles) {
      try {
        await fs.unlink(path.resolve(relPath));
      } catch {
        // ignore if already removed
      }
    }
    if (users.mahasiswa?.id_pengguna) {
      await prisma.notifikasi.deleteMany({
        where: {
          id_pengguna: users.mahasiswa.id_pengguna,
          jenis: { startsWith: 'angsuran:' },
        },
      });
    }
  } finally {
    if (serverProc && !serverProc.killed) {
      serverProc.kill();
    }
    await prisma.$disconnect();
  }
});

test('1. Health check & Auth + RBAC integration with PostgreSQL', async () => {
  const health = await apiFetch('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.status, 'OK');

  const unauth = await apiFetch('/api/auth/profile');
  assert.equal(unauth.status, 401);

  for (const [key, email] of [
    ['mahasiswa', 'mahasiswa@uptbahasa.ac.id'],
    ['dosen', 'dosen@uptbahasa.ac.id'],
    ['admin', 'admin@uptbahasa.ac.id'],
    ['superadmin', 'superadmin@uptbahasa.ac.id'],
  ]) {
    const login = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: { email, password: 'password123' },
    });
    assert.equal(login.status, 200, `Login ${email} harus 200 (dapat ${login.status}: ${JSON.stringify(login.data)})`);
    assert.ok(login.data.token);
    tokens[key] = login.data.token;
    users[key] = login.data.data || login.data.user;
  }

  const me = await apiFetch('/api/auth/profile', { token: tokens.mahasiswa });
  assert.equal(me.status, 200);
  const profileUser = me.data.data || me.data.user;
  assert.equal(profileUser.email, 'mahasiswa@uptbahasa.ac.id');

  // RBAC: mahasiswa dilarang mengakses ringkasan admin
  const forbidden = await apiFetch('/api/admin-pelatihan/ringkasan', { token: tokens.mahasiswa });
  assert.equal(forbidden.status, 403);

  const adminSummary = await apiFetch('/api/admin-pelatihan/ringkasan', { token: tokens.admin });
  assert.equal(adminSummary.status, 200);
  assert.ok(adminSummary.data.data);
});

test('2. Pelatihan, cicilan/angsuran notification, QR presensi terpadu, & evaluasi individu', async () => {
  const todayIso = new Date(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' }));
  const tomorrow = new Date(todayIso.getTime() + 86400000);

  const kelas = await prisma.kelas_pelatihan.create({
    data: {
      nama_kelas: `Integration Class ${Date.now()}`,
      jenis_pelatihan: 'toefl',
      tipe_kelas: 'intensif',
      tarif: 300000,
      kuota_maks: 20,
      jumlah_pertemuan: 8,
      tanggal_mulai: todayIso,
      status: 'berjalan',
    },
  });
  createdIds.idKelas = kelas.id_kelas;

  const pertemuan = await prisma.pertemuan_kelas.create({
    data: {
      id_kelas: kelas.id_kelas,
      id_pengajar: users.dosen.id_pengguna,
      pertemuan_ke: 1,
      tanggal: todayIso,
      jam_mulai: new Date('1970-01-01T00:00:00Z'),
      jam_selesai: new Date('1970-01-01T23:59:00Z'),
      ruang: 'Lab Integration',
      topik: 'Integration Test Session',
    },
  });
  createdIds.idPertemuan = pertemuan.id_pertemuan;

  const tagihan = await prisma.tagihan.create({
    data: {
      kode_tagihan: `INT-${Date.now()}`,
      jenis_layanan: 'pelatihan',
      total_tagihan: 300000,
      status: 'sebagian',
      batas_bayar: tomorrow,
    },
  });
  createdIds.idTagihan = tagihan.id_tagihan;

  await prisma.cicilan.createMany({
    data: [
      {
        id_tagihan: tagihan.id_tagihan,
        cicilan_ke: 1,
        nominal: 150000,
        jatuh_tempo: todayIso,
        kode_tagihan_termin: `INT-${Date.now()}-T1`,
        status: 'lunas',
      },
      {
        id_tagihan: tagihan.id_tagihan,
        cicilan_ke: 2,
        nominal: 150000,
        jatuh_tempo: tomorrow,
        kode_tagihan_termin: `INT-${Date.now()}-T2`,
        status: 'menunggu_pembayaran',
      },
    ],
  });

  const pendaftaran = await prisma.pendaftaran_pelatihan.create({
    data: {
      id_pengguna: users.mahasiswa.id_pengguna,
      id_kelas: kelas.id_kelas,
      id_tagihan: tagihan.id_tagihan,
      status: 'terverifikasi',
    },
  });
  createdIds.idPendaftaranPelatihan = pendaftaran.id_pendaftaran;

  // Verifikasi my-pendaftaran mengembalikan skema_angsuran untuk Notifikasi Angsuran
  const myDaftar = await apiFetch('/api/pelatihan/my-pendaftaran', { token: tokens.mahasiswa });
  assert.equal(myDaftar.status, 200);
  const found = myDaftar.data.data.find((d) => d.id_pendaftaran === pendaftaran.id_pendaftaran);
  assert.ok(found?.tagihan?.is_cicilan);
  assert.equal(found.tagihan.skema_angsuran.cicilan.length, 2);

  // Verifikasi /api/notifikasi otomatis menyinkronkan pengingat angsuran jatuh tempo
  const notifRes = await apiFetch('/api/notifikasi', { token: tokens.mahasiswa });
  assert.equal(notifRes.status, 200);
  assert.ok(notifRes.data.data.some((n) => String(n.jenis).startsWith('angsuran:')));

  // Dosen membuka QR presensi
  const buka = await apiFetch(`/api/presensi/pertemuan/${pertemuan.id_pertemuan}/buka`, {
    method: 'POST',
    token: tokens.dosen,
    body: { berlaku_menit: 30 },
  });
  assert.equal(buka.status, 200);
  const tokenQr = buka.data.data.pertemuan.token_qr;
  assert.ok(tokenQr);

  // Mahasiswa scan via endpoint terpadu POST /api/presensi/scan
  const scan = await apiFetch('/api/presensi/scan', {
    method: 'POST',
    token: tokens.mahasiswa,
    body: { token_qr: tokenQr },
  });
  assert.equal(scan.status, 201);
  assert.equal(scan.data.jenis, 'pelatihan');

  // Cek EWS setelah hadir
  const ews = await apiFetch('/api/pelatihan/my-presensi-ews', { token: tokens.mahasiswa });
  assert.equal(ews.status, 200);
  const ewsKelas = ews.data.data.find((k) => k.kelas.id_kelas === kelas.id_kelas);
  assert.equal(ewsKelas.rekap.hadir, 1);
  assert.equal(ewsKelas.rekap.status_ews, 'aman');

  // Sebelum post-test diinput, kuesioner harus berstatus belum_dibuka
  const kuesBefore = await apiFetch(`/api/ruang-kelas/${kelas.id_kelas}/kuesioner`, { token: tokens.mahasiswa });
  assert.equal(kuesBefore.status, 200);
  assert.equal(kuesBefore.data.data.periode.status, 'belum_dibuka');
  assert.equal(kuesBefore.data.data.periode.bisa_isi, false);

  // Dosen menginput nilai evaluasi individu & memeriksa ruang kelas
  const nilaiRes = await apiFetch(`/api/dosen/nilai/${kelas.id_kelas}`, {
    method: 'PUT',
    token: tokens.dosen,
    body: {
      nilai: [
        {
          id_pendaftaran: pendaftaran.id_pendaftaran,
          pre_raw_listening: 25,
          pre_raw_structure: 20,
          pre_raw_reading: 25,
          post_raw_listening: 35,
          post_raw_structure: 28,
          post_raw_reading: 35,
        },
      ],
    },
  });
  assert.equal(nilaiRes.status, 200);

  // Setelah post-test diinput, kuesioner otomatis terbuka dan nilai post-test peserta terkunci sampai kuesioner diisi
  const kuesAfter = await apiFetch(`/api/ruang-kelas/${kelas.id_kelas}/kuesioner`, { token: tokens.mahasiswa });
  assert.equal(kuesAfter.status, 200);
  assert.equal(kuesAfter.data.data.periode.status, 'dibuka');
  assert.equal(kuesAfter.data.data.periode.bisa_isi, true);

  const ruangMhs = await apiFetch(`/api/ruang-kelas/${kelas.id_kelas}`, { token: tokens.mahasiswa });
  assert.equal(ruangMhs.status, 200);
  assert.equal(ruangMhs.data.data.nilai_saya.perlu_kuesioner, true);
  assert.equal(ruangMhs.data.data.nilai_saya.nilai_akhir, null);

  const ruangRes = await apiFetch(`/api/ruang-kelas/${kelas.id_kelas}`, { token: tokens.dosen });
  assert.equal(ruangRes.status, 200);
  const pesertaRow = ruangRes.data.data.peserta.find((p) => p.id_pendaftaran === pendaftaran.id_pendaftaran);
  assert.ok(pesertaRow.nilai_pretest > 0);
  assert.ok(pesertaRow.nilai_akhir > pesertaRow.nilai_pretest);
  assert.equal(pesertaRow.post_raw_listening, 35);
});

test('3. TOEFL QR unified scan detection via POST /api/presensi/scan', async () => {
  const todayIso = new Date(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' }));
  const sesi = await prisma.sesi_toefl.create({
    data: {
      nama_sesi: `Integration TOEFL ${Date.now()}`,
      tanggal: todayIso,
      jam_mulai: new Date('1970-01-01T08:00:00Z'),
      jam_selesai: new Date('1970-01-01T11:00:00Z'),
      ruang: 'Aula Integration',
      kuota_min: 1,
      kuota_maks: 30,
      status: 'dijadwalkan',
    },
  });
  createdIds.idSesiToefl = sesi.id_sesi;

  const tagihanToefl = await prisma.tagihan.create({
    data: {
      kode_tagihan: `INT-ABS-${Date.now()}`,
      jenis_layanan: 'toefl',
      total_tagihan: 50000,
      status: 'lunas',
    },
  });
  createdIds.idTagihanToefl = tagihanToefl.id_tagihan;

  const pendToefl = await prisma.pendaftaran_toefl.create({
    data: {
      id_pengguna: users.mahasiswa.id_pengguna,
      id_sesi: sesi.id_sesi,
      id_tagihan: tagihanToefl.id_tagihan,
      status: 'terverifikasi',
    },
  });
  createdIds.idPendaftaranToefl = pendToefl.id_pendaftaran;

  const buka = await apiFetch(`/api/toefl/sesi/${sesi.id_sesi}/absensi/buka`, {
    method: 'POST',
    token: tokens.admin,
    body: { berlaku_menit: 30 },
  });
  assert.equal(buka.status, 200);
  const tokenQr = buka.data.data.sesi.token_qr;
  assert.ok(tokenQr);

  const scan = await apiFetch('/api/presensi/scan', {
    method: 'POST',
    token: tokens.mahasiswa,
    body: { token_qr: tokenQr },
  });
  assert.equal(scan.status, 200);
  assert.equal(scan.data.jenis, 'toefl');
  assert.equal(scan.data.data.status_kehadiran, 'hadir');
});

test('4. AI Chatbot integration via POST /api/chatbot/chat', async () => {
  const chat = await apiFetch('/api/chatbot/chat', {
    method: 'POST',
    token: tokens.mahasiswa,
    body: {
      messages: [{ role: 'user', content: 'Sebutkan singkat syarat lulus pelatihan.' }],
    },
  });
  assert.ok([200, 503].includes(chat.status), `Chatbot harus mengembalikan 200 atau 503 graceful (dapat ${chat.status})`);
  if (chat.status === 200) {
    assert.equal(typeof chat.data.reply, 'string');
    assert.ok(chat.data.reply.length > 5);
  } else {
    assert.equal(typeof chat.data.message, 'string');
  }
});

test('5. Laporan Keuangan, Cek Bentrok Pengawas TOEFL, & Validasi Switch Role', async () => {
  // RBAC Laporan Keuangan: mahasiswa 403, admin 200
  const keuMhs = await apiFetch('/api/pembayaran/laporan-keuangan', { token: tokens.mahasiswa });
  assert.equal(keuMhs.status, 403);

  const keuAdmin = await apiFetch('/api/pembayaran/laporan-keuangan', { token: tokens.admin });
  assert.equal(keuAdmin.status, 200);
  assert.ok(keuAdmin.data.ringkasan);
  assert.equal(Array.isArray(keuAdmin.data.per_layanan), true);
  assert.equal(Array.isArray(keuAdmin.data.data), true);

  // Cek ketersediaan pengawas TOEFL berdasarkan jadwal
  const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
  const pengawasRes = await apiFetch(
    `/api/toefl/pengawas?tanggal=${todayStr}&jam_mulai=08:00&jam_selesai=11:00`,
    { token: tokens.admin },
  );
  assert.equal(pengawasRes.status, 200);
  assert.equal(pengawasRes.data.dicek_jadwal, true);
  assert.equal(Array.isArray(pengawasRes.data.data), true);

  // Validasi Switch Role: mahasiswa tidak boleh switch role
  const switchMhs = await apiFetch('/api/auth/switch-role', {
    method: 'POST',
    token: tokens.mahasiswa,
    body: { target_role: 'pengajar' },
  });
  assert.equal(switchMhs.status, 403);
});

test('6. Submit Kuesioner Pelatihan & Pembukaan Kunci Nilai Post-Test', async () => {
  const kuesGet = await apiFetch(`/api/ruang-kelas/${createdIds.idKelas}/kuesioner`, {
    token: tokens.mahasiswa,
  });
  assert.equal(kuesGet.status, 200);
  const pertanyaan = kuesGet.data.data.pertanyaan;
  assert.ok(Array.isArray(pertanyaan) && pertanyaan.length > 0, 'Harus ada pertanyaan kuesioner aktif');

  const jawaban = pertanyaan.map((q) => ({ id_pertanyaan: q.id_pertanyaan, skor: 5 }));

  // Submit kuesioner pertama kali harus berhasil (201)
  const submitRes = await apiFetch(`/api/ruang-kelas/${createdIds.idKelas}/kuesioner`, {
    method: 'POST',
    token: tokens.mahasiswa,
    body: {
      id_pengajar: users.dosen.id_pengguna,
      komentar: 'Pengajaran sangat jelas dan mudah dipahami.',
      jawaban,
    },
  });
  assert.equal(submitRes.status, 201, `Submit kuesioner gagal: ${JSON.stringify(submitRes.data)}`);

  // Submit ulang kuesioner untuk dosen yang sama harus ditolak (409)
  const dupRes = await apiFetch(`/api/ruang-kelas/${createdIds.idKelas}/kuesioner`, {
    method: 'POST',
    token: tokens.mahasiswa,
    body: {
      id_pengajar: users.dosen.id_pengguna,
      komentar: 'Duplikat',
      jawaban,
    },
  });
  assert.equal(dupRes.status, 409);

  // Setelah kuesioner diisi, nilai_akhir (post-test) di ruang kelas harus terbuka
  const ruangMhs = await apiFetch(`/api/ruang-kelas/${createdIds.idKelas}`, { token: tokens.mahasiswa });
  assert.equal(ruangMhs.status, 200);
  assert.equal(ruangMhs.data.data.nilai_saya.perlu_kuesioner, false);
  assert.ok(ruangMhs.data.data.nilai_saya.nilai_akhir > 0);
});

test('7. Forum Kelas (Pengumuman, Komentar, & Field foto_profil)', async () => {
  // Dosen membuat pengumuman
  const buatPeng = await apiFetch(`/api/ruang-kelas/${createdIds.idKelas}/pengumuman`, {
    method: 'POST',
    token: tokens.dosen,
    body: { isi: 'Selamat datang di kelas integrasi! Silakan cek materi pertama.' },
  });
  assert.equal(buatPeng.status, 201, `Buat pengumuman gagal: ${JSON.stringify(buatPeng.data)}`);
  const idPengumuman = buatPeng.data.data.id;
  assert.ok(idPengumuman);
  createdIds.idPengumuman = idPengumuman;

  // Mahasiswa berkomentar pada pengumuman tersebut
  const buatKom = await apiFetch(`/api/ruang-kelas/pengumuman/${idPengumuman}/komentar`, {
    method: 'POST',
    token: tokens.mahasiswa,
    body: { isi: 'Baik Pak, terima kasih informasinya.' },
  });
  assert.equal(buatKom.status, 201, `Buat komentar gagal: ${JSON.stringify(buatKom.data)}`);
  createdIds.idKomentar = buatKom.data.data.id;

  // Verifikasi stream forum & field foto_profil tersedia pada pengajar, pengumuman, komentar, dan peserta
  const ruangDosen = await apiFetch(`/api/ruang-kelas/${createdIds.idKelas}`, { token: tokens.dosen });
  assert.equal(ruangDosen.status, 200);
  const d = ruangDosen.data.data;
  assert.ok('foto_profil' in d.pengajar[0], 'pengajar harus memiliki key foto_profil');
  assert.ok('foto_profil' in d.peserta[0], 'peserta harus memiliki key foto_profil');
  const pengItem = d.stream.find((s) => s.tipe === 'pengumuman' && s.id === idPengumuman);
  assert.ok(pengItem, 'Pengumuman harus muncul di stream forum');
  assert.ok('foto_profil' in pengItem.penulis, 'penulis pengumuman harus memiliki key foto_profil');
  assert.equal(pengItem.komentar.length, 1);
  assert.ok('foto_profil' in pengItem.komentar[0].penulis, 'penulis komentar harus memiliki key foto_profil');
});

test('8. End-to-End TOEFL: Input Nilai, Terbit Sertifikat, & Validasi Publik', async () => {
  // Input raw score TOEFL untuk peserta yang sudah hadir di Test 3
  const simpanNilai = await apiFetch(`/api/toefl/sesi/${createdIds.idSesiToefl}/nilai`, {
    method: 'PUT',
    token: tokens.admin,
    body: {
      nilai: [
        {
          id_pendaftaran: createdIds.idPendaftaranToefl,
          raw_listening: 38,
          raw_structure: 30,
          raw_reading: 40,
        },
      ],
    },
  });
  assert.equal(simpanNilai.status, 200, `Simpan nilai TOEFL gagal: ${JSON.stringify(simpanNilai.data)}`);
  const pesertaDinilai = simpanNilai.data.data.peserta.find(
    (p) => p.id_pendaftaran === createdIds.idPendaftaranToefl,
  );
  assert.ok(pesertaDinilai.skor_toefl >= 500, 'Skor konversi TOEFL harus terhitung otomatis');

  // Terbitkan sertifikat TOEFL untuk peserta tersebut
  const terbit = await apiFetch(`/api/sertifikat/admin/toefl/sesi/${createdIds.idSesiToefl}/terbitkan`, {
    method: 'POST',
    token: tokens.admin,
    body: { id_pendaftaran: createdIds.idPendaftaranToefl },
  });
  assert.equal(terbit.status, 201, `Terbit sertifikat gagal: ${JSON.stringify(terbit.data)}`);
  const sert = terbit.data.data?.diterbitkan?.[0]?.sertifikat || terbit.data.data?.peserta?.[0]?.sertifikat;
  assert.ok(sert?.id_sertifikat && sert?.kode_verifikasi, `Response sertifikat tidak lengkap: ${JSON.stringify(terbit.data)}`);
  createdIds.idSertifikat = sert.id_sertifikat;

  // Validasi publik kode sertifikat (tanpa token)
  const validPub = await apiFetch(`/api/sertifikat/validasi/${encodeURIComponent(sert.kode_verifikasi)}`);
  assert.equal(validPub.status, 200);
  assert.equal(validPub.data.valid, true);

  // Validasi kode tidak valid harus 404
  const invalidPub = await apiFetch('/api/sertifikat/validasi/KODE-TIDAK-ADA-99999');
  assert.equal(invalidPub.status, 404);
  assert.equal(invalidPub.data.valid, false);
});

test('9. Override Kuota TOEFL (Admin Ajukan -> Super Admin Putuskan)', async () => {
  const futureDate = new Date(Date.now() + 7 * 86400000);
  futureDate.setUTCHours(0, 0, 0, 0);

  const sesiMin = await prisma.sesi_toefl.create({
    data: {
      nama_sesi: `Integration Override ${Date.now()}`,
      tanggal: futureDate,
      jam_mulai: new Date('1970-01-01T09:00:00Z'),
      jam_selesai: new Date('1970-01-01T11:30:00Z'),
      ruang: 'Ruang Override',
      kuota_min: 10,
      kuota_maks: 25,
      status: 'terbuka',
    },
  });
  createdIds.idSesiOverride = sesiMin.id_sesi;

  // Admin mengajukan override kuota
  const ajukan = await apiFetch('/api/toefl/override', {
    method: 'POST',
    token: tokens.admin,
    body: {
      id_sesi: sesiMin.id_sesi,
      alasan: 'Kebutuhan mendesak peserta yudisium semester ini',
    },
  });
  assert.equal(ajukan.status, 201, `Ajukan override gagal: ${JSON.stringify(ajukan.data)}`);
  const idOverride = ajukan.data.data.id_override;
  assert.ok(idOverride);
  createdIds.idOverride = idOverride;

  // Admin biasa tidak boleh memutus override (403)
  const forbiddenPutusan = await apiFetch(`/api/toefl/override/${idOverride}/putusan`, {
    method: 'PATCH',
    token: tokens.admin,
    body: { keputusan: 'setuju' },
  });
  assert.equal(forbiddenPutusan.status, 403);

  // Super Admin menyetujui override (four-eyes principle)
  const putusan = await apiFetch(`/api/toefl/override/${idOverride}/putusan`, {
    method: 'PATCH',
    token: tokens.superadmin,
    body: { keputusan: 'setuju', catatan_putusan: 'Disetujui untuk kebutuhan yudisium.' },
  });
  assert.equal(putusan.status, 200, `Putusan override gagal: ${JSON.stringify(putusan.data)}`);
  assert.equal(putusan.data.data.status, 'disetujui');
});

test('10. End-to-End Penerjemahan (Tagihan, Alokasi, Upload v1, Revisi & Lock, Upload v2, Terima Hasil)', async () => {
  const tarif = await prisma.tarif_penerjemahan.findFirst({ where: { aktif: true } });
  assert.ok(tarif, 'Harus ada minimal satu tarif_penerjemahan aktif di database');

  const pesanan = await prisma.pesanan_terjemahan.create({
    data: {
      id_pemohon: users.mahasiswa.id_pengguna,
      id_tarif: tarif.id_tarif,
      file_asli_path: 'uploads/integration-dummy.pdf',
      jumlah_halaman: 2,
      estimasi_biaya: Number(tarif.tarif_per_halaman) * 2,
      estimasi_hari: 3,
      status: 'menunggu_pengecekan',
    },
  });
  createdIds.idPesananTerjemahan = pesanan.id_pesanan;

  // 1. Admin menerbitkan tagihan
  const terbitTagihan = await apiFetch(`/api/terjemahan/admin/pesanan/${pesanan.id_pesanan}/tagihan`, {
    method: 'POST',
    token: tokens.admin,
    body: { total_tagihan: Number(tarif.tarif_per_halaman) * 2 },
  });
  assert.equal(terbitTagihan.status, 201, `Terbit tagihan gagal: ${JSON.stringify(terbitTagihan.data)}`);
  createdIds.idTagihanTerjemahan = terbitTagihan.data.data.tagihan.id_tagihan;

  // Simulasikan pembayaran lunas & pesanan terverifikasi
  await prisma.tagihan.update({
    where: { id_tagihan: createdIds.idTagihanTerjemahan },
    data: { status: 'lunas' },
  });
  await prisma.pesanan_terjemahan.update({
    where: { id_pesanan: pesanan.id_pesanan },
    data: { status: 'terverifikasi' },
  });

  // 2. Admin mengalokasikan pesanan ke dosen penerjemah
  const alokasi = await apiFetch(`/api/terjemahan/admin/pesanan/${pesanan.id_pesanan}/alokasi`, {
    method: 'POST',
    token: tokens.admin,
    body: { id_penerjemah: users.dosen.id_pengguna },
  });
  assert.equal(alokasi.status, 201, `Alokasi penerjemah gagal: ${JSON.stringify(alokasi.data)}`);
  const idJob = alokasi.data.data.id_job;
  createdIds.idJobOrder = idJob;

  // 3. Dosen menerima & mulai mengerjakan job order
  const terima = await apiFetch(`/api/terjemahan/job-orders/${idJob}/status`, {
    method: 'PATCH',
    token: tokens.dosen,
    body: { action: 'terima' },
  });
  assert.equal(terima.status, 200);

  const mulai = await apiFetch(`/api/terjemahan/job-orders/${idJob}/status`, {
    method: 'PATCH',
    token: tokens.dosen,
    body: { action: 'mulai' },
  });
  assert.equal(mulai.status, 200);

  // 4. Dosen mengunggah hasil terjemahan v1
  const dummyPdf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');
  const uploadV1 = await apiUpload(`/api/terjemahan/job-orders/${idJob}/hasil`, {
    token: tokens.dosen,
    fieldName: 'hasil',
    fileName: 'hasil-v1.pdf',
    mimeType: 'application/pdf',
    buffer: dummyPdf,
  });
  assert.equal(uploadV1.status, 201, `Upload hasil v1 gagal: ${JSON.stringify(uploadV1.data)}`);
  assert.equal(uploadV1.data.data.versi_hasil, 1);

  // 5. Mahasiswa mengajukan revisi
  const ajukanRev = await apiFetch(`/api/terjemahan/my-orders/${pesanan.id_pesanan}/revisi`, {
    method: 'POST',
    token: tokens.mahasiswa,
    body: { alasan: 'Mohon perbaiki istilah teknis pada paragraf kedua.' },
  });
  assert.equal(ajukanRev.status, 200, `Ajukan revisi gagal: ${JSON.stringify(ajukanRev.data)}`);

  // 6. Dosen mencoba upload revisi SEBELUM menekan "Mulai revisi" harus ditolak (409)
  const uploadBlocked = await apiUpload(`/api/terjemahan/job-orders/${idJob}/hasil`, {
    token: tokens.dosen,
    fieldName: 'hasil',
    fileName: 'hasil-blocked.pdf',
    mimeType: 'application/pdf',
    buffer: dummyPdf,
  });
  assert.equal(uploadBlocked.status, 409, 'Upload revisi sebelum klik Mulai revisi wajib ditolak 409');

  // 7. Dosen menekan "Mulai revisi" lalu mengunggah hasil revisi v2
  const mulaiRev = await apiFetch(`/api/terjemahan/job-orders/${idJob}/status`, {
    method: 'PATCH',
    token: tokens.dosen,
    body: { action: 'mulai' },
  });
  assert.equal(mulaiRev.status, 200);

  const uploadV2 = await apiUpload(`/api/terjemahan/job-orders/${idJob}/hasil`, {
    token: tokens.dosen,
    fieldName: 'hasil',
    fileName: 'hasil-v2.pdf',
    mimeType: 'application/pdf',
    buffer: dummyPdf,
  });
  assert.equal(uploadV2.status, 201, `Upload hasil v2 gagal: ${JSON.stringify(uploadV2.data)}`);
  assert.equal(uploadV2.data.data.versi_hasil, 2);

  // 8. Mahasiswa konfirmasi "Terima Hasil" (final) -> pengajuan revisi berikutnya harus ditolak (409)
  const konfirm = await apiFetch(`/api/terjemahan/my-orders/${pesanan.id_pesanan}/konfirmasi-selesai`, {
    method: 'POST',
    token: tokens.mahasiswa,
  });
  assert.equal(konfirm.status, 200, `Konfirmasi selesai gagal: ${JSON.stringify(konfirm.data)}`);

  const revAfterFinal = await apiFetch(`/api/terjemahan/my-orders/${pesanan.id_pesanan}/revisi`, {
    method: 'POST',
    token: tokens.mahasiswa,
    body: { alasan: 'Coba revisi setelah konfirmasi selesai.' },
  });
  assert.equal(revAfterFinal.status, 409, 'Revisi setelah konfirmasi selesai wajib ditolak 409');
});

test('11. Jadwal Kegiatan Dosen & Deteksi Bentrok Pengawas TOEFL (Hard Block 409)', async () => {
  // Pilih tanggal 14 hari dari sekarang agar bebas dari jadwal lain
  const targetDate = new Date(Date.now() + 14 * 86400000);
  const tanggalStr = targetDate.toISOString().slice(0, 10);

  // Dosen menambahkan kegiatan pribadi sekali pada 13:00-15:00
  const buatKeg = await apiFetch('/api/kegiatan-dosen', {
    method: 'POST',
    token: tokens.dosen,
    body: {
      jenis: 'sekali',
      judul: `Rapat Fakultas Integration ${Date.now()}`,
      tanggal: tanggalStr,
      jam_mulai: '13:00',
      jam_selesai: '15:00',
    },
  });
  assert.equal(buatKeg.status, 201, `Buat kegiatan dosen gagal: ${JSON.stringify(buatKeg.data)}`);
  const idKegiatan = buatKeg.data.data?.[0]?.id_kegiatan || buatKeg.data.data?.id_kegiatan;
  assert.ok(idKegiatan);
  createdIds.idKegiatan = idKegiatan;

  // Cek GET /api/toefl/pengawas untuk waktu bentrok: dosen harus tersedia: false
  const cekPengawas = await apiFetch(
    `/api/toefl/pengawas?tanggal=${tanggalStr}&jam_mulai=13:30&jam_selesai=15:30`,
    { token: tokens.admin },
  );
  assert.equal(cekPengawas.status, 200);
  const dosenRow = cekPengawas.data.data.find((d) => d.id_pengguna === users.dosen.id_pengguna);
  assert.ok(dosenRow, 'Dosen harus muncul di daftar pengawas');
  assert.equal(dosenRow.tersedia, false, 'Dosen yang punya kegiatan pada jam tersebut harus ditandai bentrok');

  // Membuat sesi TOEFL dengan pengawas yang bentrok harus ditolak 409
  const createBentrok = await apiFetch('/api/toefl/sesi', {
    method: 'POST',
    token: tokens.admin,
    body: {
      nama_sesi: `Sesi Bentrok ${Date.now()}`,
      tanggal: tanggalStr,
      jam_mulai: '13:30',
      jam_selesai: '15:30',
      ruang: 'Lab Bentrok',
      kuota_min: 5,
      kuota_maks: 20,
      id_pengawas: users.dosen.id_pengguna,
    },
  });
  assert.equal(createBentrok.status, 409, `Harus 409 saat pengawas bentrok (dapat ${createBentrok.status})`);

  // Hapus kegiatan dosen via API
  const delKeg = await apiFetch(`/api/kegiatan-dosen/${idKegiatan}`, {
    method: 'DELETE',
    token: tokens.dosen,
  });
  assert.equal(delKeg.status, 200);
});

test('12. Super Admin Monitoring (TOEFL, Pelatihan, Terjemahan), Audit Log, & Parameter Sistem', async () => {
  for (const endpoint of [
    '/api/toefl/monitoring',
    '/api/pelatihan/monitoring',
    '/api/terjemahan/monitoring',
    '/api/admin/audit-logs',
  ]) {
    // Admin biasa / mahasiswa harus 403
    const denied = await apiFetch(endpoint, { token: tokens.admin });
    assert.equal(denied.status, 403, `${endpoint} harus 403 untuk staf_upt`);

    // Super Admin harus 200
    const ok = await apiFetch(endpoint, { token: tokens.superadmin });
    assert.equal(ok.status, 200, `${endpoint} harus 200 untuk super_admin (dapat ${ok.status})`);
  }

  // Parameter sistem TOEFL (GET terbuka untuk login, PUT hanya Super Admin)
  const tarifGet = await apiFetch('/api/toefl/tarif', { token: tokens.superadmin });
  assert.equal(tarifGet.status, 200);
  assert.ok(tarifGet.data.data);

  const tarifPutDenied = await apiFetch('/api/toefl/tarif', {
    method: 'PUT',
    token: tokens.admin,
    body: { tarif_civitas: 50000 },
  });
  assert.equal(tarifPutDenied.status, 403);
});

test('13. Manajemen Akun Super Admin (Switch Role Matrix & Nonaktif) + Tagihan Terpadu', async () => {
  const roles = await prisma.role.findMany();
  const roleByName = Object.fromEntries(roles.map((r) => [r.nama_role, r.id_role]));
  const ts = Date.now();

  // Validasi: akun peserta tidak boleh diberi role_ekstra (harus 400)
  const badUser = await apiFetch('/api/admin/users', {
    method: 'POST',
    token: tokens.superadmin,
    body: {
      nama_lengkap: 'Test Peserta Ekstra',
      email: `int-bad-${ts}@uptbahasa.ac.id`,
      username: `intbad${ts}`,
      password: 'password123',
      tipe_pengguna: 'mahasiswa',
      id_role: roleByName.peserta,
      id_role_ekstra: roleByName.pengajar,
    },
  });
  assert.equal(badUser.status, 400, `Peserta + role_ekstra harus ditolak 400 (dapat ${badUser.status})`);

  // Buat akun sementara yang valid
  const tempEmail = `int-temp-${ts}@uptbahasa.ac.id`;
  const createRes = await apiFetch('/api/admin/users', {
    method: 'POST',
    token: tokens.superadmin,
    body: {
      nama_lengkap: 'Test Akun Integrasi',
      email: tempEmail,
      username: `inttemp${ts}`,
      password: 'password123',
      tipe_pengguna: 'mahasiswa',
      id_role: roleByName.peserta,
      status_aktif: true,
    },
  });
  assert.equal(createRes.status, 201, `Create user gagal: ${JSON.stringify(createRes.data)}`);
  const idTempUser = createRes.data.data.id_pengguna;
  createdIds.idTempUser = idTempUser;

  // Nonaktifkan akun sementara -> login harus ditolak (403/401)
  const toggleRes = await apiFetch(`/api/admin/users/${idTempUser}/status`, {
    method: 'PATCH',
    token: tokens.superadmin,
    body: { status_aktif: false },
  });
  assert.equal(toggleRes.status, 200);

  const loginBlocked = await apiFetch('/api/auth/login', {
    method: 'POST',
    body: { email: tempEmail, password: 'password123' },
  });
  assert.ok([401, 403].includes(loginBlocked.status), `Akun nonaktif harus ditolak login (dapat ${loginBlocked.status})`);

  // Tagihan terpadu mahasiswa (GET /api/tagihan/saya)
  const tagihanSaya = await apiFetch('/api/tagihan/saya', { token: tokens.mahasiswa });
  assert.equal(tagihanSaya.status, 200);
  assert.equal(Array.isArray(tagihanSaya.data.data), true);
});

test('14. Materi Kelas (Unggah oleh Dosen, Daftar & Unduh oleh Mahasiswa, Hapus)', async () => {
  const dummyPdf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');

  // Mahasiswa tidak boleh mengunggah materi (403)
  const forbiddenUpload = await apiUpload(`/api/materi/kelas/${createdIds.idKelas}`, {
    token: tokens.mahasiswa,
    fieldName: 'file',
    fileName: 'materi-illegal.pdf',
    mimeType: 'application/pdf',
    buffer: dummyPdf,
    fields: { judul: 'Materi Tidak Sah' },
  });
  assert.equal(forbiddenUpload.status, 403);

  // Dosen pengampu mengunggah materi PDF (201)
  const uploadRes = await apiUpload(`/api/materi/kelas/${createdIds.idKelas}`, {
    token: tokens.dosen,
    fieldName: 'file',
    fileName: 'modul-pertemuan-1.pdf',
    mimeType: 'application/pdf',
    buffer: dummyPdf,
    fields: { judul: 'Modul Pertemuan 1 Integration' },
  });
  assert.equal(uploadRes.status, 201, `Upload materi gagal: ${JSON.stringify(uploadRes.data)}`);
  const idMateri = uploadRes.data.data.id_materi;
  assert.ok(idMateri);
  createdIds.idMateri = idMateri;

  // Mahasiswa terdaftar dapat melihat daftar & mengunduh berkas materi (200)
  const listRes = await apiFetch(`/api/materi/kelas/${createdIds.idKelas}`, { token: tokens.mahasiswa });
  assert.equal(listRes.status, 200);
  assert.ok(listRes.data.data.materi.some((m) => m.id_materi === idMateri));

  const downloadRes = await fetch(`${BASE_URL}/api/materi/${idMateri}/unduh`, {
    headers: { Authorization: `Bearer ${tokens.mahasiswa}` },
  });
  assert.equal(downloadRes.status, 200);
  const bytes = Buffer.from(await downloadRes.arrayBuffer());
  assert.ok(bytes.subarray(0, 4).toString() === '%PDF');

  // Dosen menghapus materi (200) sekaligus menghapus file dari disk
  const delRes = await apiFetch(`/api/materi/${idMateri}`, {
    method: 'DELETE',
    token: tokens.dosen,
  });
  assert.equal(delRes.status, 200);
  createdIds.idMateri = null;
});

test('15. CRUD Kelas Pelatihan, Daftar Pengajar, & Deteksi Bentrok Plotting Jadwal', async () => {
  // GET /api/pengajar (Admin)
  const pengajarRes = await apiFetch('/api/pengajar', { token: tokens.admin });
  assert.equal(pengajarRes.status, 200);
  assert.ok(pengajarRes.data.data.some((p) => p.id_pengguna === users.dosen.id_pengguna));

  // Admin membuat kelas pelatihan baru via POST /api/kelas
  const targetDate = new Date(Date.now() + 90 * 86400000);
  const tanggalStr = targetDate.toISOString().slice(0, 10);

  const createKelasRes = await apiFetch('/api/kelas', {
    method: 'POST',
    token: tokens.admin,
    body: {
      nama_kelas: `Kelas Plot Integration ${Date.now()}`,
      jenis_pelatihan: 'toefl',
      tipe_kelas: 'intensif',
      tarif: 250000,
      kuota_maks: 15,
      jumlah_pertemuan: 4,
      tanggal_mulai: tanggalStr,
      status: 'dibuka',
    },
  });
  assert.equal(createKelasRes.status, 201, `Create kelas gagal: ${JSON.stringify(createKelasRes.data)}`);
  const idKelasPlot = createKelasRes.data.data.id_kelas;
  createdIds.idKelasPlot = idKelasPlot;

  // Admin menambahkan 1 pertemuan untuk dosen pada 19:00-20:30
  const addPert1 = await apiFetch(`/api/kelas/${idKelasPlot}/pertemuan`, {
    method: 'POST',
    token: tokens.admin,
    body: {
      id_pengajar: users.dosen.id_pengguna,
      tanggal: tanggalStr,
      jam_mulai: '19:00',
      jam_selesai: '20:30',
      ruang: 'Ruang Plot A',
      topik: 'Pertemuan 1',
    },
  });
  assert.equal(addPert1.status, 201, `Tambah pertemuan 1 gagal: ${JSON.stringify(addPert1.data)}`);

  // Admin mencoba plotting jadwal bentrok di jam & dosen yang sama -> harus ditolak 409
  const addPertBentrok = await apiFetch(`/api/kelas/${idKelasPlot}/pertemuan`, {
    method: 'POST',
    token: tokens.admin,
    body: {
      id_pengajar: users.dosen.id_pengguna,
      tanggal: tanggalStr,
      jam_mulai: '19:30',
      jam_selesai: '21:00',
      ruang: 'Ruang Plot B',
      topik: 'Pertemuan Bentrok',
    },
  });
  assert.equal(addPertBentrok.status, 409, `Plotting jadwal bentrok harus 409 (dapat ${addPertBentrok.status})`);
});

test('16. Verifikasi Pembayaran Admin & Pindah Jadwal TOEFL (Ajukan -> Setujui Atomik)', async () => {
  const tglAsal = new Date(Date.now() + 10 * 86400000);
  tglAsal.setUTCHours(0, 0, 0, 0);
  const tglTujuan = new Date(Date.now() + 12 * 86400000);
  tglTujuan.setUTCHours(0, 0, 0, 0);

  const sesiAsal = await prisma.sesi_toefl.create({
    data: {
      nama_sesi: `TOEFL Asal Integration ${Date.now()}`,
      tanggal: tglAsal,
      jam_mulai: new Date('1970-01-01T08:00:00Z'),
      jam_selesai: new Date('1970-01-01T10:30:00Z'),
      ruang: 'Lab Asal',
      kuota_min: 1,
      kuota_maks: 20,
      status: 'terbuka',
    },
  });
  createdIds.idSesiPindahAsal = sesiAsal.id_sesi;

  const sesiTujuan = await prisma.sesi_toefl.create({
    data: {
      nama_sesi: `TOEFL Tujuan Integration ${Date.now()}`,
      tanggal: tglTujuan,
      jam_mulai: new Date('1970-01-01T13:00:00Z'),
      jam_selesai: new Date('1970-01-01T15:30:00Z'),
      ruang: 'Lab Tujuan',
      kuota_min: 1,
      kuota_maks: 20,
      status: 'terbuka',
    },
  });
  createdIds.idSesiPindahTujuan = sesiTujuan.id_sesi;

  const tagihan = await prisma.tagihan.create({
    data: {
      kode_tagihan: `INT-TFL-${Date.now()}`,
      jenis_layanan: 'toefl',
      total_tagihan: 50000,
      status: 'menunggu_verifikasi',
      batas_bayar: tglAsal,
    },
  });
  createdIds.idTagihanPindah = tagihan.id_tagihan;

  const pend = await prisma.pendaftaran_toefl.create({
    data: {
      id_pengguna: users.mahasiswa.id_pengguna,
      id_sesi: sesiAsal.id_sesi,
      id_tagihan: tagihan.id_tagihan,
      status: 'menunggu_pembayaran',
    },
  });
  createdIds.idPendaftaranPindah = pend.id_pendaftaran;

  const bayar = await prisma.pembayaran.create({
    data: {
      id_tagihan: tagihan.id_tagihan,
      nominal: 50000,
      bukti_path: 'uploads/integration-bukti-dummy.jpg',
      status: 'menunggu',
    },
  });
  createdIds.idPembayaranPindah = bayar.id_pembayaran;

  // 1. Admin memverifikasi pembayaran via POST /api/pembayaran/:id/verifikasi
  const verifRes = await apiFetch(`/api/pembayaran/${bayar.id_pembayaran}/verifikasi`, {
    method: 'POST',
    token: tokens.admin,
    body: { keputusan: 'terima', catatan: 'Bukti transfer valid' },
  });
  assert.equal(verifRes.status, 200, `Verifikasi pembayaran gagal: ${JSON.stringify(verifRes.data)}`);

  const pendAfterVerif = await prisma.pendaftaran_toefl.findUnique({
    where: { id_pendaftaran: pend.id_pendaftaran },
    select: { status: true },
  });
  assert.equal(pendAfterVerif.status, 'terverifikasi');

  // 2. Mahasiswa mengajukan pindah jadwal TOEFL ke sesiTujuan
  const ajukanPindah = await apiFetch(`/api/toefl/pendaftaran/${pend.id_pendaftaran}/pindah-jadwal`, {
    method: 'POST',
    token: tokens.mahasiswa,
    body: {
      id_sesi_tujuan: sesiTujuan.id_sesi,
      alasan: 'Jadwal ujian bentrok dengan jadwal sidang mata kuliah.',
    },
  });
  assert.equal(ajukanPindah.status, 201, `Ajukan pindah jadwal gagal: ${JSON.stringify(ajukanPindah.data)}`);
  const idPengajuan = ajukanPindah.data.data.id_pengajuan;
  assert.ok(idPengajuan);
  createdIds.idPengajuanPindah = idPengajuan;

  // 3. Admin menyetujui pindah jadwal -> id_sesi peserta berpindah secara atomik
  const putusanPindah = await apiFetch(`/api/toefl/pindah-jadwal/admin/${idPengajuan}/putusan`, {
    method: 'PATCH',
    token: tokens.admin,
    body: { keputusan: 'disetujui', catatan_putusan: 'Disetujui sesuai kuota sesi tujuan.' },
  });
  assert.equal(putusanPindah.status, 200, `Putusan pindah jadwal gagal: ${JSON.stringify(putusanPindah.data)}`);

  const pendMoved = await prisma.pendaftaran_toefl.findUnique({
    where: { id_pendaftaran: pend.id_pendaftaran },
    select: { id_sesi: true },
  });
  assert.equal(pendMoved.id_sesi, sesiTujuan.id_sesi);
});
