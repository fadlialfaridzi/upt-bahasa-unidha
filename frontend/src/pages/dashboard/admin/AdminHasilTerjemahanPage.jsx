import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'react-toastify';
import api from '../../../services/api.js';
import Icon from '../../../components/ui/Icon.jsx';
import Pagination from '../../../components/ui/Pagination.jsx';
import { EmptyState, PageHeader, StatGrid } from '../../../components/dashboard/Widgets.jsx';

const STATUS = {
  selesai: { label: 'Selesai', badge: 'badge-success' },
  revisi: { label: 'Revisi diajukan', badge: 'badge-warning' },
  dikerjakan: { label: 'Revisi dikerjakan', badge: 'badge-accent' },
  dibatalkan: { label: 'Dibatalkan', badge: 'badge-danger' },
};

const formatTanggal = (value) => (value
  ? new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(value))
  : '—');

function AdminHasilTerjemahanPage() {
  const [hasil, setHasil] = useState([]);
  const [query, setQuery] = useState('');
  const [bahasaFilter, setBahasaFilter] = useState('semua');
  const [statusFilter, setStatusFilter] = useState('semua');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [loading, setLoading] = useState(true);
  const [gagal, setGagal] = useState(false);
  const [downloadingId, setDownloadingId] = useState(null);

  const loadHasil = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setGagal(false);
    try {
      const response = await api.get('/terjemahan/admin/orders');
      setHasil(response.data.data || []);
      setGagal(false);
    } catch {
      if (!silent) setGagal(true);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHasil();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') loadHasil({ silent: true });
    }, 30000);
    const onVis = () => {
      if (document.visibilityState === 'visible') loadHasil({ silent: true });
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [loadHasil]);

  const bahasaOptions = useMemo(() => {
    const set = new Set();
    hasil.forEach((item) => {
      if (item.tarif_penerjemahan?.bahasa_asal && item.tarif_penerjemahan?.bahasa_tujuan) {
        set.add(`${item.tarif_penerjemahan.bahasa_asal} → ${item.tarif_penerjemahan.bahasa_tujuan}`);
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [hasil]);

  const isFiltered = Boolean(query.trim() || bahasaFilter !== 'semua' || statusFilter !== 'semua');

  const resetFilters = () => {
    setQuery('');
    setBahasaFilter('semua');
    setStatusFilter('semua');
    setPage(1);
  };

  const visibleHasil = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase('id-ID');
    return hasil.filter((item) => {
      if (statusFilter !== 'semua' && item.status !== statusFilter) return false;
      if (bahasaFilter !== 'semua') {
        const pair = item.tarif_penerjemahan?.bahasa_asal && item.tarif_penerjemahan?.bahasa_tujuan
          ? `${item.tarif_penerjemahan.bahasa_asal} → ${item.tarif_penerjemahan.bahasa_tujuan}`
          : '';
        if (pair !== bahasaFilter) return false;
      }
      if (!needle) return true;
      return [
        item.pemohon?.nama_lengkap,
        item.pemohon?.nim,
        item.pemohon?.email,
        item.tarif_penerjemahan?.jenis_dokumen,
        item.tarif_penerjemahan?.bahasa_asal,
        item.tarif_penerjemahan?.bahasa_tujuan,
        item.job_order?.penerjemah?.nama_lengkap,
      ].some((value) => String(value || '').toLocaleLowerCase('id-ID').includes(needle));
    });
  }, [hasil, query, bahasaFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(visibleHasil.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedHasil = useMemo(
    () => visibleHasil.slice((safePage - 1) * pageSize, safePage * pageSize),
    [visibleHasil, safePage, pageSize],
  );

  const unduhHasil = async (item) => {
    setDownloadingId(item.id_pesanan);
    try {
      const response = await api.get(`/terjemahan/admin/orders/${item.id_pesanan}/hasil`, {
        responseType: 'blob',
      });
      const disposition = response.headers['content-disposition'] || '';
      const fileName = disposition.match(/filename="?([^";]+)"?/i)?.[1]
        || `hasil-terjemahan-${item.id_pesanan}`;
      const url = URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal mengunduh dokumen hasil terjemahan.');
    } finally {
      setDownloadingId(null);
    }
  };

  const countSelesai = hasil.filter((item) => item.status === 'selesai').length;
  const countRevisi = hasil.filter((item) => item.status === 'revisi' || item.status === 'dikerjakan').length;
  const totalHalaman = hasil.reduce((sum, item) => sum + (Number(item.jumlah_halaman) || 0), 0);

  const statistik = [
    { label: 'Dokumen tersedia', value: hasil.length, icon: 'file', hint: 'Hasil sudah diunggah penerjemah' },
    { label: 'Selesai', value: countSelesai, icon: 'checkCircle', hint: 'Siap diunduh & diarsipkan' },
    { label: 'Revisi berjalan', value: countRevisi, icon: 'edit', hint: 'Sedang ditindaklanjuti dosen' },
    { label: 'Total halaman', value: totalHalaman, icon: 'book', hint: 'Akumulasi halaman diterjemahkan' },
  ];

  return (
    <div style={{ paddingBottom: 72 }}>
      <PageHeader
        eyebrow="Admin UPT / Penerjemahan"
        title="Dokumen hasil terjemahan"
        subtitle="Lihat daftar hasil yang sudah diunggah dan unduh dokumen untuk keperluan layanan."
      />

      <StatGrid items={statistik} />

      <section className="panel">
        <header className="panel-head">
          <div>
            <h2 className="panel-title">Hasil terjemahan</h2>
            <p className="panel-sub">Arsip dokumen terjemahan yang telah selesai diunggah oleh dosen</p>
          </div>
          <span className="badge badge-muted">{visibleHasil.length} dokumen</span>
        </header>

        <div className="presensi-filter-bar" style={{ marginBottom: 16 }}>
          <label className="input-wrap" style={{ flex: '1 1 260px', minWidth: 220 }}>
            <Icon name="search" size={16} className="input-icon" />
            <input
              type="search"
              className="input"
              placeholder="Cari dokumen, peserta, NIM, penerjemah, atau bahasa..."
              value={query}
              onChange={(event) => { setQuery(event.target.value); setPage(1); }}
              aria-label="Cari hasil terjemahan"
            />
          </label>
          <select
            className="input input-plain select"
            aria-label="Filter bahasa"
            value={bahasaFilter}
            onChange={(event) => { setBahasaFilter(event.target.value); setPage(1); }}
            style={{ width: 'auto', minWidth: 185 }}
          >
            <option value="semua">Semua bahasa</option>
            {bahasaOptions.map((opt) => (
              <option key={opt} value={opt}>{opt}</option>
            ))}
          </select>
          <select
            className="input input-plain select"
            aria-label="Filter status"
            value={statusFilter}
            onChange={(event) => { setStatusFilter(event.target.value); setPage(1); }}
            style={{ width: 'auto', minWidth: 165 }}
          >
            <option value="semua">Semua status</option>
            <option value="selesai">Selesai</option>
            <option value="revisi">Revisi diajukan</option>
            <option value="dikerjakan">Revisi dikerjakan</option>
          </select>
          {isFiltered && (
            <button type="button" className="btn btn-soft btn-sm" onClick={resetFilters}>
              Reset
            </button>
          )}
        </div>

        {loading && hasil.length === 0 ? (
          <p className="table-message">Memuat dokumen hasil terjemahan...</p>
        ) : gagal ? (
          <div className="table-message">
            <p>Daftar hasil terjemahan gagal dimuat.</p>
            <button type="button" className="btn btn-soft btn-sm" onClick={() => loadHasil()}>Coba lagi</button>
          </div>
        ) : visibleHasil.length === 0 ? (
          <EmptyState
            icon={isFiltered ? 'search' : 'file'}
            title={isFiltered ? 'Dokumen tidak ditemukan' : 'Belum ada hasil terjemahan'}
            text={isFiltered ? 'Coba ubah kata kunci pencarian atau reset filter yang aktif.' : 'Hasil akan muncul di sini setelah penerjemah mengunggah dokumen.'}
            action={isFiltered ? <button type="button" className="btn btn-soft btn-sm" onClick={resetFilters}>Reset filter</button> : null}
          />
        ) : (
          <>
            <div className="table-wrap table-wrap-flush-x">
              <table className="table">
                <thead>
                  <tr>
                    <th>Dokumen</th>
                    <th>Peserta</th>
                    <th>Penerjemah</th>
                    <th>Bahasa</th>
                    <th>Hasil terakhir</th>
                    <th>Status</th>
                    <th className="actions" style={{ textAlign: 'right' }}>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedHasil.map((item) => {
                    const status = STATUS[item.status] || { label: item.status, badge: 'badge-muted' };
                    const job = item.job_order;
                    return (
                      <tr key={item.id_pesanan}>
                        <td style={{ verticalAlign: 'middle' }}>
                          <p className="cell-title">{item.tarif_penerjemahan?.jenis_dokumen || 'Dokumen penerjemahan'}</p>
                          <p className="cell-sub">{item.jumlah_halaman ?? '—'} halaman · diajukan {formatTanggal(item.tanggal_ajuan)}</p>
                        </td>
                        <td style={{ verticalAlign: 'middle' }}>
                          <p className="cell-title">{item.pemohon?.nama_lengkap || '—'}</p>
                          <p className="cell-sub">{item.pemohon?.nim || item.pemohon?.email || '—'}</p>
                        </td>
                        <td style={{ verticalAlign: 'middle' }}>
                          <p className="cell-title">{job?.penerjemah?.nama_lengkap || '—'}</p>
                          <p className="cell-sub">{job?.penerjemah?.email || '—'}</p>
                        </td>
                        <td className="nowrap" style={{ verticalAlign: 'middle' }}>
                          {item.tarif_penerjemahan?.bahasa_asal} → {item.tarif_penerjemahan?.bahasa_tujuan}
                        </td>
                        <td className="nowrap" style={{ verticalAlign: 'middle' }}>
                          <p>Versi {job?.versi_hasil ?? '—'}</p>
                          <p className="cell-sub">{formatTanggal(job?.tanggal_unggah_hasil)}</p>
                        </td>
                        <td className="nowrap" style={{ verticalAlign: 'middle' }}>
                          <span className={`badge ${status.badge}`}>{status.label}</span>
                        </td>
                        <td className="actions nowrap" style={{ verticalAlign: 'middle', textAlign: 'right' }}>
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            onClick={() => unduhHasil(item)}
                            disabled={downloadingId === item.id_pesanan}
                          >
                            <Icon name="download" size={15} />
                            {downloadingId === item.id_pesanan ? 'Menyiapkan...' : 'Unduh'}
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
                total={visibleHasil.length}
                page={safePage}
                pageSize={pageSize}
                onPageChange={setPage}
                onPageSizeChange={setPageSize}
              />
            </div>
          </>
        )}
      </section>
    </div>
  );
}

export default AdminHasilTerjemahanPage;
