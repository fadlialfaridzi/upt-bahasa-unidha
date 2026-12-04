import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../../services/api.js';
import Icon from '../../../components/ui/Icon.jsx';
import Modal from '../../../components/ui/Modal.jsx';
import { EmptyState, PageHeader } from '../../../components/dashboard/Widgets.jsx';
import DetailPesertaToeflModal, { kategoriPeserta } from './DetailPesertaToeflModal.jsx';

const STATUS_SESI = {
  terbuka: { label: 'Pendaftaran dibuka', badge: 'badge-success' },
  menunggu_override: { label: 'Menunggu persetujuan', badge: 'badge-warning' },
  ujian_dibuka: { label: 'Ujian dibuka', badge: 'badge-accent' },
  dijadwalkan: { label: 'Terjadwal', badge: 'badge-accent' },
  selesai: { label: 'Selesai', badge: 'badge-muted' },
  dibatalkan: { label: 'Dibatalkan', badge: 'badge-danger' },
};

const STATUS_PEMBAYARAN = {
  lunas: { label: 'Lunas', badge: 'badge-success' },
  menunggu_verifikasi: { label: 'Menunggu verifikasi', badge: 'badge-warning' },
  menunggu_pembayaran: { label: 'Belum dibayar', badge: 'badge-warning' },
  ditolak: { label: 'Bukti ditolak', badge: 'badge-danger' },
  kedaluwarsa: { label: 'Kedaluwarsa', badge: 'badge-muted' },
  dibatalkan: { label: 'Dibatalkan', badge: 'badge-muted' },
  belum_terbit: { label: 'Tagihan belum terbit', badge: 'badge-muted' },
};

const FILTER_PEMBAYARAN = [
  { value: 'lunas', label: 'Lunas' },
  { value: 'menunggu_verifikasi', label: 'Menunggu verifikasi' },
  { value: 'ditolak', label: 'Ditolak' },
];

const STATUS_RIWAYAT = {
  menunggu: { label: 'Bukti diunggah', badge: 'badge-warning' },
  ditolak: { label: 'Bukti ditolak', badge: 'badge-danger' },
  terverifikasi: { label: 'Pembayaran disetujui', badge: 'badge-success' },
};

const STATUS_KEHADIRAN = {
  hadir: { label: 'Hadir', badge: 'badge-success' },
  izin: { label: 'Izin', badge: 'badge-warning' },
  sakit: { label: 'Sakit', badge: 'badge-warning' },
  alpha: { label: 'Tidak hadir', badge: 'badge-danger' },
};

const formatTanggal = (value, options = {}) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    ...options,
  }).format(date);
};

const formatRupiah = (value) => new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
}).format(Number(value || 0));

const formatTanggalWaktu = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
};

const getStatusPembayaran = (item) => {
  const tagihan = item.tagihan;
  const pembayaran = tagihan?.pembayaran?.[0];
  if (item.status === 'dibatalkan' || tagihan?.status === 'dibatalkan') return { key: 'dibatalkan', ...STATUS_PEMBAYARAN.dibatalkan };
  if (tagihan?.status === 'lunas' || item.status === 'terverifikasi') return { key: 'lunas', ...STATUS_PEMBAYARAN.lunas };
  if (pembayaran?.status === 'ditolak') return { key: 'ditolak', ...STATUS_PEMBAYARAN.ditolak };
  if (tagihan?.status === 'menunggu_verifikasi' || pembayaran?.status === 'menunggu') {
    return { key: 'menunggu_verifikasi', ...STATUS_PEMBAYARAN.menunggu_verifikasi };
  }
  if (!tagihan) return { key: 'belum_terbit', ...STATUS_PEMBAYARAN.belum_terbit };
  if (tagihan.status === 'kedaluwarsa') return { key: 'kedaluwarsa', ...STATUS_PEMBAYARAN.kedaluwarsa };
  return { key: 'menunggu_pembayaran', ...STATUS_PEMBAYARAN.menunggu_pembayaran };
};

