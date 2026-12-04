// Dashboard Multi-Layanan Dosen (Pelatihan, TOEFL, Penerjemahan, Evaluasi)
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import Icon from '../../components/ui/Icon.jsx';
import { EmptyState, firstName, greeting } from '../../components/dashboard/Widgets.jsx';
import { ChartCard, LineChart, WeekTimeline } from '../../components/dashboard/Charts.jsx';
import { JENIS_PELATIHAN, TIPE_KELAS, formatTanggal, tanggalRelatif, todayInput } from '../../config/pelatihan.js';

const HARI_PENDEK = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
const isoPlus = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

const STATUS_TOEFL = {
  terbuka: { label: 'Dibuka', cls: 'badge-muted' },
  dijadwalkan: { label: 'Dijadwalkan', cls: 'badge-muted' },
  ujian_dibuka: { label: 'Berlangsung', cls: 'badge-warning' },
  selesai: { label: 'Selesai', cls: 'badge-success' },
};

const STATUS_JOB = {
  ditugaskan: { label: 'Baru', cls: 'badge-warning' },
  diterima: { label: 'Diterima', cls: 'badge-muted' },
  dikerjakan: { label: 'Dikerjakan', cls: 'badge-muted' },
  selesai: { label: 'Selesai', cls: 'badge-success' },
  revisi: { label: 'Revisi', cls: 'badge-danger' },
};

/** Teks hitung mundur menuju pertemuan (waktu WIB). */
function useHitungMundur(p) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);
  if (!p) return null;
  const mulai = Date.parse(`${p.tanggal}T${p.jam_mulai}:00+07:00`);
  const selesai = Date.parse(`${p.tanggal}T${p.jam_selesai}:00+07:00`);
  if (now >= mulai && now < selesai) return { teks: `Sedang berlangsung · selesai ${p.jam_selesai}`, live: true };
  const menit = Math.max(0, Math.round((mulai - now) / 60000));
  if (menit < 60) return { teks: `Dimulai ${menit} menit lagi` };
  if (menit < 24 * 60) return { teks: `Dimulai ${Math.floor(menit / 60)} jam ${menit % 60} menit lagi` };
  return { teks: `Dimulai ${Math.round(menit / 1440)} hari lagi` };
}

