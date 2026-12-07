import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { dashboardPathFor } from '../config/roles.js';
import { JENIS_PELATIHAN, TIPE_KELAS, formatRupiah, formatTanggal } from '../config/pelatihan.js';
import Icon from '../components/ui/Icon.jsx';
import './HomePage.css';

const SERVICES = [
  {
    key: 'toefl',
    icon: 'graduation',
    title: 'Tes TOEFL ITP',
    desc: 'Pilih sesi ujian yang tersedia, selesaikan pembayaran, dan unduh sertifikat digital resmi.',
    features: ['Jadwal & sisa kuota per sesi', 'Presensi QR & pengumuman skor', 'Sertifikat digital terverifikasi'],
    cta: 'Daftar TOEFL',
  },
  {
    key: 'pelatihan',
    icon: 'book',
    title: 'Kelas Pelatihan',
    desc: 'Program persiapan TOEFL, IELTS, dan Conversation bersama pengajar UPT Bahasa.',
    features: ['Pilihan kelas reguler & intensif', 'Forum kelas, materi & presensi QR', 'Opsi pembayaran lunas atau angsuran'],
    cta: 'Daftar Pelatihan',
  },
  {
    key: 'terjemahan',
    icon: 'languages',
    title: 'Jasa Penerjemahan',
    desc: 'Terjemahan dokumen akademik (ijazah, transkrip, abstrak, jurnal) dengan tarif transparan.',
    features: ['Estimasi biaya & waktu per halaman', 'Pantau progres pengerjaan langsung', 'Dukungan revisi hasil terjemahan'],
    cta: 'Ajukan Terjemahan',
  },
];

const STEPS = [
  { title: 'Buat akun', text: 'Daftar sekali menggunakan email kampus atau email pribadi.' },
  { title: 'Pilih layanan', text: 'Daftar sesi TOEFL, kelas pelatihan, atau ajukan penerjemahan.' },
  { title: 'Bayar & verifikasi', text: 'Bayar langsung di loket DAL Bank lalu unggah bukti bayar di portal.' },
  { title: 'Ikuti & pantau hasil', text: 'Ikuti jadwal layanan, lihat skor, atau unduh sertifikat digital.' },
];

const fmtJamIso = (iso) => {
  if (!iso) return null;
  const m = String(iso).match(/T(\d{2}:\d{2})/);
  return m ? `${m[1]} WIB` : null;
};

const MAX_OPEN_AWAL = 6;

