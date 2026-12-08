import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import api from '../../services/api.js';
import Icon from '../../components/ui/Icon.jsx';
import {
  EmptyState, PageHeader, Panel, StatGrid, firstName, greeting,
} from '../../components/dashboard/Widgets.jsx';
import { JENIS_PELATIHAN, formatRupiah, formatTanggal } from '../../config/pelatihan.js';
import { cekProfilPeserta } from '../../utils/profil.js';

const STATUS_PENDAFTARAN = {
  menunggu_pembayaran: { label: 'Menunggu bayar', badge: 'badge-warning' },
  terverifikasi: { label: 'Terverifikasi', badge: 'badge-success' },
  dibatalkan: { label: 'Dibatalkan', badge: 'badge-danger' },
};

const STATUS_PESANAN = {
  menunggu_pengecekan: { label: 'Dicek admin', badge: 'badge-warning' },
  menunggu_pembayaran: { label: 'Menunggu bayar', badge: 'badge-warning' },
  menunggu_verifikasi: { label: 'Verifikasi bayar', badge: 'badge-accent' },
  terverifikasi: { label: 'Siap dikerjakan', badge: 'badge-muted' },
  dialokasikan: { label: 'Dialokasikan', badge: 'badge-muted' },
  dikerjakan: { label: 'Dikerjakan', badge: 'badge-muted' },
  revisi: { label: 'Revisi', badge: 'badge-danger' },
  selesai: { label: 'Selesai', badge: 'badge-success' },
  dibatalkan: { label: 'Dibatalkan', badge: 'badge-danger' },
};

const STATUS_TAGIHAN = {
  menunggu_pembayaran: { label: 'Belum bayar', badge: 'badge-warning' },
  menunggu_verifikasi: { label: 'Verifikasi', badge: 'badge-accent' },
  menunggu_persetujuan_angsuran: { label: 'Ajuan cicilan', badge: 'badge-warning' },
  sebagian: { label: 'Cicilan berjalan', badge: 'badge-muted' },
  lunas: { label: 'Lunas', badge: 'badge-success' },
  kedaluwarsa: { label: 'Kedaluwarsa', badge: 'badge-danger' },
  dibatalkan: { label: 'Dibatalkan', badge: 'badge-danger' },
};

const LABEL_LAYANAN = {
  toefl: 'TOEFL',
  pelatihan: 'Pelatihan',
  penerjemahan: 'Penerjemahan',
};

