import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'react-toastify';
import api from '../../../services/api.js';
import { useAuth } from '../../../context/AuthContext.jsx';
import { ROLE_LABELS } from '../../../config/roles.js';
import Icon from '../../../components/ui/Icon.jsx';
import Modal from '../../../components/ui/Modal.jsx';
import Pagination from '../../../components/ui/Pagination.jsx';
import { EmptyState, PageHeader, StatGrid } from '../../../components/dashboard/Widgets.jsx';

const STATUS = {
  baru: { label: 'Penugasan baru', badge: 'badge-warning' },
  dikerjakan: { label: 'Dalam pengerjaan', badge: 'badge-accent' },
  revisi: { label: 'Perlu revisi', badge: 'badge-danger' },
  selesai: { label: 'Selesai', badge: 'badge-success' },
};

const RIWAYAT_STATUS = {
  dialokasikan: 'Job order ditugaskan',
  dikerjakan: 'Pengerjaan berlangsung',
  revisi: 'Revisi diminta',
  selesai: 'Terjemahan selesai',
};

const formatTanggal = (value) => (value
  ? new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(value))
  : '—');

const formatWaktu = (value) => (value
  ? new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(value))
  : '—');

const formatRupiah = (value) => (value == null
  ? '—'
  : new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(value)));

