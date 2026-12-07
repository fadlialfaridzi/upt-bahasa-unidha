import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'react-toastify';
import api from '../../../services/api.js';
import Icon from '../../../components/ui/Icon.jsx';
import Modal from '../../../components/ui/Modal.jsx';
import Pagination from '../../../components/ui/Pagination.jsx';
import { EmptyState, PageHeader, StatGrid } from '../../../components/dashboard/Widgets.jsx';
import RelokasiPesertaToeflModal from './RelokasiPesertaToeflModal.jsx';

const FILTERS = [
  { value: 'diajukan', label: 'Menunggu keputusan' },
  { value: 'disetujui', label: 'Disetujui' },
  { value: 'ditolak', label: 'Ditolak' },
  { value: 'semua', label: 'Semua' },
];

const STATUS_META = {
  diajukan: { label: 'Menunggu keputusan', badge: 'badge-warning' },
  disetujui: { label: 'Disetujui', badge: 'badge-success' },
  ditolak: { label: 'Ditolak', badge: 'badge-danger' },
};

const SESI_STATUS_META = {
  terbuka: { label: 'Pendaftaran dibuka', badge: 'badge-success' },
  dijadwalkan: { label: 'Terjadwal', badge: 'badge-success' },
  menunggu_override: { label: 'Menunggu persetujuan', badge: 'badge-warning' },
};

const formatTanggal = (value) => {
  if (!value) return 'Tanggal belum ditentukan';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Tanggal belum ditentukan';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
};

const formatJam = (value) => {
  if (!value) return 'Waktu belum ditentukan';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Waktu belum ditentukan'
    : `${new Intl.DateTimeFormat('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'UTC',
    }).format(date)} WIB`;
};

const formatTanggalAjuan = (value) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Tanggal pengajuan tidak tersedia';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Jakarta',
  }).format(date);
};