function MahasiswaDashboard() {
  const { user } = useAuth();
  const [pelatihan, setPelatihan] = useState([]);
  const [toefl, setToefl] = useState([]);
  const [terjemahan, setTerjemahan] = useState([]);
  const [tagihan, setTagihan] = useState([]);
  const [sertifikat, setSertifikat] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let aktif = true;
    Promise.allSettled([
      api.get('/pelatihan/my-pendaftaran'),
      api.get('/toefl/my-pendaftaran'),
      api.get('/terjemahan/my-orders'),
      api.get('/tagihan/saya'),
      api.get('/sertifikat/saya'),
    ]).then(([rPel, rToefl, rTrj, rTag, rSert]) => {
      if (!aktif) return;
      if (rPel.status === 'fulfilled') setPelatihan(Array.isArray(rPel.value.data?.data) ? rPel.value.data.data : []);
      if (rToefl.status === 'fulfilled') setToefl(Array.isArray(rToefl.value.data?.data) ? rToefl.value.data.data : []);
      if (rTrj.status === 'fulfilled') setTerjemahan(Array.isArray(rTrj.value.data?.data) ? rTrj.value.data.data : []);
      if (rTag.status === 'fulfilled') setTagihan(Array.isArray(rTag.value.data?.data) ? rTag.value.data.data : []);
      if (rSert.status === 'fulfilled') setSertifikat(Array.isArray(rSert.value.data?.data) ? rSert.value.data.data : []);
      setLoading(false);
    });
    return () => { aktif = false; };
  }, []);

  // Statistik lintas layanan
  const toeflNonBatal = toefl.filter((t) => t.status !== 'dibatalkan');
  const toeflAktif = toeflNonBatal.filter((t) => t.sesi?.status !== 'selesai' && t.sesi?.status !== 'dibatalkan');

  const pelatihanNonBatal = pelatihan.filter((p) => p.status_pendaftaran !== 'dibatalkan');
  const kelasAktif = pelatihanNonBatal.filter((p) => p.status_pendaftaran === 'terverifikasi');

  const terjemahanNonBatal = terjemahan.filter((o) => o.status !== 'dibatalkan');
  const terjemahanAktif = terjemahanNonBatal.filter((o) => o.status !== 'selesai');
  const terjemahanSelesai = terjemahanNonBatal.filter((o) => o.status === 'selesai');

  const tagihanBelumBayar = tagihan.filter((t) => ['menunggu_pembayaran', 'sebagian'].includes(t.status) && Number(t.harus_dibayar) > 0);
  const tagihanVerifikasi = tagihan.filter((t) => t.status === 'menunggu_verifikasi');
  const tagihanPrioritas = useMemo(() => {
    const belumLunas = tagihan.filter((t) => !['lunas', 'dibatalkan', 'kedaluwarsa'].includes(t.status));
    return (belumLunas.length ? belumLunas : tagihan).slice(0, 5);
  }, [tagihan]);

  // Notifikasi angsuran aktif (belum lunas pada skema cicilan pelatihan)
  const notifikasiAngsuran = useMemo(() => {
    const hariIni = new Date(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' }));
    const items = [];

    for (const p of pelatihan) {
      const t = p.tagihan;
      if (!t?.is_cicilan || ['lunas', 'dibatalkan', 'kedaluwarsa'].includes(t.status)) continue;
      const skema = t.skema_angsuran;
      if (!skema?.cicilan?.length) continue;

      for (const c of skema.cicilan) {
        if (c.status !== 'menunggu_pembayaran' && c.status !== 'menunggu_verifikasi') continue;
        const tglTempo = new Date(new Date(c.jatuh_tempo).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' }));
        const selisihHari = Math.round((tglTempo.getTime() - hariIni.getTime()) / 86400000);
        items.push({
          id_cicilan: c.id_cicilan,
          nama_kelas: p.kelas.nama_kelas,
          cicilan_ke: c.cicilan_ke,
          jumlah_cicilan: skema.jumlah_cicilan,
          nominal: c.nominal,
          jatuh_tempo: c.jatuh_tempo,
          kode_termin: c.kode_termin || t.kode_tagihan,
          status: c.status,
          selisihHari,
        });
      }
    }

    return items.sort((a, b) => a.selisihHari - b.selisihHari);
  }, [pelatihan]);

  const adaAngsuranMendesak = notifikasiAngsuran.some(
    (a) => a.status === 'menunggu_pembayaran' && a.selisihHari <= 7
  );

  const QUICK_ACTIONS = [
    {
      icon: 'graduation',
      title: 'Tes TOEFL',
      text: 'Daftar sesi & kartu peserta',
      path: '/dashboard/mahasiswa/toefl',
    },
    {
      icon: 'book',
      title: 'Kelas Pelatihan',
      text: 'Katalog & pendaftaran kelas',
      path: '/dashboard/mahasiswa/pelatihan',
    },
    {
      icon: 'languages',
      title: 'Ajukan Terjemahan',
      text: 'Unggah dokumen akademik',
      path: '/dashboard/mahasiswa/terjemahan/ajukan',
    },
    {
      icon: 'qr',
      title: 'Presensi & Absensi',
      text: 'Scan QR pelatihan & TOEFL',
      path: '/dashboard/mahasiswa/presensi',
    },
    {
      icon: 'history',
      title: 'Riwayat TOEFL',
      text: 'Rincian skor & kehadiran',
      path: '/dashboard/mahasiswa/toefl/riwayat',
    },
    {
      icon: 'award',
      title: 'Sertifikat TOEFL',
      text: sertifikat.length ? `${sertifikat.length} sertifikat siap diunduh` : 'Unduh sertifikat resmi',
      path: '/dashboard/mahasiswa/sertifikat',
    },
  ];

  const cekProfil = cekProfilPeserta(user);

  return (
    <div style={{ paddingBottom: 72 }}>
      <PageHeader
        eyebrow="Portal Peserta / Ringkasan"
        title={`Selamat ${greeting()}, ${firstName(user?.nama_lengkap || 'Peserta')}.`}
        subtitle="Pantau status Tes TOEFL, Kelas Pelatihan, Penerjemahan, dan tagihan Anda dari satu halaman."
        action={
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Link to="/dashboard/mahasiswa/presensi" className="btn btn-soft btn-sm">
              <Icon name="qr" size={16} /> Presensi &amp; Absensi
            </Link>
            <Link to="/dashboard/mahasiswa/tagihan" className="btn btn-primary btn-sm">
              <Icon name="wallet" size={16} /> Tagihan Saya
            </Link>
          </div>
        }
      />

      {!cekProfil.lengkap && (
        <div className="alert-strip" role="status" style={{ marginBottom: 20 }}>
          <Icon name="alert" size={18} />
          <span>
            Info akun Anda belum lengkap (data diri &amp; pas foto formal). Lengkapi terlebih dahulu sebelum mendaftar TOEFL, Pelatihan, atau Penerjemahan.
          </span>
          <Link to="/dashboard/mahasiswa/akun">
            Lengkapi Info Akun <Icon name="arrowRight" size={16} />
          </Link>
        </div>
      )}

      {/* ---------- Ringkasan 4 Metrik Lintas Layanan ---------- */}
      <StatGrid
        items={[
          {
            label: 'Tes TOEFL Aktif',
            icon: 'graduation',
            value: loading ? '...' : toeflAktif.length,
            hint: `${toeflNonBatal.length} total sesi · ${sertifikat.length} sertifikat`,
          },
          {
            label: 'Kelas Pelatihan Aktif',
            icon: 'book',
            value: loading ? '...' : kelasAktif.length,
            hint: `${pelatihanNonBatal.length} kelas diikuti`,
          },
          {
            label: 'Penerjemahan Diproses',
            icon: 'languages',
            value: loading ? '...' : terjemahanAktif.length,
            hint: `${terjemahanSelesai.length} pesanan selesai`,
          },
          {
            label: 'Tagihan Perlu Dibayar',
            icon: 'wallet',
            value: loading ? '...' : tagihanBelumBayar.length,
            hint: tagihanVerifikasi.length
              ? `${tagihanVerifikasi.length} menunggu verifikasi admin`
              : 'Semua layanan UPT Bahasa',
          },
        ]}
      />

      {/* ---------- Notifikasi Angsuran / Cicilan (jika ada) ---------- */}
      {!loading && notifikasiAngsuran.length > 0 && (
        <Panel
          title="Notifikasi Angsuran"
          subtitle={
            adaAngsuranMendesak
              ? 'Ada cicilan yang mendekati atau melewati jatuh tempo — segera lakukan pembayaran'
              : 'Jadwal pembayaran cicilan pelatihan Anda'
          }
          icon="bell"
          style={{
            marginBottom: 20,
            borderColor: adaAngsuranMendesak ? '#f59e0b' : undefined,
          }}
        >
          <div style={{ display: 'grid', gap: '10px' }}>
            {notifikasiAngsuran.map((ang) => {
              const menungguBayar = ang.status === 'menunggu_pembayaran';
              const terlambat = menungguBayar && ang.selisihHari < 0;
              const hariIni = menungguBayar && ang.selisihHari === 0;
              const segera = menungguBayar && ang.selisihHari > 0 && ang.selisihHari <= 7;

              let labelStatus = 'Menunggu Validasi Admin';
              let badgeClass = 'badge-accent';
              if (menungguBayar) {
                if (terlambat) {
                  labelStatus = `Terlambat ${Math.abs(ang.selisihHari)} hari`;
                  badgeClass = 'badge-danger';
                } else if (hariIni) {
                  labelStatus = 'Jatuh tempo hari ini';
                  badgeClass = 'badge-danger';
                } else if (segera) {
                  labelStatus = `Jatuh tempo ${ang.selisihHari} hari lagi`;
                  badgeClass = 'badge-warning';
                } else {
                  labelStatus = `Jatuh tempo ${formatTanggal(ang.jatuh_tempo)}`;
                  badgeClass = 'badge-muted';
                }
              }

              return (
                <div
                  key={ang.id_cicilan}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '10px',
                    padding: '12px 14px',
                    borderRadius: '8px',
                    background: terlambat || hariIni ? '#fef2f2' : segera ? '#fffbeb' : '#f8fafc',
                    border: `1px solid ${terlambat || hariIni ? '#fecaca' : segera ? '#fde68a' : 'var(--line)'}`,
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: '0.9rem', color: 'var(--brand-900)' }}>{ang.nama_kelas}</strong>
                      <span className="badge badge-accent" style={{ fontSize: '0.72rem' }}>
                        Cicilan ke-{ang.cicilan_ke} dari {ang.jumlah_cicilan}
                      </span>
                      <span className={`badge ${badgeClass}`} style={{ fontSize: '0.72rem' }}>
                        {labelStatus}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--muted)', marginTop: '4px' }}>
                      Kode termin: <code style={{ color: 'var(--ink-2)' }}>{ang.kode_termin}</code> · Jatuh tempo: {formatTanggal(ang.jatuh_tempo)}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <strong style={{ fontSize: '0.95rem', color: 'var(--brand-800)' }}>{formatRupiah(ang.nominal)}</strong>
                    <Link
                      to="/dashboard/mahasiswa/tagihan"
                      className={`btn btn-sm ${menungguBayar ? 'btn-primary' : 'btn-outline'}`}
                    >
                      {menungguBayar ? 'Bayar Cicilan' : 'Lihat Detail'}
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        </Panel>
      )}

      {/* ---------- Baris 1: 3 Layanan Utama Peserta (sejajar, sama tinggi) ---------- */}
      <div className="dash-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', alignItems: 'stretch' }}>
        {/* 1. Tes TOEFL */}
        <section className="panel">
          <header className="panel-head">
            <div className="panel-title-wrap">
              <span className="icon-tile"><Icon name="graduation" /></span>
              <div>
                <h2 className="panel-title">Tes TOEFL</h2>
                <p className="panel-sub">{toeflAktif.length ? `${toeflAktif.length} sesi aktif` : `${toeflNonBatal.length} riwayat sesi`}</p>
              </div>
            </div>
            <Link to="/dashboard/mahasiswa/toefl" className="chip-btn">Buka <Icon name="arrowRight" size={14} /></Link>
          </header>
          {loading ? (
            <p className="panel-note">Memuat data TOEFL...</p>
          ) : toeflNonBatal.length ? (
            <ul className="todo-list">
              {toeflNonBatal.slice(0, 4).map((t) => {
                const st = STATUS_PENDAFTARAN[t.status] ?? { label: t.status, badge: 'badge-muted' };
                const selesai = t.sesi?.status === 'selesai';
                return (
                  <li key={t.id_pendaftaran}>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <strong>
                          <Link to={selesai ? '/dashboard/mahasiswa/toefl/riwayat' : '/dashboard/mahasiswa/toefl'}>
                            {t.sesi?.nama_sesi || 'Sesi TOEFL'}
                          </Link>
                        </strong>
                        <span className={`badge ${selesai ? 'badge-muted' : st.badge}`}>
                          {selesai ? 'Selesai' : st.label}
                        </span>
                      </div>
                      <span>
                        {t.sesi?.tanggal ? formatTanggal(t.sesi.tanggal, { day: 'numeric', month: 'short', year: 'numeric' }) : 'Tanggal menyusul'}
                        {t.sesi?.ruang ? ` · ${t.sesi.ruang}` : ''}
                      </span>
                      {t.skor_toefl != null && (
                        <span style={{ display: 'block', marginTop: 2, fontWeight: 600, color: 'var(--brand-700)' }}>
                          Skor TOEFL: {Math.round(Number(t.skor_toefl))}
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState
              icon="graduation"
              title="Belum mendaftar TOEFL"
              text="Pilih sesi Tes TOEFL ITP yang tersedia dan pantau kartu ujian Anda di sini."
              action={<Link to="/dashboard/mahasiswa/toefl" className="btn btn-soft btn-sm">Daftar TOEFL</Link>}
            />
          )}
        </section>

        {/* 2. Kelas Pelatihan */}
        <section className="panel">
          <header className="panel-head">
            <div className="panel-title-wrap">
              <span className="icon-tile"><Icon name="book" /></span>
              <div>
                <h2 className="panel-title">Kelas Pelatihan</h2>
                <p className="panel-sub">{kelasAktif.length} kelas aktif diikuti</p>
              </div>
            </div>
            <Link to="/dashboard/mahasiswa/kelas" className="chip-btn">Kelas saya <Icon name="arrowRight" size={14} /></Link>
          </header>
          {loading ? (
            <p className="panel-note">Memuat kelas pelatihan...</p>
          ) : pelatihanNonBatal.length ? (
            <ul className="todo-list">
              {pelatihanNonBatal.slice(0, 4).map((p) => {
                const st = STATUS_PENDAFTARAN[p.status_pendaftaran] ?? { label: p.status_pendaftaran, badge: 'badge-muted' };
                const aktif = p.status_pendaftaran === 'terverifikasi';
                return (
                  <li key={p.id_pendaftaran}>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <strong>
                          <Link to={aktif ? `/dashboard/mahasiswa/kelas/${p.kelas?.id_kelas}` : '/dashboard/mahasiswa/tagihan'}>
                            {p.kelas?.nama_kelas || 'Kelas Pelatihan'}
                          </Link>
                        </strong>
                        <span className={`badge ${st.badge}`}>{st.label}</span>
                      </div>
                      <span>
                        {JENIS_PELATIHAN[p.kelas?.jenis_pelatihan] || p.kelas?.jenis_pelatihan}
                        {p.kelas?.tanggal_mulai ? ` · Mulai ${formatTanggal(p.kelas.tanggal_mulai, { day: 'numeric', month: 'short' })}` : ''}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState
              icon="book"
              title="Belum ada kelas pelatihan"
              text="Ikuti kelas persiapan TOEFL, IELTS, atau Conversation bersama pengajar UPT Bahasa."
              action={<Link to="/dashboard/mahasiswa/pelatihan" className="btn btn-soft btn-sm">Lihat kelas</Link>}
            />
          )}
        </section>

        {/* 3. Penerjemahan */}
        <section className="panel">
          <header className="panel-head">
            <div className="panel-title-wrap">
              <span className="icon-tile"><Icon name="languages" /></span>
              <div>
                <h2 className="panel-title">Penerjemahan</h2>
                <p className="panel-sub">{terjemahanAktif.length} aktif · {terjemahanSelesai.length} selesai</p>
              </div>
            </div>
            <Link to="/dashboard/mahasiswa/terjemahan" className="chip-btn">Semua <Icon name="arrowRight" size={14} /></Link>
          </header>
          {loading ? (
            <p className="panel-note">Memuat pesanan terjemahan...</p>
          ) : terjemahanNonBatal.length ? (
            <ul className="todo-list">
              {terjemahanNonBatal.slice(0, 4).map((o) => {
                const st = STATUS_PESANAN[o.status] ?? { label: o.status, badge: 'badge-muted' };
                const bahasa = [o.tarif_penerjemahan?.bahasa_asal, o.tarif_penerjemahan?.bahasa_tujuan].filter(Boolean).join(' → ');
                return (
                  <li key={o.id_pesanan}>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <strong>
                          <Link to="/dashboard/mahasiswa/terjemahan">
                            {o.tarif_penerjemahan?.jenis_dokumen || 'Dokumen penerjemahan'}
                          </Link>
                        </strong>
                        <span className={`badge ${st.badge}`}>{st.label}</span>
                      </div>
                      <span>
                        {bahasa || 'Terjemahan dokumen'}
                        {o.job_order?.tenggat ? ` · tenggat ${formatTanggal(o.job_order.tenggat, { day: 'numeric', month: 'short' })}` : ''}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState
              icon="languages"
              title="Belum ada pesanan terjemahan"
              text="Ajukan penerjemahan ijazah, transkrip, abstrak, atau jurnal akademik di sini."
              action={<Link to="/dashboard/mahasiswa/terjemahan/ajukan" className="btn btn-soft btn-sm">Ajukan terjemahan</Link>}
            />
          )}
        </section>
      </div>

      {/* ---------- Baris 2: Tagihan Lintas Layanan & Pintasan Layanan ---------- */}
      <div className="dash-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', alignItems: 'stretch' }}>
        <section className="panel">
          <header className="panel-head">
            <div className="panel-title-wrap">
              <span className="icon-tile"><Icon name="wallet" /></span>
              <div>
                <h2 className="panel-title">Tagihan &amp; Pembayaran</h2>
                <p className="panel-sub">Status tagihan lintas TOEFL, Pelatihan, dan Penerjemahan</p>
              </div>
            </div>
            <Link to="/dashboard/mahasiswa/tagihan" className="chip-btn">Semua <Icon name="arrowRight" size={14} /></Link>
          </header>
          {loading ? (
            <p className="panel-note">Memuat daftar tagihan...</p>
          ) : tagihanPrioritas.length ? (
            <ul className="todo-list">
              {tagihanPrioritas.map((t) => {
                const st = STATUS_TAGIHAN[t.status] ?? { label: t.status, badge: 'badge-muted' };
                const perluBayar = ['menunggu_pembayaran', 'sebagian'].includes(t.status) && Number(t.harus_dibayar) > 0;
                return (
                  <li key={t.id_tagihan} style={{ alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <strong>{t.layanan?.judul || t.kode_tagihan}</strong>
                        <span className="badge badge-muted">{LABEL_LAYANAN[t.jenis_layanan] ?? t.jenis_layanan}</span>
                        <span className={`badge ${st.badge}`}>{st.label}</span>
                      </div>
                      <span>
                        {t.kode_tagihan} · {formatRupiah(perluBayar ? t.harus_dibayar : t.total_tagihan)}
                      </span>
                    </div>
                    <Link to="/dashboard/mahasiswa/tagihan" className={`btn btn-sm ${perluBayar ? 'btn-primary' : 'btn-soft'}`}>
                      {perluBayar ? 'Bayar' : 'Detail'}
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState icon="wallet" title="Belum ada tagihan" text="Tagihan dari pendaftaran TOEFL, pelatihan, atau penerjemahan akan tampil di sini." />
          )}
        </section>

        <section className="panel">
          <header className="panel-head">
            <div className="panel-title-wrap">
              <span className="icon-tile icon-tile-accent"><Icon name="grid" /></span>
              <div>
                <h2 className="panel-title">Akses Cepat Layanan</h2>
                <p className="panel-sub">Pintasan ke seluruh fitur akun peserta</p>
              </div>
            </div>
          </header>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
            {QUICK_ACTIONS.map((a) => (
              <Link
                key={a.title}
                to={a.path}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  padding: '12px 14px',
                  borderRadius: 10,
                  border: '1px solid var(--line)',
                  background: '#fafcfb',
                  textDecoration: 'none',
                  color: 'inherit',
                  transition: 'border-color 0.15s ease, background 0.15s ease',
                }}
              >
                <span className="icon-tile" style={{ width: 34, height: 34, flexShrink: 0 }}>
                  <Icon name={a.icon} size={16} />
                </span>
                <span style={{ minWidth: 0, flex: 1 }}>
                  <strong style={{ display: 'block', fontSize: '0.88rem', color: 'var(--ink)', lineHeight: 1.3 }}>
                    {a.title}
                  </strong>
                  <small style={{ display: 'block', fontSize: '0.76rem', color: 'var(--muted)', lineHeight: 1.35, marginTop: 2 }}>
                    {a.text}
                  </small>
                </span>
                <Icon name="arrowRight" size={14} style={{ color: 'var(--muted)', flexShrink: 0 }} />
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

export default MahasiswaDashboard;