const formatUkuran = (bytes) => `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
const BATAS_UKURAN_HASIL = 10 * 1024 * 1024;
const MIN_ALASAN_TOLAK = 5;
const MAX_ALASAN_TOLAK = 500;

const BADGE_WAKTU = {
  aman: 'badge-accent',
  peringatan: 'badge-warning',
  terlambat: 'badge-danger',
  selesai: 'badge-success',
};

function CountdownTenggat({ waktu }) {
  return <span className={`badge ${BADGE_WAKTU[waktu.tingkat] || 'badge-muted'}`}>{waktu.label}</span>;
}

const aturanWaktuLabel = (job) => {
  if (job.waktu.revisi) return `Batas revisi ${job.durasi_revisi} hari kerja sejak diajukan`;
  return job.durasi_aturan
    ? `Aturan layanan: ${job.durasi_aturan} hari kerja`
    : 'Durasi ditentukan oleh Staf UPT';
};

function JobOrderTerjemahanPage() {
  const { user } = useAuth();
  const roleLabel = ROLE_LABELS[user?.role] || 'Dosen';
  const [jobs, setJobs] = useState(null);
  const [ringkasan, setRingkasan] = useState({ baru: 0, dikerjakan: 0, revisi: 0, selesai: 0 });
  const [selectedId, setSelectedId] = useState(null);
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState('aktif');
  const [statusFilter, setStatusFilter] = useState('semua');
  const [urutan, setUrutan] = useState('tenggat');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [loading, setLoading] = useState(true);
  const [gagal, setGagal] = useState(false);
  const [aksiBerjalan, setAksiBerjalan] = useState(false);
  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [unduhBerjalan, setUnduhBerjalan] = useState(false);
  const [fileHasil, setFileHasil] = useState(null);
  const [unggahBerjalan, setUnggahBerjalan] = useState(false);
  const [unduhHasilBerjalan, setUnduhHasilBerjalan] = useState(false);
  const [pratinjauBerjalan, setPratinjauBerjalan] = useState(false);
  const [previewUrl, setPreviewUrl] = useState(null);
  const inputHasilRef = useRef(null);

  const load = useCallback(async () => {
    setGagal(false);
    try {
      const res = await api.get('/terjemahan/job-orders');
      const nextJobs = res.data.data || [];
      setJobs(nextJobs);
      setRingkasan(res.data.ringkasan || { baru: 0, dikerjakan: 0, revisi: 0, selesai: 0 });
      setSelectedId((current) => (nextJobs.some((job) => job.id_job === current) ? current : null));
    } catch {
      setGagal(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const visibleJobs = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase('id-ID');
    return (jobs || [])
      .filter((job) => (tab === 'selesai' ? job.kategori === 'selesai' : job.kategori !== 'selesai'))
      .filter((job) => statusFilter === 'semua' || job.kategori === statusFilter)
      .filter((job) => !needle || [
        job.kode_job,
        job.nama_file,
        job.jenis_dokumen,
        job.pemohon?.nama_lengkap,
        job.bahasa_asal,
        job.bahasa_tujuan,
      ].some((value) => String(value || '').toLocaleLowerCase('id-ID').includes(needle)))
      .sort((a, b) => (urutan === 'terbaru'
        ? new Date(b.tanggal_alokasi) - new Date(a.tanggal_alokasi)
        : new Date(a.waktu.tenggat) - new Date(b.waktu.tenggat)));
  }, [jobs, query, statusFilter, tab, urutan]);

  const totalPages = Math.max(1, Math.ceil(visibleJobs.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedJobs = useMemo(
    () => visibleJobs.slice((safePage - 1) * pageSize, safePage * pageSize),
    [visibleJobs, safePage, pageSize],
  );

  useEffect(() => {
    if (selectedId !== null && !visibleJobs.some((job) => job.id_job === selectedId)) {
      setSelectedId(null);
    }
  }, [selectedId, visibleJobs]);

  const selectedJob = (jobs || []).find((job) => job.id_job === selectedId) || null;

  useEffect(() => {
    setFileHasil(null);
    setPreviewUrl(null);
    setRejectModalOpen(false);
    setRejectReason('');
    if (inputHasilRef.current) inputHasilRef.current.value = '';
  }, [selectedId]);

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const jalankanAksi = async (action) => {
    if (!selectedJob) return;
    setAksiBerjalan(true);
    try {
      const res = await api.patch(`/terjemahan/job-orders/${selectedJob.id_job}/status`, { action });
      toast.success(res.data.message);
      await load();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal memperbarui job order.');
    } finally {
      setAksiBerjalan(false);
    }
  };

  const kirimPenolakan = async (event) => {
    event?.preventDefault();
    if (!selectedJob || aksiBerjalan) return;
    const alasan = rejectReason.trim();
    if (alasan.length < MIN_ALASAN_TOLAK) {
      toast.error(`Alasan penolakan wajib diisi minimal ${MIN_ALASAN_TOLAK} karakter.`);
      return;
    }
    if (alasan.length > MAX_ALASAN_TOLAK) {
      toast.error(`Alasan penolakan maksimal ${MAX_ALASAN_TOLAK} karakter.`);
      return;
    }
    setAksiBerjalan(true);
    try {
      const res = await api.patch(`/terjemahan/job-orders/${selectedJob.id_job}/status`, {
        action: 'tolak',
        alasan,
      });
      toast.success(res.data?.message || 'Penugasan berhasil ditolak dan dikembalikan ke Staf UPT.');
      setRejectModalOpen(false);
      setRejectReason('');
      await load();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal menolak penugasan job order.');
    } finally {
      setAksiBerjalan(false);
    }
  };

  const unduhDokumen = async () => {
    if (!selectedJob) return;
    setUnduhBerjalan(true);
    try {
      const res = await api.get(`/terjemahan/job-orders/${selectedJob.id_job}/dokumen-asli`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = selectedJob.nama_file || `dokumen-${selectedJob.kode_job}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal mengunduh dokumen sumber.');
    } finally {
      setUnduhBerjalan(false);
    }
  };

  const pilihFileHasil = (event) => {
    const file = event.target.files?.[0] ?? null;
    if (file && file.size === 0) {
      toast.error('File hasil tidak boleh kosong.');
      event.target.value = '';
      setFileHasil(null);
      return;
    }
    if (file && file.size > BATAS_UKURAN_HASIL) {
      toast.error('Ukuran file hasil maksimal 10 MB.');
      event.target.value = '';
      setFileHasil(null);
      return;
    }
    setFileHasil(file);
  };

  const unggahHasil = async (event) => {
    event.preventDefault();
    if (!selectedJob || !fileHasil) return;

    const formData = new FormData();
    formData.append('hasil', fileHasil);
    setUnggahBerjalan(true);
    try {
      const res = await api.post(`/terjemahan/job-orders/${selectedJob.id_job}/hasil`, formData);
      toast.success(res.data.message);
      setFileHasil(null);
      if (inputHasilRef.current) inputHasilRef.current.value = '';
      await load();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal mengunggah hasil terjemahan.');
    } finally {
      setUnggahBerjalan(false);
    }
  };

  const unduhHasil = async () => {
    if (!selectedJob) return;
    setUnduhHasilBerjalan(true);
    try {
      const res = await api.get(`/terjemahan/job-orders/${selectedJob.id_job}/hasil`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = selectedJob.nama_file_hasil || `hasil-${selectedJob.kode_job}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal mengunduh hasil terjemahan.');
    } finally {
      setUnduhHasilBerjalan(false);
    }
  };

  const lihatHasil = async () => {
    if (!selectedJob || !selectedJob.nama_file_hasil?.toLowerCase().endsWith('.pdf')) return;
    setPratinjauBerjalan(true);
    try {
      const res = await api.get(`/terjemahan/job-orders/${selectedJob.id_job}/hasil`, { responseType: 'blob' });
      setPreviewUrl(URL.createObjectURL(res.data));
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal membuka pratinjau hasil terjemahan.');
    } finally {
      setPratinjauBerjalan(false);
    }
  };

  const statistik = [
    { label: 'Penugasan baru', value: ringkasan.baru, icon: 'inbox', hint: 'Menunggu konfirmasi Anda' },
    { label: 'Dalam pengerjaan', value: ringkasan.dikerjakan, icon: 'clock', hint: 'Job order aktif' },
    { label: 'Perlu revisi', value: ringkasan.revisi, icon: 'edit', hint: 'Tinjau catatan revisi' },
    { label: 'Selesai', value: ringkasan.selesai, icon: 'checkCircle', hint: 'Terjemahan yang telah selesai' },
  ];

  const canReject = selectedJob?.status_job === 'ditugaskan' && selectedJob?.status_pesanan === 'dialokasikan';

  const aksiWorkspace = selectedJob?.kategori === 'baru'
    ? { action: 'terima', label: 'Terima penugasan' }
    : selectedJob?.kategori === 'revisi' && selectedJob.status_job === 'selesai'
      ? { action: 'mulai', label: 'Mulai revisi' }
      : selectedJob?.status_job === 'diterima'
        ? { action: 'mulai', label: 'Mulai pengerjaan' }
        : null;

  const trimmedRejectReason = rejectReason.trim();
  const canSubmitReject = !aksiBerjalan
    && trimmedRejectReason.length >= MIN_ALASAN_TOLAK
    && trimmedRejectReason.length <= MAX_ALASAN_TOLAK;

  return (
    <div style={{ paddingBottom: 72 }}>
      <PageHeader
        eyebrow={`Penerjemahan / ${roleLabel}`}
        title="Kelola job order penerjemahan"
        subtitle="Pantau penugasan, tenggat, dan progres pekerjaan terjemahan yang dialokasikan kepada Anda."
      />

      <StatGrid items={statistik} />

      <section className="panel job-order-list-panel">
        <header className="panel-head job-order-panel-head" style={{ alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <h2 className="panel-title">Job order saya</h2>
            <p className="panel-sub">{jobs?.length ?? '—'} penugasan yang dialokasikan kepada Anda</p>
          </div>
          <div className="tabs" role="tablist" aria-label="Filter job order" style={{ margin: 0 }}>
            <button type="button" role="tab" aria-selected={tab === 'aktif'} className={`tab ${tab === 'aktif' ? 'active' : ''}`} onClick={() => { setTab('aktif'); setStatusFilter('semua'); setPage(1); }}>
              Aktif <span className="tab-count">{(jobs || []).filter((job) => job.kategori !== 'selesai').length}</span>
            </button>
            <button type="button" role="tab" aria-selected={tab === 'selesai'} className={`tab ${tab === 'selesai' ? 'active' : ''}`} onClick={() => { setTab('selesai'); setStatusFilter('semua'); setPage(1); }}>
              Selesai <span className="tab-count">{ringkasan.selesai}</span>
            </button>
          </div>
        </header>

        <div className="presensi-filter-bar" style={{ marginBottom: 16 }}>
          <label className="input-wrap" style={{ flex: '1 1 260px', minWidth: 220 }}>
            <Icon name="search" size={16} className="input-icon" />
            <input
              type="search"
              className="input"
              value={query}
              onChange={(event) => { setQuery(event.target.value); setPage(1); }}
              placeholder="Cari kode job order, dokumen, atau pemohon..."
              aria-label="Cari job order"
            />
          </label>
          <select
            className="input input-plain select"
            value={statusFilter}
            onChange={(event) => { setStatusFilter(event.target.value); setPage(1); }}
            aria-label="Filter status"
            style={{ width: 'auto', minWidth: 165 }}
          >
            <option value="semua">Semua status</option>
            {tab === 'aktif' ? (
              <>
                <option value="baru">Penugasan baru</option>
                <option value="dikerjakan">Dalam pengerjaan</option>
                <option value="revisi">Perlu revisi</option>
              </>
            ) : <option value="selesai">Selesai</option>}
          </select>
          <select
            className="input input-plain select"
            value={urutan}
            onChange={(event) => { setUrutan(event.target.value); setPage(1); }}
            aria-label="Urutkan job order"
            style={{ width: 'auto', minWidth: 185 }}
          >
            <option value="tenggat">Tenggat terdekat</option>
            <option value="terbaru">Penugasan terbaru</option>
          </select>
        </div>

        {loading && !jobs ? (
          <p className="table-message">Memuat job order...</p>
        ) : gagal ? (
          <div className="table-message">
            <p>Job order gagal dimuat.</p>
            <button type="button" className="btn btn-soft btn-sm" onClick={load}>Coba lagi</button>
          </div>
        ) : visibleJobs.length === 0 ? (
          <EmptyState
            icon={query || statusFilter !== 'semua' ? 'search' : 'languages'}
            title={query || statusFilter !== 'semua'
              ? 'Job order tidak ditemukan'
              : tab === 'selesai'
                ? 'Belum ada job order selesai'
                : 'Belum ada job order aktif'}
            text={query || statusFilter !== 'semua'
              ? 'Coba ubah kata kunci atau filter status.'
              : `Job order akan tampil di sini setelah dialokasikan kepada akun ${roleLabel} ini oleh Staf UPT.`}
          />
        ) : (
          <div className="table-wrap table-wrap-flush-x">
            <table className="table job-order-table">
              <thead>
                <tr>
                  <th>Dokumen &amp; Job Order</th>
                  <th>Pemohon</th>
                  <th>Bahasa</th>
                  <th>Tenggat</th>
                  <th>Status</th>
                  <th className="actions" style={{ textAlign: 'right' }}>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {pagedJobs.map((job) => {
                  const status = STATUS[job.kategori];
                  const overdue = job.kategori !== 'selesai' && job.waktu.tingkat === 'terlambat';
                  return (
                    <tr key={job.id_job} className={selectedId === job.id_job ? 'job-order-selected' : ''}>
                      <td style={{ verticalAlign: 'middle' }}>
                        <p className="cell-title">{job.jenis_dokumen || 'Dokumen penerjemahan'}</p>
                        <p className="cell-sub">
                          {job.kode_job}
                          {job.jumlah_halaman ? ` · ${job.jumlah_halaman} hal.` : ''}
                        </p>
                      </td>
                      <td style={{ verticalAlign: 'middle' }}>
                        <p className="cell-title">{job.pemohon?.nama_lengkap || 'Pemohon'}</p>
                        <p className="cell-sub">{job.pemohon?.nim || job.pemohon?.email || '—'}</p>
                      </td>
                      <td className="nowrap" style={{ verticalAlign: 'middle' }}>
                        {job.bahasa_asal} → {job.bahasa_tujuan}
                      </td>
                      <td className={overdue ? 'job-order-overdue' : ''} style={{ verticalAlign: 'middle' }}>
                        <p style={{ marginBottom: 4 }}>{formatTanggal(job.waktu.tenggat)}</p>
                        <CountdownTenggat waktu={job.waktu} />
                      </td>
                      <td className="nowrap" style={{ verticalAlign: 'middle' }}>
                        <span className={`badge ${status.badge}`}>{status.label}</span>
                      </td>
                      <td className="actions nowrap" style={{ verticalAlign: 'middle', textAlign: 'right' }}>
                        <button type="button" className={`btn btn-sm ${selectedId === job.id_job ? 'btn-primary' : 'btn-outline'}`} onClick={() => setSelectedId(job.id_job)}>
                          Detail
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {!loading && !gagal && visibleJobs.length > 0 && (
          <div style={{ margin: '0 -22px -22px' }}>
            <Pagination
              total={visibleJobs.length}
              page={safePage}
              pageSize={pageSize}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
            />
          </div>
        )}
      </section>

      {selectedJob && (
        <Modal
          title="Detail job order"
          subtitle={`${selectedJob.jenis_dokumen || 'Dokumen penerjemahan'} · ${selectedJob.kode_job}`}
          onClose={() => setSelectedId(null)}
          size="xl"
        >
          <section className="job-order-workspace">
            <div className="panel">
              <header className="panel-head job-order-panel-head">
                <div>
                  <p className="eyebrow">Workspace job order</p>
                  <h2 className="panel-title">{selectedJob.jenis_dokumen || selectedJob.kode_job}</h2>
                  <p className="panel-sub">{selectedJob.kode_job}{selectedJob.jumlah_halaman ? ` · ${selectedJob.jumlah_halaman} halaman` : ''}</p>
                </div>
                <span className={`badge ${STATUS[selectedJob.kategori].badge}`}>{STATUS[selectedJob.kategori].label}</span>
              </header>
              <div className="job-order-detail-grid">
                <div><small>Pemohon</small><strong>{selectedJob.pemohon?.nama_lengkap || '—'}</strong></div>
                <div><small>Bahasa</small><strong>{selectedJob.bahasa_asal} → {selectedJob.bahasa_tujuan}</strong></div>
                <div>
                  <small>{selectedJob.waktu.revisi ? 'Tenggat revisi' : 'Tenggat'}</small>
                  <strong>{formatTanggal(selectedJob.waktu.tenggat)}</strong>
                </div>
                <div><small>Jenis dokumen</small><strong>{selectedJob.jenis_dokumen}</strong></div>
                <div><small>Jumlah halaman</small><strong>{selectedJob.jumlah_halaman ?? 'Belum ditentukan'}</strong></div>
                <div><small>Estimasi biaya</small><strong>{formatRupiah(selectedJob.estimasi_biaya)}</strong></div>
              </div>
              <div className="job-order-source">
                <span className="icon-tile icon-tile-accent"><Icon name="clock" size={17} /></span>
                <div>
                  <strong>Batas waktu {selectedJob.waktu.revisi ? 'revisi' : 'pengerjaan'}</strong>
                  <small style={{ whiteSpace: 'normal' }}>{aturanWaktuLabel(selectedJob)}. Sabtu, Minggu, dan tanggal merah tidak dihitung.</small>
                </div>
                <CountdownTenggat waktu={selectedJob.waktu} />
              </div>
              <div className="job-order-source">
                <span className="icon-tile icon-tile-accent"><Icon name="file" size={17} /></span>
                <div><strong>Dokumen sumber</strong><small>{selectedJob.nama_file}</small></div>
                <button type="button" className="btn btn-outline btn-sm" onClick={unduhDokumen} disabled={unduhBerjalan}>
                  <Icon name="download" size={15} /> {unduhBerjalan ? 'Menyiapkan...' : 'Unduh'}
                </button>
              </div>
              {selectedJob.versi_hasil > 0 && (
                <div className="job-order-source job-order-result">
                  <span className="icon-tile icon-tile-accent"><Icon name="file" size={17} /></span>
                  <div>
                    <strong>Hasil terakhir · versi {selectedJob.versi_hasil}</strong>
                    <small>
                      {selectedJob.nama_file_hasil}
                      {selectedJob.tanggal_unggah_hasil ? ` · ${formatWaktu(selectedJob.tanggal_unggah_hasil)}` : ''}
                    </small>
                  </div>
                  {selectedJob.nama_file_hasil?.toLowerCase().endsWith('.pdf') && (
                    <button type="button" className="btn btn-outline btn-sm" onClick={lihatHasil} disabled={pratinjauBerjalan}>
                      <Icon name="eye" size={15} /> {pratinjauBerjalan ? 'Membuka...' : 'Lihat PDF'}
                    </button>
                  )}
                  <button type="button" className="btn btn-outline btn-sm" onClick={unduhHasil} disabled={unduhHasilBerjalan}>
                    <Icon name="download" size={15} /> {unduhHasilBerjalan ? 'Menyiapkan...' : 'Unduh'}
                  </button>
                </div>
              )}
              {previewUrl && (
                <div className="job-order-preview">
                  <div className="job-order-preview-head">
                    <div>
                      <strong>Pratinjau hasil PDF</strong>
                      <small>{selectedJob.nama_file_hasil}</small>
                    </div>
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => setPreviewUrl(null)}>
                      <Icon name="x" size={15} /> Tutup pratinjau
                    </button>
                  </div>
                  <iframe src={previewUrl} title={`Pratinjau ${selectedJob.nama_file_hasil}`} />
                </div>
              )}
              {selectedJob.catatan_revisi && (
                <div className="job-order-revision" role="note">
                  <strong>Catatan revisi</strong>
                  <p>{selectedJob.catatan_revisi}</p>
                </div>
              )}
              <div className="job-order-history">
                <h3>Aktivitas terakhir</h3>
                {selectedJob.aktivitas.length ? (
                  <ol>
                    {selectedJob.aktivitas.slice(-5).reverse().map((event, index) => (
                      <li key={`${event.status}-${event.waktu}-${index}`}>
                        <span className="job-order-history-dot" />
                        <div>
                          <strong>{event.keterangan || RIWAYAT_STATUS[event.status] || event.status}</strong>
                          <small>{formatWaktu(event.waktu)}</small>
                        </div>
                      </li>
                    ))}
                  </ol>
                ) : <p className="cell-sub">Belum ada aktivitas.</p>}
              </div>
            </div>
  
            <aside className="panel job-order-action-panel">
              <header className="panel-head">
                <div>
                  <h2 className="panel-title">Status pekerjaan</h2>
                  <p className="panel-sub">Kelola progres job order ini.</p>
                </div>
              </header>
              <div className="job-order-status-summary">
                <span className={`badge ${STATUS[selectedJob.kategori].badge}`}>{STATUS[selectedJob.kategori].label}</span>
                <p>{selectedJob.kategori === 'baru'
                  ? 'Tinjau detail penugasan, lalu terima jika siap mengerjakan atau tolak disertai alasan jika berhalangan.'
                  : selectedJob.kategori === 'revisi'
                    ? 'Periksa catatan revisi sebelum melanjutkan pekerjaan.'
                    : selectedJob.kategori === 'selesai'
                      ? 'Job order ini sudah selesai.'
                      : 'Pantau tenggat dan progres pekerjaan Anda di sini.'}
                </p>
              </div>
              {aksiWorkspace && (
                <button type="button" className="btn btn-primary btn-block" onClick={() => jalankanAksi(aksiWorkspace.action)} disabled={aksiBerjalan}>
                  {aksiBerjalan ? 'Memproses...' : aksiWorkspace.label}
                </button>
              )}
              {canReject && (
                <button
                  type="button"
                  className="btn btn-danger btn-block"
                  style={{ marginTop: 8 }}
                  onClick={() => { setRejectReason(''); setRejectModalOpen(true); }}
                  disabled={aksiBerjalan}
                >
                  <Icon name="x" size={15} /> Tolak tugas
                </button>
              )}
              {selectedJob.catatan_revisi && (
                <div className="job-order-revision" role="note" style={{ marginTop: 12 }}>
                  <strong>Permintaan revisi peserta</strong>
                  <p>{selectedJob.catatan_revisi}</p>
                </div>
              )}
              {selectedJob.status_job === 'dikerjakan' && selectedJob.status_pesanan === 'dikerjakan' ? (
                <form className="job-order-upload" onSubmit={unggahHasil}>
                  <div>
                    <h3>{selectedJob.versi_hasil > 0 ? 'Unggah ulang hasil revisi' : 'Unggah hasil terjemahan'}</h3>
                    <p>
                      {selectedJob.versi_hasil > 0
                        ? 'Unggah dokumen revisi terbaru setelah catatan pemohon ditindaklanjuti.'
                        : 'Unggah dokumen final untuk menyelesaikan job order ini.'}
                    </p>
                  </div>
                  <label className="field">
                    <span className="field-label">File hasil (PDF atau Word, maks. 10 MB)</span>
                    <input
                      ref={inputHasilRef}
                      className="input job-order-file-input"
                      type="file"
                      name="hasil"
                      accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                      onChange={pilihFileHasil}
                      required
                    />
                  </label>
                  {fileHasil && (
                    <div className="job-order-file-selected">
                      <Icon name="file" size={16} />
                      <span>{fileHasil.name} · {formatUkuran(fileHasil.size)}</span>
                    </div>
                  )}
                  <button type="submit" className="btn btn-primary btn-block" disabled={unggahBerjalan || !fileHasil}>
                    {unggahBerjalan
                      ? 'Mengunggah...'
                      : selectedJob.versi_hasil > 0
                        ? 'Kirim hasil revisi'
                        : 'Kirim hasil terjemahan'}
                  </button>
                </form>
              ) : (
                <div className="job-order-workflow-note">
                  <Icon name="alert" size={16} />
                  <span>
                    {selectedJob.status_job === 'selesai' && selectedJob.status_pesanan === 'revisi'
                      ? 'Unggah hasil revisi tersedia setelah Anda menekan tombol Mulai revisi.'
                      : 'Unggah hasil tersedia setelah Anda memulai pengerjaan. Pengiriman hasil menandai job order sebagai selesai.'}
                  </span>
                </div>
              )}
            </aside>
          </section>
        </Modal>
      )}

      {rejectModalOpen && selectedJob && (
        <Modal
          title="Tolak Penugasan Penerjemahan"
          subtitle={`${selectedJob.kode_job} · ${selectedJob.jenis_dokumen}`}
          onClose={() => !aksiBerjalan && setRejectModalOpen(false)}
          busy={aksiBerjalan}
          size="md"
          footer={(
            <>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => setRejectModalOpen(false)}
                disabled={aksiBerjalan}
              >
                Batal
              </button>
              <button
                type="submit"
                form="reject-job-order-form"
                className="btn btn-danger"
                disabled={!canSubmitReject}
              >
                <Icon name="x" size={15} />
                {aksiBerjalan ? 'Memproses...' : 'Tolak Tugas'}
              </button>
            </>
          )}
        >
          <form id="reject-job-order-form" onSubmit={kirimPenolakan} className="form-grid">
            <div className="field field-full">
              <div className="notice" style={{ display: 'block', marginBottom: 0 }}>
                <p style={{ margin: 0 }}>
                  Penugasan <strong>{selectedJob.jenis_dokumen || 'penerjemahan'}</strong> akan dikembalikan ke Staf UPT agar dapat dialokasikan ulang ke dosen lain.
                </p>
              </div>
            </div>
            <div className="field field-full">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label htmlFor="alasan-tolak-job" className="field-label">Alasan penolakan *</label>
                <span className="field-hint">{trimmedRejectReason.length} / {MAX_ALASAN_TOLAK} karakter</span>
              </div>
              <textarea
                id="alasan-tolak-job"
                className="input input-plain"
                rows={4}
                maxLength={MAX_ALASAN_TOLAK}
                placeholder="Contoh: Jadwal mengajar dan rapat minggu ini padat, tidak dapat menyelesaikan sebelum tenggat."
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                disabled={aksiBerjalan}
                autoFocus
              />
              {rejectReason.length > 0 && trimmedRejectReason.length < MIN_ALASAN_TOLAK && (
                <p className="field-error">
                  Alasan penolakan minimal {MIN_ALASAN_TOLAK} karakter.
                </p>
              )}
              <p className="field-hint">Alasan ini akan dikirim sebagai notifikasi ke Staf UPT.</p>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

export default JobOrderTerjemahanPage;
