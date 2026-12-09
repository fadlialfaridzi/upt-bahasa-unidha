import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { PrismaClient } from '@prisma/client';

const PORT = 5055;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const DATABASE_URL = process.env.DATABASE_URL || 'postgresql://uptbahasa:rahasia123@localhost:5433/upt_bahasa_db';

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
  idAngsuran: null,
  idSesiToefl: null,
  idPendaftaranToefl: null,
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
    if (createdIds.idAngsuran) {
      await prisma.skema_angsuran.deleteMany({ where: { id_angsuran: createdIds.idAngsuran } });
    }
    if (createdIds.idTagihan) {
      await prisma.tagihan.deleteMany({ where: { id_tagihan: createdIds.idTagihan } });
    }
    if (createdIds.idPertemuan) {
      await prisma.pertemuan_kelas.deleteMany({ where: { id_pertemuan: createdIds.idPertemuan } });
    }
    if (createdIds.idKelas) {
      await prisma.kelas_pelatihan.deleteMany({ where: { id_kelas: createdIds.idKelas } });
    }
    if (createdIds.idPendaftaranToefl) {
      await prisma.pendaftaran_toefl.deleteMany({ where: { id_pendaftaran: createdIds.idPendaftaranToefl } });
    }
    if (createdIds.idSesiToefl) {
      await prisma.sesi_toefl.deleteMany({ where: { id_sesi: createdIds.idSesiToefl } });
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
  ]) {
    const login = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: { email, password: 'password123' },
    });
    assert.equal(login.status, 200, `Login ${email} harus 200`);
    assert.ok(login.data.token);
    tokens[key] = login.data.token;
    users[key] = login.data.user;
  }

  const me = await apiFetch('/api/auth/profile', { token: tokens.mahasiswa });
  assert.equal(me.status, 200);
  assert.equal(me.data.user.email, 'mahasiswa@uptbahasa.ac.id');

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

  const skema = await prisma.skema_angsuran.create({
    data: {
      id_tagihan: tagihan.id_tagihan,
      jumlah_cicilan: 2,
      status: 'disetujui',
      cicilan: {
        create: [
          {
            cicilan_ke: 1,
            nominal: 150000,
            jatuh_tempo: todayIso,
            kode_tagihan_termin: `INT-${Date.now()}-T1`,
            status: 'lunas',
          },
          {
            cicilan_ke: 2,
            nominal: 150000,
            jatuh_tempo: tomorrow,
            kode_tagihan_termin: `INT-${Date.now()}-T2`,
            status: 'menunggu_pembayaran',
          },
        ],
      },
    },
  });
  createdIds.idAngsuran = skema.id_angsuran;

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

  const pendToefl = await prisma.pendaftaran_toefl.create({
    data: {
      id_pengguna: users.mahasiswa.id_pengguna,
      id_sesi: sesi.id_sesi,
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

test('4. 9Router AI Chatbot integration via POST /api/chatbot/chat', async () => {
  const chat = await apiFetch('/api/chatbot/chat', {
    method: 'POST',
    token: tokens.mahasiswa,
    body: {
      messages: [{ role: 'user', content: 'Sebutkan singkat syarat lulus pelatihan.' }],
    },
  });
  assert.equal(chat.status, 200);
  assert.equal(typeof chat.data.reply, 'string');
  assert.ok(chat.data.reply.length > 5);
});
