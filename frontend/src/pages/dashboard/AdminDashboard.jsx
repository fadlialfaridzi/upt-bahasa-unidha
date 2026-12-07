// Dashboard Multi-Layanan Admin UPT (Pelatihan, TOEFL, Penerjemahan, Pembayaran)
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import Icon from '../../components/ui/Icon.jsx';
import { EmptyState, firstName, greeting } from '../../components/dashboard/Widgets.jsx';
import {
  ChartCard, ColumnChart, HeatStrip, MeterBar, MeterList, SegmentedBar, Sparkline,
} from '../../components/dashboard/Charts.jsx';
import { JENIS_PELATIHAN, STATUS_KELAS, TIPE_KELAS, formatRupiah, formatTanggal, todayInput } from '../../config/pelatihan.js';

const IKON_PERHATIAN = {
  bentrok: 'alert',
  jadwal: 'calendar',
  kuota: 'users',
  pembayaran: 'wallet',
  selesai: 'clipboard',
  peserta: 'alert',
  verifikasi: 'wallet',
  toefl: 'graduation',
  terjemahan: 'languages',
};

const STATUS_TOEFL = {
  terbuka: { label: 'Dibuka', cls: 'badge-muted' },
  menunggu_override: { label: 'Override', cls: 'badge-warning' },
  dijadwalkan: { label: 'Dijadwalkan', cls: 'badge-muted' },
  ujian_dibuka: { label: 'Berlangsung', cls: 'badge-warning' },
  selesai: { label: 'Selesai', cls: 'badge-success' },
};

const STATUS_PESANAN = {
  menunggu_pengecekan: { label: 'Perlu cek', cls: 'badge-warning' },
  menunggu_pembayaran: { label: 'Belum bayar', cls: 'badge-muted' },
  menunggu_verifikasi: { label: 'Verifikasi', cls: 'badge-warning' },
  terverifikasi: { label: 'Siap alokasi', cls: 'badge-accent' },
  dialokasikan: { label: 'Dialokasikan', cls: 'badge-muted' },
  dikerjakan: { label: 'Dikerjakan', cls: 'badge-muted' },
  revisi: { label: 'Revisi', cls: 'badge-danger' },
  selesai: { label: 'Selesai', cls: 'badge-success' },
};

const TAHAP = [
  { key: 'menunggu_pembayaran', label: 'Belum bayar', color: '#8bb8ab', ink: '#0b0b0b' },
  { key: 'menunggu_verifikasi', label: 'Menunggu verifikasi', color: '#5f9a8b' },
  { key: 'sebagian', label: 'Cicilan berjalan', color: '#3b6a62' },
  { key: 'lunas', label: 'Lunas', color: '#1f4640' },
];

const rupiahRingkas = (v) => {
  const n = Number(v) || 0;
  if (n >= 1e9) return `Rp${(n / 1e9).toFixed(1).replace('.', ',')} M`;
  if (n >= 1e6) return `Rp${(n / 1e6).toFixed(1).replace('.', ',')} jt`;
  if (n >= 1e3) return `Rp${Math.round(n / 1e3)} rb`;
  return `Rp${n}`;
};
const tglPendek = (iso) => formatTanggal(iso, { day: 'numeric', month: 'short' });

function Delta({ kini, lalu, satuan = '' }) {
  if (!lalu && !kini) return <span className="delta">Belum ada data</span>;
  if (!lalu) return <span className="delta delta-up"><Icon name="arrowRight" size={12} /> Baru bulan ini</span>;
  const pct = Math.round(((kini - lalu) / lalu) * 100);
  const naik = pct >= 0;
  return (
    <span className={`delta ${naik ? 'delta-up' : 'delta-down'}`}>
      {naik ? '▲' : '▼'} {Math.abs(pct)}%{satuan} vs bulan lalu
    </span>
  );
}