function AdminPindahJadwalToeflPage() {
  const [pengajuan, setPengajuan] = useState([]);
  const [sesi, setSesi] = useState([]);
  const [riwayatRelokasi, setRiwayatRelokasi] = useState([]);
  const [tab, setTab] = useState('pengajuan');
  const [filter, setFilter] = useState('diajukan');
  const [searchRelokasi, setSearchRelokasi] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [pageSesi, setPageSesi] = useState(1);
  const [pageSizeSesi, setPageSizeSesi] = useState(10);
  const [pageRelokasi, setPageRelokasi] = useState(1);
  const [pageSizeRelokasi, setPageSizeRelokasi] = useState(10);
  const [loading, setLoading] = useState(true);
  const [sesiLoading, setSesiLoading] = useState(false);
  const [relokasiLoading, setRelokasiLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [sesiErrorMsg, setSesiErrorMsg] = useState('');
  const [relokasiErrorMsg, setRelokasiErrorMsg] = useState('');
  const [decisionTarget, setDecisionTarget] = useState(null);
  const [keputusan, setKeputusan] = useState('');
  const [relokasiTarget, setRelokasiTarget] = useState(null);
  const [catatan, setCatatan] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      setLoading(true);
      setErrorMsg('');
    }
    try {
      const response = await api.get('/toefl/pindah-jadwal/admin');
      setPengajuan(Array.isArray(response.data?.data) ? response.data.data : []);
      setErrorMsg('');
    } catch (error) {
      if (!silent) {
        const message = error.response?.data?.message || 'Gagal memuat pengajuan pindah jadwal TOEFL.';
        setErrorMsg(message);
        toast.error(message);
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  const loadSesi = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      setSesiLoading(true);
      setSesiErrorMsg('');
    }
    try {
      const response = await api.get('/toefl/sesi');
      if (!Array.isArray(response.data?.data)) {
        throw new Error('Daftar sesi TOEFL tidak valid.');
      }
      setSesi(response.data.data.filter((item) => !['selesai', 'dibatalkan'].includes(item.status)));
      setSesiErrorMsg('');
    } catch (error) {
      if (!silent) {
        const message = error.response?.data?.message || error.message || 'Gagal memuat sesi TOEFL.';
        setSesiErrorMsg(message);
        toast.error(message);
      }
    } finally {
      if (!silent) setSesiLoading(false);
    }
  }, []);

  const loadRiwayatRelokasi = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      setRelokasiLoading(true);
      setRelokasiErrorMsg('');
    }
    try {
      const response = await api.get('/toefl/relokasi/riwayat');
      setRiwayatRelokasi(Array.isArray(response.data?.data) ? response.data.data : []);
      setRelokasiErrorMsg('');
    } catch (error) {
      if (!silent) {
        const message = error.response?.data?.message || 'Gagal memuat riwayat relokasi TOEFL.';
        setRelokasiErrorMsg(message);
        toast.error(message);
      }
    } finally {
      if (!silent) setRelokasiLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
    loadRiwayatRelokasi({ silent: true });
  }, [loadData, loadRiwayatRelokasi]);

  useEffect(() => {
    if (tab === 'relokasi') loadSesi();
    if (tab === 'riwayat_relokasi') loadRiwayatRelokasi();
  }, [tab, loadSesi, loadRiwayatRelokasi]);

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState !== 'visible') return;
      if (tab === 'pengajuan') loadData({ silent: true });
      else if (tab === 'relokasi') loadSesi({ silent: true });
      else loadRiwayatRelokasi({ silent: true });
    };
    const intervalId = window.setInterval(refresh, 30000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [loadData, loadSesi, loadRiwayatRelokasi, tab]);

  const summary = useMemo(() => ({
    diajukan: pengajuan.filter((item) => item.status === 'diajukan').length,
    disetujui: pengajuan.filter((item) => item.status === 'disetujui').length,
    ditolak: pengajuan.filter((item) => item.status === 'ditolak').length,
  }), [pengajuan]);

  const filtered = useMemo(
    () => filter === 'semua'
      ? pengajuan
      : pengajuan.filter((item) => item.status === filter),
    [filter, pengajuan],
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedPengajuan = useMemo(
    () => filtered.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filtered, safePage, pageSize],
  );

  const totalPagesSesi = Math.max(1, Math.ceil(sesi.length / pageSizeSesi));
  const safePageSesi = Math.min(pageSesi, totalPagesSesi);
  const pagedSesi = useMemo(
    () => sesi.slice((safePageSesi - 1) * pageSizeSesi, safePageSesi * pageSizeSesi),
    [sesi, safePageSesi, pageSizeSesi],
  );

  const filteredRelokasi = useMemo(() => {
    const q = searchRelokasi.trim().toLowerCase();
    if (!q) return riwayatRelokasi;
    return riwayatRelokasi.filter((item) => [
      item.sesi_asal?.nama_sesi,
      item.sesi_tujuan?.nama_sesi,
      item.admin?.nama_lengkap,
      item.alasan,
      ...(item.peserta || []),
    ].some((v) => String(v || '').toLowerCase().includes(q)));
  }, [riwayatRelokasi, searchRelokasi]);

  const totalPagesRelokasi = Math.max(1, Math.ceil(filteredRelokasi.length / pageSizeRelokasi));
  const safePageRelokasi = Math.min(pageRelokasi, totalPagesRelokasi);
  const pagedRelokasi = useMemo(
    () => filteredRelokasi.slice((safePageRelokasi - 1) * pageSizeRelokasi, safePageRelokasi * pageSizeRelokasi),
    [filteredRelokasi, safePageRelokasi, pageSizeRelokasi],
  );

  const openReview = (item) => {
    setDecisionTarget(item);
    setKeputusan('');
    setCatatan('');
  };

  const closeDecision = () => {
    if (submitting) return;
    setDecisionTarget(null);
    setKeputusan('');
    setCatatan('');
  };

  const submitDecision = async (event) => {
    event.preventDefault();
    if (!decisionTarget || !keputusan || submitting) return;
    const note = catatan.trim();
    if (keputusan === 'ditolak' && note.length < 5) {
      toast.error('Alasan penolakan wajib diisi minimal 5 karakter.');
      return;
    }

    setSubmitting(true);
    try {
      const response = await api.patch(
        `/toefl/pindah-jadwal/admin/${decisionTarget.id_pengajuan}/putusan`,
        { keputusan, catatan_putusan: note },
      );
      toast.success(response.data?.message || 'Keputusan pengajuan berhasil disimpan.');
      setDecisionTarget(null);
      setKeputusan('');
      setCatatan('');
      await loadData();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal menyimpan keputusan pengajuan.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ paddingBottom: 72 }}>
      <PageHeader
        eyebrow="TOEFL / Administrasi ujian"
        title="Pindah Jadwal TOEFL"
        subtitle="Tinjau pengajuan peserta atau pindahkan peserta secara langsung ke sesi lain."
      />

      <div className="tabs toefl-move-admin-tabs" role="tablist" aria-label="Metode pindah jadwal TOEFL">
        <button
          type="button"
          id="toefl-move-tab-requests"
          role="tab"
          aria-selected={tab === 'pengajuan'}
          aria-controls="toefl-move-panel-requests"
          className={`tab${tab === 'pengajuan' ? ' active' : ''}`}
          onClick={() => setTab('pengajuan')}
        >
          Pengajuan peserta <span className="tab-count">{summary.diajukan}</span>
        </button>
        <button
          type="button"
          id="toefl-move-tab-direct"
          role="tab"
          aria-selected={tab === 'relokasi'}
          aria-controls="toefl-move-panel-direct"
          className={`tab${tab === 'relokasi' ? ' active' : ''}`}
          onClick={() => setTab('relokasi')}
        >
          Relokasi langsung
        </button>
        <button
          type="button"
          id="toefl-move-tab-relokasi-history"
          role="tab"
          aria-selected={tab === 'riwayat_relokasi'}
          aria-controls="toefl-move-panel-relokasi-history"
          className={`tab${tab === 'riwayat_relokasi' ? ' active' : ''}`}
          onClick={() => setTab('riwayat_relokasi')}
        >
          Riwayat relokasi <span className="tab-count">{riwayatRelokasi.length}</span>
        </button>
      </div>

      {tab === 'pengajuan' && (
        <StatGrid
          className="toefl-move-admin-stats"
          items={[
            { label: 'Menunggu keputusan', icon: 'clock', value: loading ? '...' : summary.diajukan, hint: 'Perlu ditinjau admin' },
            { label: 'Disetujui', icon: 'checkCircle', value: loading ? '...' : summary.disetujui, hint: 'Jadwal sudah dipindahkan' },
            { label: 'Ditolak', icon: 'x', value: loading ? '...' : summary.ditolak, hint: 'Keputusan sudah diberikan' },
          ]}
        />
      )}

      <section
        id="toefl-move-panel-requests"
        role="tabpanel"
        aria-labelledby="toefl-move-tab-requests"
        hidden={tab !== 'pengajuan'}
        className="panel toefl-move-admin-tabpanel"
      >
        <header className="panel-head">
          <div className="panel-title-wrap">
            <span className="icon-tile"><Icon name="calendar" /></span>
            <div>
              <h2 className="panel-title">Daftar pengajuan</h2>
              <p className="panel-sub">Kuota sesi tujuan akan diperiksa saat persetujuan.</p>
            </div>
          </div>
          <div className="toefl-move-admin-filters" role="group" aria-label="Filter status pengajuan">
            {FILTERS.map((item) => (
              <button
                type="button"
                key={item.value}
                className={`btn btn-sm ${filter === item.value ? 'btn-primary' : 'btn-outline'}`}
                aria-pressed={filter === item.value}
                onClick={() => { setFilter(item.value); setPage(1); }}
              >
                {item.label}
                {item.value !== 'semua' && <span>{summary[item.value]}</span>}
              </button>
            ))}
          </div>
        </header>

        <div className="panel-body">
          {loading ? (
            <p className="table-message">Memuat daftar pengajuan pindah jadwal...</p>
          ) : errorMsg ? (
            <div className="table-message" role="alert">
              <p>{errorMsg}</p>
              <button type="button" className="btn btn-soft btn-sm" onClick={() => loadData()}>
                <Icon name="refresh" size={15} /> Coba lagi
              </button>
            </div>
          ) : filtered.length === 0 ? (
            <EmptyState
              icon="inbox"
              title={pengajuan.length ? 'Tidak ada pengajuan pada filter ini' : 'Belum ada pengajuan pindah jadwal'}
              text={pengajuan.length
                ? 'Pilih filter status lain untuk melihat pengajuan yang sudah diputuskan.'
                : 'Pengajuan dari peserta akan muncul di sini untuk ditinjau.'}
            />
          ) : (
            <>
              <div className="table-wrap table-wrap-flush-x" role="region" aria-label="Daftar pengajuan pindah jadwal TOEFL" tabIndex={0}>
                <table className="table">
                  <thead>
                    <tr>
                      <th>Peserta</th>
                      <th>Perpindahan Sesi</th>
                      <th>Alasan &amp; Catatan</th>
                      <th>Tanggal Ajuan</th>
                      <th>Status</th>
                      <th className="actions" style={{ textAlign: 'right' }}>Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagedPengajuan.map((item) => {
                      const status = STATUS_META[item.status] || STATUS_META.diajukan;
                      const peserta = item.pendaftaran?.peserta;
                      return (
                        <tr key={item.id_pengajuan}>
                          <td>
                            <p className="cell-title">{peserta?.nama_lengkap || 'Peserta TOEFL'}</p>
                            <p className="cell-sub">
                              {peserta?.nim ? `${peserta.nim} · ` : ''}
                              {peserta?.email || 'Kontak tidak tersedia'}
                            </p>
                          </td>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <strong>{item.sesi_asal?.nama_sesi || 'Sesi asal'}</strong>
                              <Icon name="arrowRight" size={14} />
                              <strong>{item.sesi_tujuan?.nama_sesi || 'Sesi tujuan'}</strong>
                            </div>
                            <p className="cell-sub" style={{ marginTop: 2 }}>
                              {formatTanggal(item.sesi_asal?.tanggal)} → {formatTanggal(item.sesi_tujuan?.tanggal)}
                            </p>
                          </td>
                          <td style={{ maxWidth: 260 }}>
                            <p style={{ margin: 0, fontSize: '0.86rem' }}>{item.alasan || '-'}</p>
                            {item.catatan_putusan && (
                              <p className="cell-sub" style={{ marginTop: 4 }}>
                                <strong>Putusan:</strong> {item.catatan_putusan}
                                {item.penyetuju?.nama_lengkap ? ` (${item.penyetuju.nama_lengkap})` : ''}
                              </p>
                            )}
                          </td>
                          <td style={{ whiteSpace: 'nowrap' }}>{formatTanggalAjuan(item.tanggal_ajuan)}</td>
                          <td style={{ whiteSpace: 'nowrap' }}>
                            <span className={`badge ${status.badge}`}>{status.label}</span>
                          </td>
                          <td className="actions" style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
                            {item.status === 'diajukan' ? (
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => openReview(item)}
                              >
                                <Icon name="eye" size={14} /> Tinjau
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="btn btn-outline btn-sm"
                                onClick={() => openReview(item)}
                              >
                                <Icon name="eye" size={14} /> Detail
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div style={{ margin: '0 -22px -22px' }}>
                <Pagination
                  total={filtered.length}
                  page={safePage}
                  pageSize={pageSize}
                  onPageChange={setPage}
                  onPageSizeChange={setPageSize}
                />
              </div>
            </>
          )}
        </div>
      </section>
      <section
        id="toefl-move-panel-direct"
        role="tabpanel"
        aria-labelledby="toefl-move-tab-direct"
        hidden={tab !== 'relokasi'}
        className="panel toefl-move-admin-tabpanel"
      >
            <header className="panel-head">
              <div className="panel-title-wrap">
                <span className="icon-tile"><Icon name="switch" /></span>
                <div>
                  <h2 className="panel-title">Relokasi langsung oleh admin</h2>
                  <p className="panel-sub">Pilih sesi asal, lalu tentukan peserta dan jadwal tujuannya.</p>
                </div>
              </div>
            </header>
            <div className="panel-body">
              {sesiLoading ? (
                <p className="table-message">Memuat sesi TOEFL...</p>
              ) : sesiErrorMsg ? (
                <div className="table-message" role="alert">
                  <p>{sesiErrorMsg}</p>
                  <button type="button" className="btn btn-soft btn-sm" onClick={() => loadSesi()}>
                    <Icon name="refresh" size={15} /> Coba lagi
                  </button>
                </div>
              ) : sesi.length === 0 ? (
                <EmptyState
                  icon="calendar"
                  title="Belum ada sesi aktif"
                  text="Sesi TOEFL yang belum selesai atau dibatalkan akan muncul di sini."
                />
              ) : (
                <>
                  <div className="table-wrap table-wrap-flush-x" role="region" aria-label="Daftar sesi TOEFL aktif" tabIndex={0}>
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Sesi Asal</th>
                          <th>Jadwal &amp; Lokasi</th>
                          <th>Peserta Terverifikasi</th>
                          <th>Status</th>
                          <th className="actions" style={{ textAlign: 'right' }}>Aksi</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pagedSesi.map((item) => {
                          const statusSesi = SESI_STATUS_META[item.status] || { label: 'Status tidak tersedia', badge: 'badge-muted' };
                          return (
                            <tr key={item.id_sesi}>
                              <td>
                                <p className="cell-title">{item.nama_sesi}</p>
                              </td>
                              <td>
                                <p style={{ margin: 0 }}>{formatTanggal(item.tanggal)} · {formatJam(item.jam_mulai)}</p>
                                <p className="cell-sub">{item.ruang || 'Lokasi belum ditentukan'}</p>
                              </td>
                              <td style={{ whiteSpace: 'nowrap' }}>
                                <strong>{item.jumlah_lunas ?? 0}</strong> / {item.kuota_maks ?? '-'} peserta
                              </td>
                              <td style={{ whiteSpace: 'nowrap' }}>
                                <span className={`badge ${statusSesi.badge}`}>{statusSesi.label}</span>
                              </td>
                              <td className="actions" style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  onClick={() => setRelokasiTarget(item)}
                                >
                                  <Icon name="switch" size={15} /> Pilih peserta
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <div style={{ margin: '0 -22px -22px' }}>
                    <Pagination
                      total={sesi.length}
                      page={safePageSesi}
                      pageSize={pageSizeSesi}
                      onPageChange={setPageSesi}
                      onPageSizeChange={setPageSizeSesi}
                    />
                  </div>
                </>
              )}
            </div>
      </section>

      <section
        id="toefl-move-panel-relokasi-history"
        role="tabpanel"
        aria-labelledby="toefl-move-tab-relokasi-history"
        hidden={tab !== 'riwayat_relokasi'}
        className="panel toefl-move-admin-tabpanel"
      >
        <header className="panel-head">
          <div className="panel-title-wrap">
            <span className="icon-tile"><Icon name="history" /></span>
            <div>
              <h2 className="panel-title">Riwayat relokasi peserta</h2>
              <p className="panel-sub">Catatan pemindahan peserta langsung oleh admin UPT Bahasa.</p>
            </div>
          </div>
          <span className="badge badge-muted">{filteredRelokasi.length} riwayat</span>
        </header>
        <div className="panel-body">
          <div className="toolbar" style={{ marginBottom: 16 }}>
            <div className="input-wrap toolbar-search">
              <Icon name="search" size={18} className="input-icon" />
              <input
                className="input"
                placeholder="Cari nama sesi, peserta, admin, atau alasan"
                value={searchRelokasi}
                onChange={(event) => { setSearchRelokasi(event.target.value); setPageRelokasi(1); }}
                aria-label="Cari riwayat relokasi"
              />
            </div>
            {searchRelokasi && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => { setSearchRelokasi(''); setPageRelokasi(1); }}
              >
                <Icon name="x" size={14} /> Reset
              </button>
            )}
          </div>

          {relokasiLoading ? (
            <p className="table-message">Memuat riwayat relokasi...</p>
          ) : relokasiErrorMsg ? (
            <div className="table-message" role="alert">
              <p>{relokasiErrorMsg}</p>
              <button type="button" className="btn btn-soft btn-sm" onClick={() => loadRiwayatRelokasi()}>
                <Icon name="refresh" size={15} /> Coba lagi
              </button>
            </div>
          ) : filteredRelokasi.length === 0 ? (
            <EmptyState
              icon="history"
              title={riwayatRelokasi.length ? 'Tidak ada riwayat yang cocok' : 'Belum ada riwayat relokasi'}
              text={riwayatRelokasi.length
                ? 'Ubah kata kunci pencarian untuk melihat riwayat lainnya.'
                : 'Riwayat akan tercatat otomatis setiap kali admin memindahkan peserta lewat Relokasi langsung.'}
            />
          ) : (
            <>
              <div className="table-wrap table-wrap-flush-x" role="region" aria-label="Tabel riwayat relokasi peserta TOEFL" tabIndex={0}>
                <table className="table">
                  <thead>
                    <tr>
                      <th>Waktu Relokasi</th>
                      <th>Perpindahan Sesi</th>
                      <th>Peserta Dipindahkan</th>
                      <th>Alasan</th>
                      <th>Dilakukan Oleh</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagedRelokasi.map((item) => (
                      <tr key={item.id_log}>
                        <td style={{ whiteSpace: 'nowrap' }}>{formatTanggalAjuan(item.waktu)}</td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <strong>{item.sesi_asal?.nama_sesi || 'Sesi asal'}</strong>
                            <Icon name="arrowRight" size={14} />
                            <strong>{item.sesi_tujuan?.nama_sesi || 'Sesi tujuan'}</strong>
                          </div>
                        </td>
                        <td style={{ maxWidth: 260 }}>
                          <span className="badge badge-accent" style={{ marginBottom: 4 }}>
                            {item.jumlah_peserta} peserta
                          </span>
                          {item.peserta?.length > 0 && (
                            <p className="cell-sub" style={{ margin: '4px 0 0' }}>
                              {item.peserta.join(', ')}
                            </p>
                          )}
                        </td>
                        <td style={{ maxWidth: 260 }}>{item.alasan || '-'}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <strong>{item.admin?.nama_lengkap || 'Admin UPT'}</strong>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div style={{ margin: '0 -22px -22px' }}>
                <Pagination
                  total={filteredRelokasi.length}
                  page={safePageRelokasi}
                  pageSize={pageSizeRelokasi}
                  onPageChange={setPageRelokasi}
                  onPageSizeChange={setPageSizeRelokasi}
                />
              </div>
            </>
          )}
        </div>
      </section>

      {decisionTarget && (() => {
        const peserta = decisionTarget.pendaftaran?.peserta;
        const isPending = decisionTarget.status === 'diajukan';
        const statusMeta = STATUS_META[decisionTarget.status] || STATUS_META.diajukan;
        return (
          <Modal
            title={isPending ? 'Tinjau Pengajuan Pindah Jadwal' : 'Detail Pengajuan Pindah Jadwal'}
            subtitle={`${peserta?.nama_lengkap || 'Peserta TOEFL'}${peserta?.nim ? ` · ${peserta.nim}` : ''}`}
            onClose={closeDecision}
            busy={submitting}
            size="md"
            footer={isPending ? (
              <>
                <button type="button" className="btn btn-outline" onClick={closeDecision} disabled={submitting}>
                  Batal
                </button>
                <button
                  type="submit"
                  form="toefl-move-admin-decision-form"
                  className={`btn ${keputusan === 'ditolak' ? 'btn-danger' : 'btn-primary'}`}
                  disabled={submitting || !keputusan || (keputusan === 'ditolak' && catatan.trim().length < 5)}
                >
                  {submitting
                    ? 'Menyimpan...'
                    : keputusan === 'disetujui'
                      ? 'Setujui & Pindahkan'
                      : keputusan === 'ditolak'
                        ? 'Tolak Pengajuan'
                        : 'Pilih Keputusan'}
                </button>
              </>
            ) : (
              <button type="button" className="btn btn-outline" onClick={closeDecision}>
                Tutup
              </button>
            )}
          >
            <form
              id="toefl-move-admin-decision-form"
              onSubmit={submitDecision}
              style={{ display: 'grid', gap: 16 }}
            >
              {/* Ringkasan pengajuan */}
              <div style={{
                padding: '14px 16px',
                borderRadius: 10,
                background: '#f5f8f7',
                border: '1px solid #dfeae7',
                display: 'grid',
                gap: 10,
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>
                    Diajukan {formatTanggalAjuan(decisionTarget.tanggal_ajuan)}
                  </span>
                  <span className={`badge ${statusMeta.badge}`}>{statusMeta.label}</span>
                </div>

                <div style={{
                  display: 'grid',
                  gridTemplateColumns: 'minmax(0, 1fr) auto minmax(0, 1fr)',
                  alignItems: 'center',
                  gap: 10,
                  padding: '10px 12px',
                  borderRadius: 8,
                  background: '#fff',
                  border: '1px solid var(--line)',
                }}>
                  <div>
                    <small style={{ display: 'block', fontSize: '0.72rem', color: 'var(--muted)' }}>Sesi asal</small>
                    <strong style={{ fontSize: '0.88rem', display: 'block' }}>{decisionTarget.sesi_asal?.nama_sesi || '-'}</strong>
                    <small style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>
                      {formatTanggal(decisionTarget.sesi_asal?.tanggal)}
                    </small>
                  </div>
                  <Icon name="arrowRight" size={16} />
                  <div>
                    <small style={{ display: 'block', fontSize: '0.72rem', color: 'var(--muted)' }}>Sesi tujuan</small>
                    <strong style={{ fontSize: '0.88rem', display: 'block', color: 'var(--brand-800, #2e554e)' }}>
                      {decisionTarget.sesi_tujuan?.nama_sesi || '-'}
                    </strong>
                    <small style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>
                      {formatTanggal(decisionTarget.sesi_tujuan?.tanggal)}
                    </small>
                  </div>
                </div>

                <div>
                  <small style={{ display: 'block', fontSize: '0.74rem', color: 'var(--muted)', marginBottom: 2 }}>
                    Alasan peserta
                  </small>
                  <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--ink)', lineHeight: 1.45 }}>
                    {decisionTarget.alasan || '-'}
                  </p>
                </div>
              </div>

              {isPending ? (
                <>
                  {/* Pilihan Keputusan */}
                  <div className="field">
                    <span className="field-label">Keputusan admin *</span>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => setKeputusan('disetujui')}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 8,
                          padding: '11px 14px',
                          borderRadius: 10,
                          border: `1.5px solid ${keputusan === 'disetujui' ? '#166534' : 'var(--line)'}`,
                          background: keputusan === 'disetujui' ? '#e8f5ee' : '#fff',
                          color: keputusan === 'disetujui' ? '#166534' : 'var(--ink)',
                          fontWeight: 700,
                          fontSize: '0.88rem',
                          cursor: 'pointer',
                        }}
                      >
                        <Icon name="checkCircle" size={16} /> Setujui &amp; Pindahkan
                      </button>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => setKeputusan('ditolak')}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 8,
                          padding: '11px 14px',
                          borderRadius: 10,
                          border: `1.5px solid ${keputusan === 'ditolak' ? '#b91c1c' : 'var(--line)'}`,
                          background: keputusan === 'ditolak' ? '#fef2f2' : '#fff',
                          color: keputusan === 'ditolak' ? '#b91c1c' : 'var(--ink)',
                          fontWeight: 700,
                          fontSize: '0.88rem',
                          cursor: 'pointer',
                        }}
                      >
                        <Icon name="x" size={16} /> Tolak Pengajuan
                      </button>
                    </div>
                  </div>

                  {keputusan && (
                    <div
                      role="note"
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: 10,
                        padding: '10px 12px',
                        borderRadius: 8,
                        background: keputusan === 'disetujui' ? '#eef7f3' : '#fef2f2',
                        border: `1px solid ${keputusan === 'disetujui' ? '#cde5d9' : '#fecaca'}`,
                        color: keputusan === 'disetujui' ? '#166534' : '#991b1b',
                        fontSize: '0.83rem',
                        lineHeight: 1.45,
                      }}
                    >
                      <Icon name={keputusan === 'disetujui' ? 'checkCircle' : 'alert'} size={16} />
                      <p style={{ margin: 0 }}>
                        {keputusan === 'disetujui'
                          ? `Pendaftaran peserta akan dipindahkan dari "${decisionTarget.sesi_asal?.nama_sesi}" ke "${decisionTarget.sesi_tujuan?.nama_sesi}". Tagihan yang sudah terverifikasi tetap berlaku.`
                          : 'Pengajuan akan ditolak dan peserta tetap terdaftar pada sesi asalnya.'}
                      </p>
                    </div>
                  )}

                  {/* Komentar / Catatan */}
                  <div className="field">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                      <label className="field-label" htmlFor="toefl-move-admin-note" style={{ margin: 0 }}>
                        Komentar / Catatan admin {keputusan === 'ditolak' ? '(wajib)' : '(opsional)'}
                      </label>
                      <span style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>
                        {catatan.length}/500 karakter
                      </span>
                    </div>
                    <textarea
                      id="toefl-move-admin-note"
                      className="input input-plain"
                      style={{ fontFamily: 'inherit', minHeight: 96, resize: 'vertical', lineHeight: 1.5 }}
                      value={catatan}
                      onChange={(event) => setCatatan(event.target.value)}
                      minLength={keputusan === 'ditolak' ? 5 : undefined}
                      maxLength={500}
                      rows={4}
                      placeholder={keputusan === 'ditolak'
                        ? 'Tuliskan alasan penolakan untuk peserta (minimal 5 karakter)...'
                        : 'Tuliskan komentar atau catatan untuk peserta (opsional)...'}
                      required={keputusan === 'ditolak'}
                      disabled={submitting}
                    />
                  </div>
                </>
              ) : (
                <div style={{
                  padding: '12px 14px',
                  borderRadius: 10,
                  border: '1px solid var(--line)',
                  background: '#fff',
                }}>
                  <small style={{ display: 'block', fontSize: '0.74rem', color: 'var(--muted)', marginBottom: 4 }}>
                    Catatan keputusan admin
                  </small>
                  <p style={{ margin: 0, fontSize: '0.88rem' }}>
                    {decisionTarget.catatan_putusan || 'Tidak ada catatan tambahan.'}
                  </p>
                  {decisionTarget.penyetuju?.nama_lengkap && (
                    <p className="cell-sub" style={{ marginTop: 6 }}>
                      Diputuskan oleh <strong>{decisionTarget.penyetuju.nama_lengkap}</strong>
                    </p>
                  )}
                </div>
              )}
            </form>
          </Modal>
        );
      })()}
      {relokasiTarget && (
        <RelokasiPesertaToeflModal
          sesi={relokasiTarget}
          onClose={() => setRelokasiTarget(null)}
          onRelocated={() => {
            setRelokasiTarget(null);
            loadSesi();
            loadRiwayatRelokasi({ silent: true });
          }}
        />
      )}
    </div>
  );
}

export default AdminPindahJadwalToeflPage;