function ManajemenPendaftarToeflPage() {
  const [sesi, setSesi] = useState([]);
  const [filterSesi, setFilterSesi] = useState({ q: '', status: '' });
  const [filterPendaftar, setFilterPendaftar] = useState({ q: '', pembayaran: '' });
  const [selectedId, setSelectedId] = useState(null);
  const [pendaftar, setPendaftar] = useState([]);
  const [loadingSesi, setLoadingSesi] = useState(true);
  const [loadingPendaftar, setLoadingPendaftar] = useState(false);
  const [errorSesi, setErrorSesi] = useState('');
  const [errorPendaftar, setErrorPendaftar] = useState('');
  const [detailTarget, setDetailTarget] = useState(null);
  const [riwayatTarget, setRiwayatTarget] = useState(null);
  const [riwayatPembayaran, setRiwayatPembayaran] = useState([]);
  const [loadingRiwayat, setLoadingRiwayat] = useState(false);
  const [errorRiwayat, setErrorRiwayat] = useState('');
  const [buktiPreview, setBuktiPreview] = useState(null);
  const [loadingBuktiId, setLoadingBuktiId] = useState(null);
  const [errorBukti, setErrorBukti] = useState('');
  const pendaftarRequest = useRef(0);

  const loadSesi = useCallback(async () => {
    setLoadingSesi(true);
    setErrorSesi('');
    try {
      const params = {
        q: filterSesi.q.trim() || undefined,
        status: filterSesi.status || undefined,
      };
      const response = await api.get('/toefl/kuota', { params });
      setSesi(Array.isArray(response.data?.data) ? response.data.data : []);
    } catch (error) {
      setErrorSesi(error.response?.data?.message || 'Gagal memuat daftar sesi TOEFL.');
    } finally {
      setLoadingSesi(false);
    }
  }, [filterSesi]);

  useEffect(() => {
    const timer = setTimeout(loadSesi, filterSesi.q ? 300 : 0);
    return () => clearTimeout(timer);
  }, [loadSesi, filterSesi.q]);

  const selected = useMemo(
    () => sesi.find((item) => item.id_sesi === selectedId) || null,
    [sesi, selectedId],
  );

  const loadPendaftar = useCallback(async () => {
    const requestId = ++pendaftarRequest.current;
    if (!selected?.id_sesi) {
      setPendaftar([]);
      setLoadingPendaftar(false);
      setErrorPendaftar('');
      return;
    }
    setLoadingPendaftar(true);
    setErrorPendaftar('');
    setPendaftar([]);
    try {
      const response = await api.get(`/toefl/sesi/${selected.id_sesi}/pendaftar`);
      if (requestId === pendaftarRequest.current) {
        setPendaftar(Array.isArray(response.data?.data) ? response.data.data : []);
      }
    } catch (error) {
      if (requestId === pendaftarRequest.current) {
        setErrorPendaftar(error.response?.data?.message || 'Gagal memuat daftar pendaftar sesi.');
      }
    } finally {
      if (requestId === pendaftarRequest.current) setLoadingPendaftar(false);
    }
  }, [selected?.id_sesi]);

  useEffect(() => {
    loadPendaftar();
  }, [loadPendaftar]);

  useEffect(() => {
    if (!riwayatTarget) return undefined;
    let aktif = true;
    setLoadingRiwayat(true);
    setErrorRiwayat('');
    setRiwayatPembayaran([]);
    api.get(`/toefl/pendaftaran/${riwayatTarget.id_pendaftaran}/riwayat-pembayaran`)
      .then((response) => {
        if (aktif) setRiwayatPembayaran(Array.isArray(response.data?.data) ? response.data.data : []);
      })
      .catch((error) => {
        if (aktif) setErrorRiwayat(error.response?.data?.message || 'Gagal memuat riwayat pembayaran.');
      })
      .finally(() => {
        if (aktif) setLoadingRiwayat(false);
      });
    return () => {
      aktif = false;
    };
  }, [riwayatTarget]);

  useEffect(() => {
    if (!buktiPreview?.url) return undefined;
    return () => URL.revokeObjectURL(buktiPreview.url);
  }, [buktiPreview]);

  const lihatBuktiRiwayat = async (item) => {
    setLoadingBuktiId(item.id_riwayat);
    setErrorBukti('');
    try {
      const response = await api.get(
        `/toefl/pendaftaran/${riwayatTarget.id_pendaftaran}/riwayat-pembayaran/${item.id_riwayat}/bukti`,
        { responseType: 'blob' },
      );
      setBuktiPreview({
        url: URL.createObjectURL(response.data),
        type: response.data.type,
      });
    } catch (error) {
      setErrorBukti(error.response?.status === 404
        ? 'File bukti tidak tersedia di server. Catatan aktivitas tetap tersimpan.'
        : 'Gagal membuka bukti pembayaran.');
    } finally {
      setLoadingBuktiId(null);
    }
  };

  const tutupRiwayat = () => {
    setRiwayatTarget(null);
    setBuktiPreview(null);
    setErrorBukti('');
  };

  // Daftar yang lama ikut tertutup saat pindah sesi, jadi baris yang diklik bisa
  // bergeser keluar layar. Gulir secukupnya agar baris tersebut tetap terlihat.
  const toggleSesi = (idSesi) => {
    if (idSesi === selectedId) {
      setSelectedId(null);
    } else {
      setSelectedId(idSesi);
      setFilterPendaftar({ q: '', pembayaran: '' });
    }
    requestAnimationFrame(() => {
      document.getElementById(`baris-sesi-toefl-${idSesi}`)?.scrollIntoView({ block: 'nearest' });
    });
  };

  const ringkasanPendaftar = useMemo(() => {
    const status = pendaftar.map((item) => getStatusPembayaran(item).key);
    const lunas = status.filter((value) => value === 'lunas').length;
    const ditindaklanjuti = status.filter((value) => [
      'menunggu_verifikasi',
      'menunggu_pembayaran',
      'ditolak',
    ].includes(value)).length;
    const sudahDinilai = pendaftar.filter((item) => item.skor_toefl !== null && item.skor_toefl !== undefined).length;
    return { total: pendaftar.length, lunas, ditindaklanjuti, sudahDinilai };
  }, [pendaftar]);

  const daftarPendaftar = useMemo(() => {
    const query = filterPendaftar.q.trim().toLowerCase();
    return pendaftar.filter((item) => {
      const nama = item.pengguna?.nama_lengkap?.toLowerCase() || '';
      const email = item.pengguna?.email?.toLowerCase() || '';
      const nim = item.pengguna?.nim?.toLowerCase() || '';
      const prodi = item.pengguna?.program_studi?.toLowerCase() || '';
      const matchQuery = !query || [nama, email, nim, prodi].some((value) => value.includes(query));
      const matchPayment = !filterPendaftar.pembayaran
        || getStatusPembayaran(item).key === filterPendaftar.pembayaran;
      return matchQuery && matchPayment;
    });
  }, [pendaftar, filterPendaftar]);

  const detailPendaftar = selected && (
    <section className="toefl-manager-detail" id="detail-pendaftar-toefl" aria-label={`Pendaftar ${selected.nama_sesi}`}>
      <header className="toefl-manager-session-heading">
        <div>
          <p className="eyebrow">Pemantauan pendaftar</p>
          <h2>{selected.nama_sesi}</h2>
          <p className="cell-sub">
            {formatTanggal(selected.tanggal)} · {selected.ruang || 'Lokasi belum ditentukan'}
          </p>
        </div>
      </header>

      <div className="nilai-stat-strip toefl-manager-stats">
        <div className="nilai-stat-box">
          <span>Total pendaftar</span>
          <strong>{ringkasanPendaftar.total}</strong>
          <small>Peserta yang tercatat pada sesi ini</small>
        </div>
        <div className="nilai-stat-box">
          <span>Pembayaran lunas</span>
          <strong>{ringkasanPendaftar.lunas}</strong>
          <small>Pembayaran sudah terverifikasi</small>
        </div>
        <div className="nilai-stat-box">
          <span>Perlu tindak lanjut pembayaran</span>
          <strong>{ringkasanPendaftar.ditindaklanjuti}</strong>
          <small>Belum bayar, menunggu verifikasi, atau ditolak</small>
        </div>
        <div className="nilai-stat-box">
          <span>Nilai sudah diinput</span>
          <strong>{ringkasanPendaftar.sudahDinilai}</strong>
          <small>Skor TOEFL telah tersimpan</small>
        </div>
      </div>

      <section className="panel">
        <header className="panel-head">
          <div>
            <h2 className="panel-title">Daftar pendaftar</h2>
            <p className="panel-sub">
              Pendaftar tercatat setelah formulir dikirim dan tagihan dibuat. Statusnya menjadi terverifikasi setelah pembayaran disetujui.
            </p>
          </div>
          <span className="badge badge-muted">{daftarPendaftar.length} dari {pendaftar.length}</span>
        </header>
        <div className="panel-body">
          <div className="toolbar toefl-manager-filter">
            <div className="input-wrap toolbar-search">
              <Icon name="search" size={18} className="input-icon" />
              <input
                className="input"
                placeholder="Cari nama, NIM, email, atau program studi"
                value={filterPendaftar.q}
                onChange={(event) => setFilterPendaftar((value) => ({ ...value, q: event.target.value }))}
                aria-label="Cari pendaftar TOEFL"
              />
            </div>
            <select
              className="input input-plain select"
              value={filterPendaftar.pembayaran}
              onChange={(event) => setFilterPendaftar((value) => ({ ...value, pembayaran: event.target.value }))}
              aria-label="Filter status pembayaran"
            >
              <option value="">Semua pembayaran</option>
              {FILTER_PEMBAYARAN.map((status) => (
                <option key={status.value} value={status.value}>{status.label}</option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn-soft btn-sm"
              onClick={loadPendaftar}
              disabled={loadingPendaftar}
            >
              <Icon name="refresh" size={15} /> Muat ulang
            </button>
          </div>

          {loadingPendaftar ? (
            <p className="table-message">Memuat data pendaftar...</p>
          ) : errorPendaftar ? (
            <div className="table-message" role="alert">
              <p>{errorPendaftar}</p>
              <button type="button" className="btn btn-soft btn-sm" onClick={loadPendaftar}>Coba lagi</button>
            </div>
          ) : daftarPendaftar.length === 0 ? (
            <EmptyState
              icon="users"
              title={pendaftar.length ? 'Tidak ada pendaftar yang cocok' : 'Belum ada pendaftar'}
              text={pendaftar.length ? 'Ubah kata kunci atau filter pembayaran.' : 'Peserta yang mendaftar pada sesi ini akan muncul di sini.'}
            />
          ) : (
            <div
              className="table-wrap toefl-manager-table-wrap"
              role="region"
              aria-label="Daftar pendaftar TOEFL"
              tabIndex={0}
            >
              <table className="table toefl-manager-applicants-table">
                <thead>
                  <tr>
                    <th>Peserta</th>
                    <th>Nomor induk / unit</th>
                    <th>Status pembayaran</th>
                    <th>Kehadiran</th>
                    <th>Nilai TOEFL</th>
                    <th>Tanggal daftar</th>
                    <th>Riwayat</th>
                  </tr>
                </thead>
                <tbody>
                  {daftarPendaftar.map((item) => {
                    const payment = getStatusPembayaran(item);
                    const attendance = STATUS_KEHADIRAN[item.status_kehadiran];
                    const score = item.skor_toefl;
                    return (
                      <tr key={item.id_pendaftaran}>
                        <td>
                          <p className="cell-title">{item.pengguna?.nama_lengkap || 'Nama tidak tersedia'}</p>
                          <p className="cell-sub">{item.pengguna?.email || '—'}</p>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4, flexWrap: 'wrap' }}>
                            <span className={`badge ${kategoriPeserta(item.pengguna?.tipe_pengguna).badge}`}>
                              {kategoriPeserta(item.pengguna?.tipe_pengguna).label}
                            </span>
                            <button
                              type="button"
                              className="link-btn"
                              aria-label={`Lihat detail peserta ${item.pengguna?.nama_lengkap || ''}`}
                              onClick={() => setDetailTarget(item)}
                            >
                              Detail peserta
                            </button>
                          </div>
                        </td>
                        <td>
                          <p>{item.pengguna?.nim || '—'}</p>
                          <p className="cell-sub">{item.pengguna?.program_studi || '—'}</p>
                        </td>
                        <td>
                          <span className={`badge ${payment.badge}`}>{payment.label}</span>
                          {item.tagihan?.kode_tagihan && (
                            <p className="cell-sub toefl-manager-invoice">
                              {item.tagihan.kode_tagihan} · {formatRupiah(item.tagihan.total_tagihan)}
                            </p>
                          )}
                        </td>
                        <td>
                          <span className={`badge ${attendance?.badge || 'badge-muted'}`}>
                            {attendance?.label || 'Belum absen'}
                          </span>
                        </td>
                        <td>
                          {score === null || score === undefined ? (
                            <span className="badge badge-warning">Belum diinput</span>
                          ) : (
                            <>
                              <strong>{Number(score).toLocaleString('id-ID')}</strong>
                              <p className="cell-sub">
                                {item.status_kelulusan === 'lulus' ? 'Lulus' : item.status_kelulusan === 'tidak_lulus' ? 'Tidak lulus' : 'Status belum ditetapkan'}
                              </p>
                            </>
                          )}
                        </td>
                        <td className="nowrap">{formatTanggal(item.tanggal_daftar)}</td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-soft btn-sm"
                            onClick={() => {
                              setBuktiPreview(null);
                              setRiwayatTarget(item);
                            }}
                          >
                            Riwayat
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </section>
  );

  return (
    <>
      <PageHeader
        eyebrow="TOEFL / Administrasi ujian"
        title="Manajemen Pendaftar TOEFL"
        subtitle="Pantau status pembayaran, kehadiran, dan progres input nilai peserta untuk setiap sesi TOEFL."
        action={(
          <div className="toolbar toefl-manager-actions">
            <Link to="/dashboard/admin/pembayaran" className="btn btn-soft">
              <Icon name="wallet" size={17} /> Validasi pembayaran
            </Link>
            <Link to="/dashboard/admin/toefl/nilai" className="btn btn-primary">
              <Icon name="clipboard" size={17} /> Pengelolaan nilai
            </Link>
          </div>
        )}
      />

      <section className="panel">
        <header className="panel-head">
          <div>
            <h2 className="panel-title">Pilih sesi TOEFL</h2>
            <p className="panel-sub">Pilih sesi untuk melihat data pembayaran, kehadiran, dan nilai pendaftarnya tepat di bawah sesi tersebut.</p>
          </div>
          <span className="badge badge-muted">{sesi.length} sesi</span>
        </header>
        <div className="panel-body">
          <div className="toolbar">
            <div className="input-wrap toolbar-search">
              <Icon name="search" size={18} className="input-icon" />
              <input
                className="input"
                placeholder="Cari nama sesi atau lokasi"
                value={filterSesi.q}
                onChange={(event) => setFilterSesi((value) => ({ ...value, q: event.target.value }))}
                aria-label="Cari sesi TOEFL"
              />
            </div>
            <select
              className="input input-plain select"
              value={filterSesi.status}
              onChange={(event) => setFilterSesi((value) => ({ ...value, status: event.target.value }))}
              aria-label="Filter status sesi"
            >
              <option value="">Semua status</option>
              {Object.entries(STATUS_SESI).map(([value, status]) => (
                <option key={value} value={value}>{status.label}</option>
              ))}
            </select>
            <button type="button" className="btn btn-soft btn-sm" onClick={loadSesi} disabled={loadingSesi}>
              <Icon name="refresh" size={15} /> Muat ulang
            </button>
          </div>

          {loadingSesi ? (
            <p className="table-message">Memuat daftar sesi TOEFL...</p>
          ) : errorSesi ? (
            <div className="table-message" role="alert">
              <p>{errorSesi}</p>
              <button type="button" className="btn btn-soft btn-sm" onClick={loadSesi}>Coba lagi</button>
            </div>
          ) : sesi.length === 0 ? (
            <EmptyState icon="graduation" title="Belum ada sesi TOEFL" text="Tambahkan sesi TOEFL di menu Kelola Sesi." />
          ) : (
            <div
              className="table-wrap toefl-manager-table-wrap toefl-manager-sesi-wrap"
              role="region"
              aria-label="Daftar sesi TOEFL"
              tabIndex={0}
            >
              <table className="table">
                <thead>
                  <tr>
                    <th>Sesi ujian</th>
                    <th>Kuota &amp; pendaftar</th>
                    <th>Status sesi</th>
                    <th className="actions">Pendaftar</th>
                  </tr>
                </thead>
                <tbody>
                  {sesi.map((item) => {
                    const status = STATUS_SESI[item.status] || STATUS_SESI.terbuka;
                    const total = item.jumlah_pendaftar ?? 0;
                    const kapasitas = item.kuota_maks || 0;
                    const persen = kapasitas ? Math.min(100, Math.round((total / kapasitas) * 100)) : 0;
                    const terbuka = selected?.id_sesi === item.id_sesi;
                    return (
                      <Fragment key={item.id_sesi}>
                        <tr id={`baris-sesi-toefl-${item.id_sesi}`} className={`toefl-manager-sesi-row${terbuka ? ' row-selected' : ''}`}>
                          <td>
                            <p className="cell-title">{item.nama_sesi}</p>
                            <p className="cell-sub">
                              {formatTanggal(item.tanggal)} · {item.ruang || 'Lokasi belum ditentukan'}
                            </p>
                          </td>
                          <td>
                            <p><strong>{total}</strong> / {kapasitas} pendaftar</p>
                            <div className="progress" aria-hidden="true"><span style={{ width: `${persen}%` }} /></div>
                            <p className="cell-sub">
                              {item.jumlah_terverifikasi ?? 0} lunas · {item.jumlah_menunggu ?? 0} belum terverifikasi
                            </p>
                          </td>
                          <td><span className={`badge ${status.badge}`}>{status.label}</span></td>
                          <td className="actions">
                            <button
                              type="button"
                              className={`btn btn-sm ${terbuka ? 'btn-primary' : 'btn-soft'}`}
                              onClick={() => toggleSesi(item.id_sesi)}
                              aria-expanded={terbuka}
                              aria-controls={terbuka ? 'detail-pendaftar-toefl' : undefined}
                            >
                              {terbuka ? 'Tutup pendaftar' : 'Lihat pendaftar'}
                            </button>
                          </td>
                        </tr>
                        {terbuka && (
                          <tr className="toefl-manager-detail-row">
                            <td colSpan={4}>{detailPendaftar}</td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {detailTarget && (
        <DetailPesertaToeflModal pendaftaran={detailTarget} onClose={() => setDetailTarget(null)} />
      )}

      {riwayatTarget && (
        <Modal
          title="Riwayat pembayaran"
          subtitle={`${riwayatTarget.pengguna?.nama_lengkap || 'Peserta'} · ${riwayatTarget.tagihan?.kode_tagihan || 'Tagihan TOEFL'}`}
          onClose={tutupRiwayat}
          size="lg"
        >
          {loadingRiwayat ? (
            <p className="toefl-payment-history-message">Memuat riwayat pembayaran…</p>
          ) : errorRiwayat ? (
            <p className="toefl-payment-history-error" role="alert">{errorRiwayat}</p>
          ) : riwayatPembayaran.length === 0 ? (
            <EmptyState
              icon="file"
              title="Belum ada riwayat pembayaran"
              text="Aktivitas unggah dan verifikasi bukti pembayaran akan tampil di sini."
            />
          ) : (
            <ol className="toefl-payment-history">
              {riwayatPembayaran.map((item) => {
                const status = STATUS_RIWAYAT[item.status] || STATUS_RIWAYAT.menunggu;
                return (
                  <li className="toefl-payment-history-item" key={item.id_riwayat}>
                    <div className="toefl-payment-history-heading">
                      <span className={`badge ${status.badge}`}>{status.label}</span>
                      <time dateTime={item.waktu}>{formatTanggalWaktu(item.waktu)}</time>
                    </div>
                    {item.nama_pelaku && <p className="cell-sub">Oleh {item.nama_pelaku}</p>}
                    {item.catatan && (
                      <p className="toefl-payment-history-note">
                        <strong>Catatan:</strong> {item.catatan}
                      </p>
                    )}
                    {item.bukti_tersedia ? (
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => lihatBuktiRiwayat(item)}
                        disabled={loadingBuktiId === item.id_riwayat}
                      >
                        {loadingBuktiId === item.id_riwayat ? 'Membuka…' : 'Lihat bukti'}
                      </button>
                    ) : item.status === 'menunggu' ? (
                      <p className="cell-sub">Bukti lama tidak tersimpan untuk pratinjau.</p>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          )}
          {errorBukti && <p className="toefl-payment-history-error" role="alert">{errorBukti}</p>}
          {buktiPreview && (
            <section className="toefl-payment-history-preview" aria-label="Pratinjau bukti pembayaran">
              {buktiPreview.type.startsWith('image/') ? (
                <img src={buktiPreview.url} alt="Bukti pembayaran TOEFL" />
              ) : buktiPreview.type === 'application/pdf' ? (
                <iframe src={buktiPreview.url} title="Bukti pembayaran TOEFL" />
              ) : (
                <a className="btn btn-outline" href={buktiPreview.url} target="_blank" rel="noreferrer">
                  Buka file bukti
                </a>
              )}
            </section>
          )}
        </Modal>
      )}
    </>
  );
}

export default ManajemenPendaftarToeflPage;