function AdminDashboard() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [gagal, setGagal] = useState(false);
  const [hariDipilih, setHariDipilih] = useState(todayInput());

  const load = useCallback(async () => {
    setGagal(false);
    try {
      const res = await api.get('/admin-pelatihan/ringkasan');
      setData(res.data.data);
    } catch {
      setGagal(true);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (gagal) {
    return (
      <div className="table-message">
        <p>Gagal memuat dashboard. Pastikan backend berjalan.</p>
        <button type="button" className="btn btn-soft btn-sm" onClick={load}>Coba lagi</button>
      </div>
    );
  }
  if (!data) return <p className="table-message">Memuat dashboard...</p>;

  const {
    stats,
    kelas = [],
    toefl = { sesi_aktif: 0, total_sesi: 0, peserta_terverifikasi: 0, menunggu_override: 0, peserta_belum_dinilai: 0, daftar: [] },
    penerjemahan = { aktif: 0, perlu_cek: 0, siap_alokasi: 0, dikerjakan: 0, revisi: 0, selesai: 0, daftar: [] },
    perhatian = [],
    analitik: a,
    pembayaran_menunggu: buktiMenunggu = [],
  } = data;

  const pendKini = a.pendapatan[a.pendapatan.length - 1];
  const pendLalu = a.pendapatan[a.pendapatan.length - 2];
  const hari = a.kalender.find((d) => d.tanggal === hariDipilih) ?? a.kalender[0];
  const kelasDenganKehadiran = kelas.filter((k) => k.kehadiran !== null);

  const kalimat = [
    `${stats.kelas_aktif} kelas pelatihan aktif`,
    `${toefl.sesi_aktif} sesi TOEFL aktif`,
    `${penerjemahan.aktif} pesanan terjemahan aktif`,
    stats.pembayaran_menunggu ? `${stats.pembayaran_menunggu} bukti bayar menunggu` : null,
  ].filter(Boolean).join(' · ');

  const alertItems = [
    stats.jadwal_bentrok > 0 ? `${stats.jadwal_bentrok} jadwal pertemuan bentrok dengan kegiatan dosen (menunggu penyesuaian)` : null,
    stats.pembayaran_menunggu > 0 ? `${stats.pembayaran_menunggu} bukti pembayaran menunggu verifikasi` : null,
    penerjemahan.perlu_cek > 0 ? `${penerjemahan.perlu_cek} pesanan terjemahan menunggu pengecekan` : null,
    toefl.menunggu_override > 0 ? `${toefl.menunggu_override} sesi TOEFL menunggu persetujuan override` : null,
  ].filter(Boolean);
  const alertHref =
    stats.jadwal_bentrok > 0 && data.jadwal_bentrok_href
      ? data.jadwal_bentrok_href
      : stats.pembayaran_menunggu > 0
        ? '/dashboard/admin/pembayaran'
        : penerjemahan.perlu_cek > 0
          ? '/dashboard/admin/terjemahan'
          : '/dashboard/admin/toefl/sesi';

  return (
    <>
      {/* ---------- Banner utama: ringkasan lintas layanan + pendapatan ---------- */}
      <section className="hero-band">
        <div className="hero-band-main">
          <p className="hero-band-eyebrow">Pusat kendali · UPT Bahasa</p>
          <h1>Selamat {greeting()}, {firstName(user.nama_lengkap)}.</h1>
          <p className="hero-band-lead">{kalimat}.</p>
          <div className="hero-band-actions">
            <Link to="/dashboard/admin/pembayaran" className="btn btn-light btn-sm">
              <Icon name="wallet" size={16} /> Verifikasi pembayaran
            </Link>
            <Link to="/dashboard/admin/kelas" className="btn btn-ghost-light btn-sm">
              <Icon name="book" size={16} /> Kelas pelatihan
            </Link>
            <Link to="/dashboard/admin/toefl/sesi" className="btn btn-ghost-light btn-sm">
              <Icon name="graduation" size={16} /> Sesi TOEFL
            </Link>
            <Link to="/dashboard/admin/terjemahan" className="btn btn-ghost-light btn-sm">
              <Icon name="languages" size={16} /> Penerjemahan
            </Link>
          </div>
        </div>
        <div className="hero-figure-card">
          <p className="hero-figure-label">Pendapatan UPT · {pendKini.label}</p>
          <p className="hero-figure">{formatRupiah(pendKini.total)}</p>
          <Delta kini={pendKini.total} lalu={pendLalu?.total} />
          <div className="hero-figure-spark">
            <Sparkline
              values={a.pendapatan.map((p) => p.total)}
              labels={a.pendapatan.map((p) => p.label)}
              format={rupiahRingkas}
              width={220}
              height={44}
              label="Pendapatan 6 bulan terakhir"
            />
            <span>Semua layanan · 6 bulan terakhir</span>
          </div>
        </div>
      </section>

      {alertItems.length > 0 && (
        <div className="alert-strip" role="status">
          <Icon name="megaphone" size={18} />
          <span>{alertItems.join(' · ')}</span>
          <Link to={alertHref}>
            Tinjau <Icon name="arrowRight" size={16} />
          </Link>
        </div>
      )}

      {/* ---------- Baris 1: 3 Layanan Utama UPT (sejajar, sama tinggi) ---------- */}
      <div className="dash-grid cols-3" style={{ marginTop: 20, alignItems: 'stretch' }}>
        {/* 1. Pelatihan */}
        <section className="panel">
          <header className="panel-head">
            <div className="panel-title-wrap">
              <span className="icon-tile"><Icon name="book" /></span>
              <div>
                <h2 className="panel-title">Pelatihan</h2>
                <p className="panel-sub">{stats.kelas_aktif} kelas aktif · {stats.peserta_aktif} peserta · okupansi {a.okupansi.persen ?? 0}%</p>
              </div>
            </div>
            <Link to="/dashboard/admin/kelas" className="chip-btn">Kelola <Icon name="arrowRight" size={14} /></Link>
          </header>
          {kelas.length ? (
            <ul className="todo-list">
              {kelas.slice(0, 4).map((k) => {
                const terisi = k.peserta_terverifikasi + k.peserta_menunggu;
                return (
                  <li key={k.id_kelas}>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <strong><Link to={`/dashboard/admin/kelas/${k.id_kelas}/ruang`}>{k.nama_kelas}</Link></strong>
                        <span className={`badge ${STATUS_KELAS[k.status]?.badge ?? 'badge-muted'}`}>{STATUS_KELAS[k.status]?.label ?? k.status}</span>
                      </div>
                      <span>{terisi}/{k.kuota_maks} kursi · {k.pertemuan_terjadwal}/{k.jumlah_pertemuan} pertemuan terjadwal</span>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState icon="book" title="Belum ada kelas aktif" text="Buat kelas baru di menu Kelas pelatihan." />
          )}
        </section>

        {/* 2. Tes TOEFL */}
        <section className="panel">
          <header className="panel-head">
            <div className="panel-title-wrap">
              <span className="icon-tile"><Icon name="graduation" /></span>
              <div>
                <h2 className="panel-title">Tes TOEFL</h2>
                <p className="panel-sub">
                  {toefl.sesi_aktif} sesi aktif · {toefl.peserta_terverifikasi} peserta
                  {stats.sertifikat_aktif > 0 ? ` · ${stats.sertifikat_aktif} sertifikat` : ''}
                </p>
              </div>
            </div>
            <Link to="/dashboard/admin/toefl/sesi" className="chip-btn">Kelola <Icon name="arrowRight" size={14} /></Link>
          </header>
          {toefl.daftar.length ? (
            <ul className="todo-list">
              {toefl.daftar.map((s) => {
                const st = STATUS_TOEFL[s.status] ?? { label: s.status, cls: 'badge-muted' };
                return (
                  <li key={s.id_sesi}>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <strong><Link to="/dashboard/admin/toefl/sesi">{s.nama_sesi}</Link></strong>
                        <span className={`badge ${st.cls}`}>{st.label}</span>
                      </div>
                      <span>
                        {s.tanggal ? formatTanggal(s.tanggal, { day: 'numeric', month: 'short', year: 'numeric' }) : 'Tanggal menyusul'}
                        {s.ruang ? ` · ${s.ruang}` : ''}
                      </span>
                      <span style={{ display: 'block', marginTop: 2 }}>
                        {s.peserta_terverifikasi}/{s.kuota_maks} peserta
                        {s.belum_dinilai > 0 ? ` · ${s.belum_dinilai} belum dinilai` : ''}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState icon="graduation" title="Belum ada sesi TOEFL" text="Buat sesi tes TOEFL di menu Sesi TOEFL." />
          )}
        </section>

        {/* 3. Penerjemahan */}
        <section className="panel">
          <header className="panel-head">
            <div className="panel-title-wrap">
              <span className="icon-tile"><Icon name="languages" /></span>
              <div>
                <h2 className="panel-title">Penerjemahan</h2>
                <p className="panel-sub">
                  {penerjemahan.aktif} aktif · {penerjemahan.perlu_cek} perlu cek · {penerjemahan.selesai} selesai
                </p>
              </div>
            </div>
            <Link to="/dashboard/admin/terjemahan" className="chip-btn">Kelola <Icon name="arrowRight" size={14} /></Link>
          </header>
          {penerjemahan.daftar.length ? (
            <ul className="todo-list">
              {penerjemahan.daftar.map((p) => {
                const st = STATUS_PESANAN[p.status] ?? { label: p.status, cls: 'badge-muted' };
                return (
                  <li key={p.id_pesanan}>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <strong><Link to="/dashboard/admin/terjemahan">{p.pemohon}</Link></strong>
                        <span className={`badge ${st.cls}`}>{st.label}</span>
                      </div>
                      <span>
                        {p.jenis_dokumen ? `${p.jenis_dokumen} · ` : ''}
                        {p.bahasa || 'Terjemahan dokumen'}
                      </span>
                      {p.penerjemah && (
                        <span style={{ display: 'block', marginTop: 2 }}>
                          Penerjemah: {p.penerjemah}{p.tenggat ? ` · tenggat ${tglPendek(p.tenggat)}` : ''}
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState icon="languages" title="Belum ada pesanan terjemahan" text="Ajuan penerjemahan dokumen yang masuk akan tampil di sini." />
          )}
        </section>
      </div>

      {/* ---------- Baris 2: Tren pendaftaran lintas layanan (2) & Perlu tindak lanjut (1) ---------- */}
      <div className="dash-grid cols-2-1" style={{ alignItems: 'stretch' }}>
        <ChartCard
          title="Pendaftaran & ajuan baru per minggu"
          subtitle="8 minggu terakhir · gabungan Pelatihan, TOEFL, dan Penerjemahan"
          icon="chart"
          table={{
            columns: ['Minggu mulai', 'Pelatihan', 'TOEFL', 'Terjemahan', 'Total'],
            rows: a.tren_pendaftaran.map((t) => [formatTanggal(t.minggu), t.pelatihan, t.toefl, t.penerjemahan, t.jumlah]),
          }}
        >
          <ColumnChart
            data={a.tren_pendaftaran.map((t) => ({
              label: tglPendek(t.minggu),
              value: t.jumlah,
              tip: `Minggu ${formatTanggal(t.minggu)} · Pelatihan ${t.pelatihan}, TOEFL ${t.toefl}, Terjemahan ${t.penerjemahan}`,
            }))}
            format={(v) => `${v}`}
            label="Grafik pendaftaran dan ajuan baru per minggu"
          />
        </ChartCard>

        <section className="panel">
          <header className="panel-head">
            <div className="panel-title-wrap">
              <span className="icon-tile icon-tile-accent"><Icon name="alert" /></span>
              <div>
                <h2 className="panel-title">Perlu tindak lanjut</h2>
                <p className="panel-sub">{perhatian.length ? `${perhatian.length} hal lintas layanan` : 'Semua beres'}</p>
              </div>
            </div>
          </header>
          {perhatian.length ? (
            <ul className="perhatian-list">
              {perhatian.slice(0, 6).map((p, i) => (
                <li key={i}>
                  <span className="icon-tile icon-tile-sm icon-tile-accent"><Icon name={IKON_PERHATIAN[p.jenis] ?? 'alert'} size={16} /></span>
                  <span className="perhatian-text">{p.pesan}</span>
                  {p.href && <Link to={p.href} className="icon-action" aria-label="Buka"><Icon name="arrowRight" size={15} /></Link>}
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon="checkCircle" title="Tidak ada yang perlu ditindaklanjuti" />
          )}
        </section>
      </div>

      {/* ---------- Baris 3: Kepadatan jadwal 14 hari (2) & Tahapan pembayaran (1) ---------- */}
      <div className="dash-grid cols-2-1" style={{ alignItems: 'stretch' }}>
        <ChartCard
          title="Kepadatan jadwal 14 hari"
          subtitle="Pertemuan pelatihan & sesi TOEFL · klik tanggal untuk melihat detail"
          icon="calendar"
          table={{ columns: ['Tanggal', 'Agenda', 'Jam pelatihan'], rows: a.kalender.map((d) => [`${d.hari}, ${formatTanggal(d.tanggal)}`, d.jumlah, d.jam]) }}
        >
          <HeatStrip
            days={a.kalender.map((d) => ({
              ...d,
              labelTanggal: formatTanggal(d.tanggal),
              tanggalPendek: Number(d.tanggal.slice(8)),
              isToday: d.tanggal === todayInput(),
              ringkas: d.pertemuan.slice(0, 3).map((p) => `${p.jam_mulai} ${p.nama_kelas}`),
            }))}
            unit="agenda"
            selected={hari?.tanggal}
            onSelect={setHariDipilih}
          />
          <div className="heat-detail">
            <p className="field-label">{hari ? `${hari.hari}, ${formatTanggal(hari.tanggal)}` : ''}</p>
            {hari?.pertemuan.length ? (
              <ul>
                {hari.pertemuan.map((p, i) => (
                  <li key={i}>
                    <strong>{p.jam_mulai !== '00:00' ? `${p.jam_mulai}–${p.jam_selesai}` : 'Jadwal'}</strong>
                    <span>{p.nama_kelas}</span>
                    <small>{[p.ruang, p.pengajar].filter(Boolean).join(' · ')}</small>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="panel-note">Tidak ada agenda terjadwal.</p>
            )}
          </div>
        </ChartCard>

        <ChartCard
          title="Tahapan pembayaran"
          subtitle="Tagihan lintas semua layanan UPT"
          icon="wallet"
          table={{ columns: ['Tahap', 'Tagihan', 'Total nominal'], rows: TAHAP.map((t) => { const s = a.tahap_pembayaran.find((x) => x.status === t.key); return [t.label, s.jumlah, formatRupiah(s.total)]; }) }}
        >
          <SegmentedBar
            label="Tahapan pembayaran"
            format={(v) => `${v} tagihan`}
            parts={TAHAP.map((t) => {
              const s = a.tahap_pembayaran.find((x) => x.status === t.key);
              return { key: t.key, label: t.label, value: s.jumlah, color: t.color, ink: t.ink, detail: formatRupiah(s.total) };
            })}
          />
          {buktiMenunggu.length > 0 && (
            <Link to="/dashboard/admin/pembayaran" className="btn btn-soft btn-sm btn-block" style={{ marginTop: 14 }}>
              <Icon name="checkCircle" size={16} /> Verifikasi {buktiMenunggu.length} bukti bayar
            </Link>
          )}
        </ChartCard>
      </div>

      {/* ---------- Baris 4: Tabel kelas pelatihan aktif (2) & Kehadiran per kelas (1) ---------- */}
      <div className="dash-grid cols-2-1" style={{ alignItems: 'stretch' }}>
        <section className="panel">
          <header className="panel-head">
            <div className="panel-title-wrap">
              <span className="icon-tile"><Icon name="book" /></span>
              <div>
                <h2 className="panel-title">Kelas pelatihan aktif</h2>
                <p className="panel-sub">{stats.kelas_aktif} kelas · {stats.kelas_berjalan} berjalan · {stats.pertemuan_minggu_ini} pertemuan minggu ini</p>
              </div>
            </div>
            <Link to="/dashboard/admin/kelas" className="chip-btn">Kelola <Icon name="arrowRight" size={14} /></Link>
          </header>
          {kelas.length ? (
            <div className="table-wrap table-wrap-flush-x">
              <table className="table">
                <thead>
                  <tr><th>Kelas</th><th>Kursi</th><th>Jadwal</th><th>Pengajar</th><th className="actions"><span className="sr-only">Aksi</span></th></tr>
                </thead>
                <tbody>
                  {kelas.map((k) => {
                    const terisi = k.peserta_terverifikasi + k.peserta_menunggu;
                    return (
                      <tr key={k.id_kelas}>
                        <td>
                          <p className="cell-title">
                            <Link to={`/dashboard/admin/kelas/${k.id_kelas}/ruang`} style={{ color: 'inherit', textDecoration: 'none' }}>{k.nama_kelas}</Link>
                          </p>
                          <p className="cell-sub">
                            {JENIS_PELATIHAN[k.jenis_pelatihan]} · {TIPE_KELAS[k.tipe_kelas]}{' '}
                            <span className={`badge ${STATUS_KELAS[k.status]?.badge ?? 'badge-muted'}`}>{STATUS_KELAS[k.status]?.label ?? k.status}</span>
                          </p>
                        </td>
                        <td className="nowrap" style={{ minWidth: 110 }}>
                          <p>{terisi}/{k.kuota_maks}{k.peserta_menunggu > 0 && <span className="cell-sub"> ({k.peserta_menunggu} belum bayar)</span>}</p>
                          <MeterBar value={terisi} max={k.kuota_maks} label={`Kursi ${k.nama_kelas}`} />
                        </td>
                        <td className="nowrap">
                          <p className={k.pertemuan_terjadwal < k.jumlah_pertemuan ? 'text-warning' : ''}>{k.pertemuan_terjadwal}/{k.jumlah_pertemuan} terjadwal</p>
                          <p className="cell-sub">{k.pertemuan_selesai} selesai</p>
                        </td>
                        <td>{k.pengajar.length ? k.pengajar.join(', ') : <span className="cell-sub">Belum ada</span>}</td>
                        <td className="actions">
                          <Link to={`/dashboard/admin/kelas/${k.id_kelas}/jadwal`} className="icon-action" title="Atur jadwal & pengajar" aria-label={`Atur jadwal ${k.nama_kelas}`}>
                            <Icon name="calendar" size={17} />
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState icon="book" title="Belum ada kelas aktif" text='Buat kelas baru di menu "Kelas pelatihan".' />
          )}
        </section>

        <ChartCard
          title="Kehadiran per kelas"
          subtitle="Persentase kehadiran dari sesi presensi yang tercatat"
          icon="users"
          table={{ columns: ['Kelas', 'Kehadiran', 'Pertemuan selesai'], rows: kelas.map((k) => [k.nama_kelas, k.kehadiran === null ? '—' : `${k.kehadiran}%`, `${k.pertemuan_selesai}/${k.jumlah_pertemuan}`]) }}
        >
          <MeterList
            emptyText="Kehadiran muncul setelah ada sesi presensi yang dibuka."
            rows={(kelasDenganKehadiran.length ? kelasDenganKehadiran : kelas).slice(0, 6).map((k) => ({
              key: k.id_kelas,
              label: k.nama_kelas,
              value: k.kehadiran,
              sub: `${k.peserta_terverifikasi} peserta · ${k.pertemuan_selesai}/${k.jumlah_pertemuan} pertemuan selesai`,
            }))}
          />
        </ChartCard>
      </div>
    </>
  );
}

export default AdminDashboard;