function DosenDashboard() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [gagal, setGagal] = useState(false);
  const [kelasTren, setKelasTren] = useState(null);

  const load = useCallback(async () => {
    setGagal(false);
    try {
      const res = await api.get('/dosen/ringkasan');
      setData(res.data.data);
    } catch {
      setGagal(true);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const berikut = data?.berikutnya[0] ?? null;
  const hitung = useHitungMundur(berikut);

  const kelasAdaSesi = useMemo(() => {
    const sesi = (k) => k.pertemuan.filter((p) => p.status === 'selesai' && p.status_presensi).length;
    return (data?.kelas ?? [])
      .filter((k) => k.pertemuan.some((p) => p.status === 'selesai'))
      .sort((a, b) => sesi(b) - sesi(a));
  }, [data]);
  const kelasAktifTren = kelasAdaSesi.find((k) => k.id_kelas === kelasTren) ?? kelasAdaSesi[0];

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
    minggu,
    minggu_ini: mingguIni,
    kelas,
    tugas,
    beban,
    kegiatan_minggu_ini: kegiatan,
    toefl = { total_sesi: 0, sesi_belum_dinilai: 0, peserta_belum_dinilai: 0, daftar: [], perlu_dinilai: [] },
    penerjemahan = { total: 0, aktif: 0, baru: 0, revisi: 0, selesai: 0, daftar_aktif: [], daftar: [] },
    kuesioner = { total_responden: 0, rata_rata: null, komentar_terbaru: [] },
  } = data;

  const kelasAktif = kelas.filter((k) => ['dibuka', 'ditutup', 'berjalan'].includes(k.status));
  const hariIni = todayInput();
  const toeflPerluDinilai = toefl.perlu_dinilai ?? [];
  const jobAktif = penerjemahan.daftar_aktif ?? [];

  // Khusus tugas nyata dosen (tanpa peringatan ambang kehadiran EWS)
  const jumlahTugas =
    tugas.presensi_belum.length
    + tugas.nilai_belum.length
    + toeflPerluDinilai.length
    + jobAktif.length;

  const hariMinggu = HARI_PENDEK.map((h, i) => {
    const iso = isoPlus(minggu.mulai, i);
    return { tanggal: iso, label: h, sub: formatTanggal(iso, { day: 'numeric', month: 'short' }), isToday: iso === hariIni };
  });
  const itemTimeline = [
    ...mingguIni.map((p) => ({
      key: `p${p.id_pertemuan}`, tanggal: p.tanggal, jam_mulai: p.jam_mulai, jam_selesai: p.jam_selesai,
      title: p.nama_kelas, sub: `Pertemuan ${p.pertemuan_ke}${p.ruang ? ` · ${p.ruang}` : ''}`, jenis: 'mengajar', status: p.status,
    })),
    ...kegiatan.map((g, i) => ({
      key: `k${g.id_kegiatan}-${i}`, tanggal: g.tanggal, jam_mulai: g.jam_mulai, jam_selesai: g.jam_selesai,
      title: g.judul, sub: 'Kegiatan pribadi', jenis: 'kegiatan',
    })),
  ];

  const dataTren = kelasAktifTren
    ? kelasAktifTren.pertemuan
        .filter((p) => p.status === 'selesai')
        .map((p) => ({
          label: `P${p.pertemuan_ke}`,
          value: p.status_presensi && kelasAktifTren.peserta ? Math.round((p.hadir / kelasAktifTren.peserta) * 100) : null,
          tip: `Pertemuan ${p.pertemuan_ke} · ${formatTanggal(p.tanggal)}${p.status_presensi ? ` · ${p.hadir}/${kelasAktifTren.peserta} hadir` : ''}`,
        }))
    : [];

  return (
    <>
      {/* ---------- Banner utama: jadwal terdekat + 4 metrik lintas layanan ---------- */}
      <section className="hero-band hero-band-dosen">
        <div className="hero-band-main">
          <p className="hero-band-eyebrow">Selamat {greeting()}, {firstName(user.nama_lengkap)}</p>
          {berikut ? (
            <>
              <p className={`countdown ${hitung?.live ? 'is-live' : ''}`}>
                <Icon name="clock" size={16} /> {hitung?.teks}
              </p>
              <h1>{berikut.nama_kelas}</h1>
              <p className="hero-band-lead">
                {tanggalRelatif(berikut.tanggal, berikut.hari)} · {berikut.jam_mulai}–{berikut.jam_selesai} · Pertemuan {berikut.pertemuan_ke}
                {berikut.ruang && ` · ${berikut.ruang}`}
                {berikut.topik && ` · ${berikut.topik}`}
              </p>
            </>
          ) : (
            <>
              <h1>Tidak ada pertemuan mendatang.</h1>
              <p className="hero-band-lead">Jadwal muncul setelah admin memplot Anda sebagai pengajar.</p>
            </>
          )}
          <div className="hero-band-actions">
            {berikut && (
              <Link to={`/dashboard/dosen/kelas/${berikut.id_kelas}/presensi/${berikut.id_pertemuan}`} className="btn btn-light btn-sm">
                <Icon name="qr" size={16} /> Buka presensi
              </Link>
            )}
            <Link to="/dashboard/dosen/kelas" className={`btn ${berikut ? 'btn-ghost-light' : 'btn-light'} btn-sm`}>
              <Icon name="graduation" size={16} /> Kelas saya
            </Link>
            <Link to="/dashboard/dosen/jadwal" className="btn btn-ghost-light btn-sm">
              <Icon name="calendar" size={16} /> Jadwal kegiatan
            </Link>
          </div>
        </div>
        <div className="hero-mini-grid">
          <div className="hero-mini">
            <span>Pelatihan ({new Date().toLocaleDateString('id-ID', { month: 'short' })})</span>
            <strong>{String(beban.jam_bulan_ini).replace('.', ',')} jam</strong>
            <small>{stats.kelas_diampu} kelas · {stats.peserta_total} peserta</small>
          </div>
          <div className="hero-mini">
            <span>Penilaian TOEFL</span>
            <strong>{toefl.sesi_belum_dinilai ? `${toefl.sesi_belum_dinilai} sesi` : `${toefl.total_sesi} sesi`}</strong>
            <small>
              {toefl.peserta_belum_dinilai
                ? `${toefl.peserta_belum_dinilai} peserta belum dinilai`
                : 'Semua nilai TOEFL lengkap'}
            </small>
          </div>
          <div className="hero-mini">
            <span>Penerjemahan</span>
            <strong>{penerjemahan.aktif} aktif</strong>
            <small>
              {penerjemahan.revisi > 0
                ? `${penerjemahan.revisi} perlu revisi`
                : `${penerjemahan.selesai} job order selesai`}
            </small>
          </div>
          <div className="hero-mini">
            <span>Evaluasi kuesioner</span>
            <strong>{kuesioner.rata_rata !== null ? `${String(kuesioner.rata_rata).replace('.', ',')}/5` : '—'}</strong>
            <small>{kuesioner.total_responden} respons peserta</small>
          </div>
        </div>
      </section>

      {/* ---------- Baris 1: 3 Layanan Dosen (sejajar, sama tinggi) ---------- */}
      <div className="dash-grid cols-3" style={{ marginTop: 20, alignItems: 'stretch' }}>
        {/* 1. Pelatihan */}
        <section className="panel">
          <header className="panel-head">
            <div className="panel-title-wrap">
              <span className="icon-tile"><Icon name="graduation" /></span>
              <div>
                <h2 className="panel-title">Pelatihan</h2>
                <p className="panel-sub">{kelasAktif.length} kelas aktif diampu</p>
              </div>
            </div>
            <Link to="/dashboard/dosen/kelas" className="chip-btn">Semua <Icon name="arrowRight" size={14} /></Link>
          </header>
          {kelasAktif.length ? (
            <ul className="todo-list">
              {kelasAktif.slice(0, 4).map((k) => (
                <li key={k.id_kelas}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <strong>
                        <Link to={`/dashboard/dosen/kelas/${k.id_kelas}`}>{k.nama_kelas}</Link>
                      </strong>
                      <span className="badge badge-muted">{k.pertemuan_selesai}/{k.jumlah_pertemuan}</span>
                    </div>
                    <span>
                      {JENIS_PELATIHAN[k.jenis_pelatihan]} · {TIPE_KELAS[k.tipe_kelas]} · {k.peserta}/{k.kuota_maks} peserta
                    </span>
                    <span style={{ display: 'block', marginTop: 2 }}>
                      {k.berikutnya
                        ? `Berikutnya: ${tanggalRelatif(k.berikutnya.tanggal, k.berikutnya.hari)}, ${k.berikutnya.jam_mulai}`
                        : 'Seluruh pertemuan terjadwal selesai'}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon="graduation" title="Belum ada kelas aktif" text="Kelas muncul setelah admin memplot Anda sebagai pengajar." />
          )}
        </section>

        {/* 2. TOEFL */}
        <section className="panel">
          <header className="panel-head">
            <div className="panel-title-wrap">
              <span className="icon-tile"><Icon name="clipboard" /></span>
              <div>
                <h2 className="panel-title">Penilaian TOEFL</h2>
                <p className="panel-sub">
                  {toefl.peserta_belum_dinilai
                    ? `${toefl.peserta_belum_dinilai} peserta menunggu nilai`
                    : `${toefl.total_sesi} sesi terbaru`}
                </p>
              </div>
            </div>
            <Link to="/dashboard/dosen/toefl/nilai" className="chip-btn">Semua <Icon name="arrowRight" size={14} /></Link>
          </header>
          {toefl.daftar.length ? (
            <ul className="todo-list">
              {toefl.daftar.slice(0, 4).map((s) => {
                const st = STATUS_TOEFL[s.status] ?? { label: s.status, cls: 'badge-muted' };
                return (
                  <li key={s.id_sesi}>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <strong>
                          <Link to={`/dashboard/dosen/toefl/sesi/${s.id_sesi}/nilai`}>{s.nama_sesi}</Link>
                        </strong>
                        <span className={`badge ${st.cls}`}>{st.label}</span>
                      </div>
                      <span>
                        {s.tanggal ? formatTanggal(s.tanggal, { day: 'numeric', month: 'short', year: 'numeric' }) : 'Jadwal menyusul'}
                        {s.ruang ? ` · ${s.ruang}` : ''}
                      </span>
                      <span style={{ display: 'block', marginTop: 2 }}>
                        {s.total_peserta} peserta · {s.sudah_dinilai}/{s.total_peserta} dinilai
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState icon="clipboard" title="Belum ada sesi TOEFL" text="Sesi tes TOEFL untuk input nilai akan tampil di sini." />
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
                  {penerjemahan.total > 0
                    ? `${penerjemahan.aktif} aktif · ${penerjemahan.selesai} selesai`
                    : 'Job order terjemahan'}
                </p>
              </div>
            </div>
            <Link to="/dashboard/dosen/penerjemahan" className="chip-btn">Buka <Icon name="arrowRight" size={14} /></Link>
          </header>
          {penerjemahan.daftar.length ? (
            <ul className="todo-list">
              {penerjemahan.daftar.slice(0, 4).map((j) => {
                const key = j.status_pesanan === 'revisi' ? 'revisi' : j.status;
                const st = STATUS_JOB[key] ?? { label: key, cls: 'badge-muted' };
                return (
                  <li key={j.id_job}>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <strong>
                          <Link to="/dashboard/dosen/penerjemahan">{j.pemohon}</Link>
                        </strong>
                        <span className={`badge ${st.cls}`}>{st.label}</span>
                      </div>
                      <span>
                        {j.jenis_dokumen ? `${j.jenis_dokumen} · ` : ''}
                        {j.bahasa || 'Terjemahan dokumen'}
                      </span>
                      {j.tenggat && (
                        <span style={{ display: 'block', marginTop: 2 }}>
                          {j.waktu.label} · tenggat {formatTanggal(j.waktu.tenggat, { day: 'numeric', month: 'short', year: 'numeric' })}
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState icon="languages" title="Belum ada job order" text="Pesanan terjemahan yang ditugaskan kepada Anda akan muncul di sini." />
          )}
        </section>
      </div>

      {/* ---------- Baris 2: Jadwal minggu ini (2) & Perlu ditindaklanjuti (1) ---------- */}
      <div className="dash-grid cols-2-1" style={{ alignItems: 'stretch' }}>
        <ChartCard
          title="Jadwal minggu ini"
          subtitle={`${formatTanggal(minggu.mulai, { day: 'numeric', month: 'long' })} – ${formatTanggal(minggu.selesai)} · arahkan kursor ke blok untuk detail`}
          icon="calendar"
          className="timeline-card"
          action={
            <span className="timeline-legend">
              <i className="legend-dot is-mengajar" /> Mengajar UPT
              <i className="legend-dot is-kegiatan" /> Kegiatan pribadi
            </span>
          }
          table={{
            columns: ['Hari', 'Jam', 'Kegiatan'],
            rows: [...itemTimeline]
              .sort((a, b) => (a.tanggal + a.jam_mulai).localeCompare(b.tanggal + b.jam_mulai))
              .map((it) => [formatTanggal(it.tanggal, { weekday: 'short', day: 'numeric', month: 'short' }), `${it.jam_mulai}–${it.jam_selesai}`, `${it.title}${it.jenis === 'kegiatan' ? ' (pribadi)' : ''}`]),
          }}
        >
          <WeekTimeline days={hariMinggu} items={itemTimeline} />
        </ChartCard>

        <section className="panel">
          <header className="panel-head">
            <div className="panel-title-wrap">
              <span className="icon-tile icon-tile-accent"><Icon name="clipboard" /></span>
              <div>
                <h2 className="panel-title">Perlu ditindaklanjuti</h2>
                <p className="panel-sub">{jumlahTugas ? `${jumlahTugas} tugas tertunda` : 'Semua tugas beres'}</p>
              </div>
            </div>
          </header>
          {jumlahTugas ? (
            <ul className="todo-list">
              {tugas.presensi_belum.slice(0, 4).map((p) => (
                <li key={`p${p.id_pertemuan}`}>
                  <span className="todo-icon"><Icon name="qr" size={15} /></span>
                  <div>
                    <strong><Link to={`/dashboard/dosen/kelas/${p.id_kelas}/presensi/${p.id_pertemuan}`}>Presensi belum dicatat</Link></strong>
                    <span>{p.nama_kelas} · P{p.pertemuan_ke} · {formatTanggal(p.tanggal, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
                  </div>
                </li>
              ))}
              {tugas.presensi_belum.length > 4 && <li className="todo-more">+{tugas.presensi_belum.length - 4} pertemuan lain belum dicatat presensinya</li>}
              {tugas.nilai_belum.map((n) => (
                <li key={`n${n.id_kelas}`}>
                  <span className="todo-icon"><Icon name="clipboard" size={15} /></span>
                  <div>
                    <strong><Link to={`/dashboard/dosen/kelas/${n.id_kelas}?tab=nilai`}>{n.belum} nilai pelatihan belum diinput</Link></strong>
                    <span>{n.nama_kelas}</span>
                  </div>
                </li>
              ))}
              {toeflPerluDinilai.map((s) => (
                <li key={`t${s.id_sesi}`}>
                  <span className="todo-icon"><Icon name="graduation" size={15} /></span>
                  <div>
                    <strong><Link to={`/dashboard/dosen/toefl/sesi/${s.id_sesi}/nilai`}>{s.belum_dinilai} nilai TOEFL belum diinput</Link></strong>
                    <span>{s.nama_sesi}{s.tanggal ? ` · ${formatTanggal(s.tanggal, { day: 'numeric', month: 'short' })}` : ''}</span>
                  </div>
                </li>
              ))}
              {jobAktif.map((j) => (
                <li key={`j${j.id_job}`}>
                  <span className={`todo-icon ${j.status_pesanan === 'revisi' ? 'is-warn' : ''}`}><Icon name="languages" size={15} /></span>
                  <div>
                    <strong>
                      <Link to="/dashboard/dosen/penerjemahan">
                        {j.status_pesanan === 'revisi' ? 'Revisi terjemahan' : j.status === 'ditugaskan' ? 'Job order terjemahan baru' : 'Terjemahan dalam pengerjaan'}
                      </Link>
                    </strong>
                    <span>{j.pemohon}{j.bahasa ? ` · ${j.bahasa}` : ''}{j.waktu ? ` · ${j.waktu.label} (tenggat ${formatTanggal(j.waktu.tenggat, { day: 'numeric', month: 'short' })})` : ''}</span>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon="checkCircle" title="Tidak ada tugas tertunda" text="Semua presensi, penilaian, dan job order sudah terpantau." />
          )}
        </section>
      </div>

      {/* ---------- Baris 3: Tren kehadiran (2) & Evaluasi kuesioner (1) ---------- */}
      <div className="dash-grid cols-2-1" style={{ alignItems: 'stretch' }}>
        <ChartCard
          title="Tren kehadiran per pertemuan"
          subtitle={kelasAktifTren ? `${kelasAktifTren.nama_kelas} · ${kelasAktifTren.peserta} peserta terverifikasi` : 'Pertemuan yang sudah berlangsung'}
          icon="chart"
          action={
            kelasAdaSesi.length > 1 && (
              <select className="input input-plain select select-sm" value={kelasAktifTren?.id_kelas} onChange={(e) => setKelasTren(Number(e.target.value))} aria-label="Pilih kelas">
                {kelasAdaSesi.map((k) => <option key={k.id_kelas} value={k.id_kelas}>{k.nama_kelas}</option>)}
              </select>
            )
          }
          table={{ columns: ['Pertemuan', 'Kehadiran'], rows: dataTren.map((d) => [d.tip, d.value === null ? 'Belum dicatat' : `${d.value}%`]) }}
        >
          {dataTren.length ? (
            <LineChart data={dataTren} label="Tren kehadiran per pertemuan" />
          ) : (
            <EmptyState icon="chart" title="Belum ada pertemuan yang selesai" />
          )}
        </ChartCard>

        <section className="panel">
          <header className="panel-head">
            <div className="panel-title-wrap">
              <span className="icon-tile"><Icon name="award" /></span>
              <div>
                <h2 className="panel-title">Evaluasi kuesioner</h2>
                <p className="panel-sub">{kuesioner.total_responden} responden anonim</p>
              </div>
            </div>
            <Link to="/dashboard/dosen/kuesioner" className="chip-btn">Detail <Icon name="arrowRight" size={14} /></Link>
          </header>
          {kuesioner.total_responden > 0 ? (
            <div style={{ display: 'grid', gap: 14 }}>
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
                <div>
                  <strong style={{ fontSize: 28, lineHeight: 1.1, color: 'var(--ink-900)' }}>
                    {kuesioner.rata_rata !== null ? String(kuesioner.rata_rata).replace('.', ',') : '—'}
                  </strong>
                  <span style={{ color: 'var(--ink-500)', fontSize: 13 }}> / 5,00</span>
                </div>
                <span className="badge badge-success">Rata-rata skor</span>
              </div>
              <div style={{ height: 8, borderRadius: 999, background: 'var(--surface-2, #eef2f1)', overflow: 'hidden' }}>
                <div
                  style={{
                    height: '100%',
                    width: `${Math.min(100, Math.round(((kuesioner.rata_rata ?? 0) / 5) * 100))}%`,
                    background: 'var(--brand-600)',
                    borderRadius: 999,
                  }}
                />
              </div>
              {kuesioner.komentar_terbaru.length > 0 ? (
                <ul className="todo-list">
                  {kuesioner.komentar_terbaru.map((k) => (
                    <li key={k.id_kuesioner}>
                      <span className="todo-icon"><Icon name="chat" size={14} /></span>
                      <div>
                        <strong style={{ fontWeight: 500 }}>&ldquo;{k.komentar}&rdquo;</strong>
                        <span>{k.nama_kelas || 'Pelatihan'} · {formatTanggal(k.tanggal, { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="field-hint" style={{ margin: 0 }}>Belum ada komentar tertulis dari peserta.</p>
              )}
            </div>
          ) : (
            <EmptyState icon="award" title="Belum ada evaluasi" text="Skor dan masukan anonim dari peserta pelatihan akan muncul di sini." />
          )}
        </section>
      </div>
    </>
  );
}

export default DosenDashboard;