function HomePage() {
  const { user } = useAuth();
  const [sesiToefl, setSesiToefl] = useState([]);
  const [kelasDibuka, setKelasDibuka] = useState([]);
  const [loadingInfo, setLoadingInfo] = useState(true);
  const [filterTab, setFilterTab] = useState('semua');
  const [tampilSemua, setTampilSemua] = useState(false);

  const portalPath = user ? dashboardPathFor(user.role) : '/login';
  const isPeserta = user?.role === 'peserta';

  useEffect(() => {
    let aktif = true;
    Promise.allSettled([
      api.get('/toefl/jadwal'),
      api.get('/kelas?status=dibuka'),
    ]).then(([resToefl, resKelas]) => {
      if (!aktif) return;
      if (resToefl.status === 'fulfilled') {
        setSesiToefl(Array.isArray(resToefl.value.data?.data) ? resToefl.value.data.data : []);
      }
      if (resKelas.status === 'fulfilled') {
        setKelasDibuka(Array.isArray(resKelas.value.data?.data) ? resKelas.value.data.data : []);
      }
      setLoadingInfo(false);
    });
    return () => { aktif = false; };
  }, []);

  const totalTerbuka = sesiToefl.length + kelasDibuka.length;

  // Arahkan langsung ke portal resmi (bukan halaman publik lama)
  const serviceHref = (key) => {
    if (!user) return '/login';
    if (!isPeserta) return portalPath;
    if (key === 'toefl') return '/dashboard/mahasiswa/toefl';
    if (key === 'pelatihan') return '/dashboard/mahasiswa/pelatihan';
    return '/dashboard/mahasiswa/terjemahan';
  };

  const serviceStatusLabel = (key) => {
    if (loadingInfo) return null;
    if (key === 'toefl') return sesiToefl.length > 0 ? `${sesiToefl.length} sesi dibuka` : 'Belum ada sesi';
    if (key === 'pelatihan') return kelasDibuka.length > 0 ? `${kelasDibuka.length} kelas dibuka` : 'Belum ada kelas';
    return 'Buka setiap hari kerja';
  };

  const pengumumanTeks = loadingInfo
    ? 'Memuat informasi pendaftaran sesi Tes TOEFL dan kelas pelatihan terbaru...'
    : totalTerbuka > 0
      ? `Pendaftaran sedang dibuka: ${[
        sesiToefl.length ? `${sesiToefl.length} sesi Tes TOEFL` : null,
        kelasDibuka.length ? `${kelasDibuka.length} kelas pelatihan` : null,
      ].filter(Boolean).join(' dan ')} siap menerima pendaftar.`
      : 'Belum ada sesi TOEFL atau kelas pelatihan yang membuka pendaftaran saat ini. Layanan penerjemahan & validasi sertifikat tetap tersedia.';

  const itemsToefl = (filterTab === 'semua' || filterTab === 'toefl')
    ? sesiToefl.map((s) => ({ kind: 'toefl', key: `toefl-${s.id}`, data: s }))
    : [];
  const itemsKelas = (filterTab === 'semua' || filterTab === 'pelatihan')
    ? kelasDibuka.map((k) => ({ kind: 'pelatihan', key: `kelas-${k.id_kelas}`, data: k }))
    : [];
  const allOpenItems = [...itemsToefl, ...itemsKelas];
  const openItems = tampilSemua ? allOpenItems : allOpenItems.slice(0, MAX_OPEN_AWAL);
  const sisaTersembunyi = allOpenItems.length - openItems.length;
  const gridClass =
    openItems.length === 1
      ? 'open-grid is-single'
      : openItems.length === 2
        ? 'open-grid is-double'
        : 'open-grid';

  const pilihTab = (tab) => {
    setFilterTab(tab);
    setTampilSemua(false);
  };

  return (
    <>
      {/* 1. Hero + Status Live + Pengumuman */}
      <div className="container hero-wrap">
        <section className="hero">
          <div className="hero-inner">
            <div>
              <p className="hero-eyebrow">UPT Bahasa · Universitas Dharma Andalas</p>
              <h1>Layanan bahasa terpadu dalam satu portal resmi.</h1>
              <p className="hero-lead">
                Daftar tes TOEFL ITP, ikuti kelas pelatihan bahasa, ajukan penerjemahan dokumen, dan verifikasi
                keaslian sertifikat secara online.
              </p>
              <div className="hero-actions">
                <Link to={portalPath} className="btn btn-primary">
                  {user ? 'Buka dashboard' : 'Masuk ke portal'}
                  <Icon name="arrowRight" size={18} />
                </Link>
                <a href="#pendaftaran-dibuka" className="btn btn-ghost-light">
                  Lihat pendaftaran dibuka
                </a>
              </div>
            </div>

            <aside className="hero-card" aria-label="Status layanan saat ini">
              <div className="hero-card-head">
                <strong>Status layanan saat ini</strong>
                <span className="dot-label">{loadingInfo ? 'Memuat' : totalTerbuka > 0 ? `${totalTerbuka} dibuka` : 'Online'}</span>
              </div>
              <ul className="hero-live-list">
                <li>
                  <a href="#pendaftaran-dibuka" onClick={() => pilihTab('toefl')}>
                    <span><Icon name="graduation" size={16} /> Tes TOEFL ITP</span>
                    <strong>{loadingInfo ? '…' : sesiToefl.length > 0 ? `${sesiToefl.length} sesi dibuka` : 'Belum dibuka'}</strong>
                  </a>
                </li>
                <li>
                  <a href="#pendaftaran-dibuka" onClick={() => pilihTab('pelatihan')}>
                    <span><Icon name="book" size={16} /> Kelas Pelatihan</span>
                    <strong>{loadingInfo ? '…' : kelasDibuka.length > 0 ? `${kelasDibuka.length} kelas dibuka` : 'Belum dibuka'}</strong>
                  </a>
                </li>
                <li>
                  <Link to={serviceHref('terjemahan')}>
                    <span><Icon name="languages" size={16} /> Penerjemahan</span>
                    <strong>Tersedia</strong>
                  </Link>
                </li>
                <li>
                  <Link to="/validasi-sertifikat">
                    <span><Icon name="shield" size={16} /> Validasi Sertifikat</span>
                    <strong>Tanpa login</strong>
                  </Link>
                </li>
              </ul>
            </aside>
          </div>
        </section>

        <div className="announce" role="note">
          <Icon name="megaphone" size={18} />
          <span>{pengumumanTeks}</span>
          <a href="#pendaftaran-dibuka" aria-label="Lihat pendaftaran dibuka">
            <span>{totalTerbuka > 0 ? 'Daftar sekarang' : 'Lihat jadwal'}</span>
            <Icon name="arrowRight" size={18} />
          </a>
        </div>
      </div>

      {/* 2. Layanan Utama UPT Bahasa */}
      <section className="section" id="layanan">
        <div className="container">
          <div className="section-head">
            <div>
              <p className="eyebrow">Layanan utama</p>
              <h2 className="section-title">Tiga layanan inti UPT Bahasa</h2>
              <p className="section-sub">Semua proses pendaftaran, pembayaran, hingga hasil terpantau dari satu akun.</p>
            </div>
          </div>
          <div className="service-grid">
            {SERVICES.map((s) => {
              const statusText = serviceStatusLabel(s.key);
              return (
                <article className="card service-card" key={s.title}>
                  <div className="service-card-head">
                    <span className="icon-tile"><Icon name={s.icon} /></span>
                    {statusText && <span className="badge badge-muted">{statusText}</span>}
                  </div>
                  <h3>{s.title}</h3>
                  <p>{s.desc}</p>
                  <ul className="feature-list">
                    {s.features.map((f) => (
                      <li key={f}><Icon name="check" size={16} />{f}</li>
                    ))}
                  </ul>
                  <Link to={serviceHref(s.key)} className="btn btn-soft btn-block">
                    {user ? s.cta : `Masuk untuk ${s.cta.toLowerCase()}`} <Icon name="arrowRight" size={16} />
                  </Link>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* 3. Pendaftaran yang Sedang Dibuka (Live dari Database) */}
      <section className="section" id="pendaftaran-dibuka">
        <div className="container">
          <div className="section-head">
            <div>
              <p className="eyebrow">Pendaftaran terbuka</p>
              <h2 className="section-title">Jadwal yang sedang dibuka</h2>
              <p className="section-sub">Pilih sesi TOEFL atau kelas pelatihan yang tersedia dan daftar langsung melalui portal.</p>
            </div>
            <div className="open-filter-tabs" role="tablist" aria-label="Filter pendaftaran dibuka">
              <button
                type="button"
                role="tab"
                aria-selected={filterTab === 'semua'}
                className={`open-tab ${filterTab === 'semua' ? 'is-active' : ''}`}
                onClick={() => pilihTab('semua')}
              >
                Semua ({totalTerbuka})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={filterTab === 'toefl'}
                className={`open-tab ${filterTab === 'toefl' ? 'is-active' : ''}`}
                onClick={() => pilihTab('toefl')}
              >
                Tes TOEFL ({sesiToefl.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={filterTab === 'pelatihan'}
                className={`open-tab ${filterTab === 'pelatihan' ? 'is-active' : ''}`}
                onClick={() => pilihTab('pelatihan')}
              >
                Kelas Pelatihan ({kelasDibuka.length})
              </button>
            </div>
          </div>

          {loadingInfo ? (
            <div className="card open-empty">
              <p>Memuat jadwal pendaftaran yang sedang dibuka...</p>
            </div>
          ) : openItems.length > 0 ? (
            <>
            <div className={gridClass}>
              {openItems.map((item) => {
                if (item.kind === 'toefl') {
                  const s = item.data;
                  const kuota = Number(s.kuota) || 0;
                  const terisi = Number(s.kuotaTerisi) || 0;
                  const sisa = Math.max(0, kuota - terisi);
                  const pct = kuota > 0 ? Math.min(100, Math.round((terisi / kuota) * 100)) : 0;
                  const jam = fmtJamIso(s.waktu);
                  return (
                    <article className={`card open-card ${openItems.length === 1 ? 'is-featured' : ''}`} key={item.key}>
                      <div className="open-card-main">
                        <div className="open-card-top">
                          <span className="badge badge-muted">Tes TOEFL</span>
                          <span className={`badge ${sisa > 0 ? 'badge-success' : 'badge-danger'}`}>
                            {sisa > 0 ? `Sisa ${sisa} kursi` : 'Kuota penuh'}
                          </span>
                        </div>
                        <h3>{s.nama_sesi}</h3>
                        <ul className="open-meta">
                          <li>
                            <Icon name="calendar" size={15} />
                            <span>
                              {s.tanggal ? formatTanggal(s.tanggal, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : 'Tanggal menyusul'}
                              {jam ? ` · ${jam}` : ''}
                            </span>
                          </li>
                          {s.lokasi && (
                            <li>
                              <Icon name="pin" size={15} />
                              <span>{s.lokasi}</span>
                            </li>
                          )}
                        </ul>
                      </div>
                      <div className="open-card-side">
                        <div className="open-quota">
                          <div className="open-quota-head">
                            <span>Kuota terisi</span>
                            <strong>{terisi}/{kuota} peserta</strong>
                          </div>
                          <div className="open-quota-bar">
                            <span style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                        <div className="open-card-foot">
                          <div className="open-price">
                            <span>Biaya tes</span>
                            <strong>{formatRupiah(s.biaya)}</strong>
                          </div>
                          <Link to={serviceHref('toefl')} className="btn btn-primary btn-sm">
                            {user ? 'Daftar' : 'Masuk & Daftar'} <Icon name="arrowRight" size={15} />
                          </Link>
                        </div>
                      </div>
                    </article>
                  );
                }

                const k = item.data;
                const kuota = Number(k.kuota_maks) || 0;
                const terisi = Number(k.jumlah_peserta) || 0;
                const sisa = Math.max(0, kuota - terisi);
                const pct = kuota > 0 ? Math.min(100, Math.round((terisi / kuota) * 100)) : 0;
                return (
                  <article className={`card open-card ${openItems.length === 1 ? 'is-featured' : ''}`} key={item.key}>
                    <div className="open-card-main">
                      <div className="open-card-top">
                        <span className="badge badge-accent">{JENIS_PELATIHAN[k.jenis_pelatihan] ?? 'Pelatihan'}</span>
                        <span className={`badge ${sisa > 0 ? 'badge-success' : 'badge-danger'}`}>
                          {sisa > 0 ? `Sisa ${sisa} kursi` : 'Kuota penuh'}
                        </span>
                      </div>
                      <h3>{k.nama_kelas}</h3>
                      <ul className="open-meta">
                        <li>
                          <Icon name="book" size={15} />
                          <span>{TIPE_KELAS[k.tipe_kelas] ?? k.tipe_kelas} · {k.jumlah_pertemuan} pertemuan</span>
                        </li>
                        <li>
                          <Icon name="calendar" size={15} />
                          <span>
                            {k.tanggal_mulai
                              ? `Mulai ${formatTanggal(k.tanggal_mulai, { day: 'numeric', month: 'short', year: 'numeric' })}`
                              : 'Jadwal mulai menyusul'}
                          </span>
                        </li>
                        {k.pengajar?.length > 0 && (
                          <li>
                            <Icon name="users" size={15} />
                            <span>Pengajar: {k.pengajar.join(', ')}</span>
                          </li>
                        )}
                      </ul>
                    </div>
                    <div className="open-card-side">
                      <div className="open-quota">
                        <div className="open-quota-head">
                          <span>Kuota terisi</span>
                          <strong>{terisi}/{kuota} peserta</strong>
                        </div>
                        <div className="open-quota-bar">
                          <span style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                      <div className="open-card-foot">
                        <div className="open-price">
                          <span>Biaya pelatihan</span>
                          <strong>{formatRupiah(k.tarif)}</strong>
                        </div>
                        <Link to={serviceHref('pelatihan')} className="btn btn-primary btn-sm">
                          {user ? 'Daftar' : 'Masuk & Daftar'} <Icon name="arrowRight" size={15} />
                        </Link>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
            {allOpenItems.length > MAX_OPEN_AWAL && (
              <div className="open-more-wrap">
                <button
                  type="button"
                  className="btn btn-soft btn-sm"
                  onClick={() => setTampilSemua((v) => !v)}
                >
                  {tampilSemua ? 'Tampilkan lebih sedikit' : `Tampilkan semua (+${sisaTersembunyi} lainnya)`}
                </button>
              </div>
            )}
            </>
          ) : (
            <div className="card open-empty">
              <Icon name="calendar" size={24} />
              <strong>
                {filterTab === 'toefl'
                  ? 'Belum ada sesi Tes TOEFL yang dibuka'
                  : filterTab === 'pelatihan'
                    ? 'Belum ada kelas pelatihan yang dibuka'
                    : 'Belum ada pendaftaran yang sedang dibuka'}
              </strong>
              <p>Jadwal baru akan otomatis tampil di sini segera setelah dibuka oleh admin UPT Bahasa.</p>
            </div>
          )}
        </div>
      </section>

      {/* 4. Alur Pendaftaran */}
      <section className="section" id="alur">
        <div className="container">
          <div className="section-head">
            <div>
              <p className="eyebrow">Alur layanan</p>
              <h2 className="section-title">Empat langkah sederhana</h2>
              <p className="section-sub">Berlaku untuk pendaftaran tes TOEFL, kelas pelatihan, maupun penerjemahan.</p>
            </div>
          </div>
          <ol className="steps">
            {STEPS.map((s, i) => (
              <li className="card step" key={s.title}>
                <span className="step-num">{i + 1}</span>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </>
  );
}

export default HomePage;
