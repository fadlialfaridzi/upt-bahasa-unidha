import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { toast } from 'react-toastify';
import api from '../../../services/api.js';
import Icon from '../../../components/ui/Icon.jsx';
import Modal from '../../../components/ui/Modal.jsx';
import Pagination from '../../../components/ui/Pagination.jsx';
import { EmptyState, PageHeader } from '../../../components/dashboard/Widgets.jsx';

const STATUS_BADGE = {
  aktif: { label: 'Aktif', badge: 'badge-success' },
  kedaluwarsa: { label: 'Kedaluwarsa', badge: 'badge-warning' },
  dicabut: { label: 'Dicabut', badge: 'badge-danger' },
};

const formatTanggalTerbit = (value) => {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  }).format(d);
};

const formatTanggalDate = (value, emptyFallback = '—') => {
  if (!value) return emptyFallback;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(d);
};

const ekstrakNamaFilePdf = (headers, fallback) => {
  const disp = headers?.['content-disposition'] || headers?.['Content-Disposition'] || '';
  const match = disp.match(/filename="?([^";\n]+)"?/i);
  return match?.[1] ? match[1].trim() : fallback;
};

const bacaPesanErrorBlob = async (err, fallback) => {
  const data = err?.response?.data;
  if (data instanceof Blob) {
    try {
      const text = await data.text();
      const parsed = JSON.parse(text);
      if (parsed?.message) return { message: parsed.message, status: parsed.status };
    } catch {
      // Abaikan jika bukan JSON
    }
  }
  return {
    message: err?.response?.data?.message || fallback,
    status: err?.response?.data?.status,
  };
};

export default function MahasiswaSertifikatPage() {
  const [searchParams] = useSearchParams();
  const pendaftaranFilter = searchParams.get('pendaftaran');
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [cari, setCari] = useState('');
  const [filterStatus, setFilterStatus] = useState('semua');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [pdfPreview, setPdfPreview] = useState(null);
  const [downloadingId, setDownloadingId] = useState(null);

  const loadDaftar = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      setLoading(true);
      setErrorMsg('');
    }
    try {
      const res = await api.get('/sertifikat/saya');
      const raw = Array.isArray(res.data?.data) ? res.data.data : [];
      // Hanya sertifikat TOEFL (Pelatihan tidak memiliki sertifikat)
      setItems(raw.filter((item) => item?.jenis_layanan === 'TOEFL' || item?.tersedia_pdf));
      setErrorMsg('');
    } catch (err) {
      if (!silent) {
        const msg = err.response?.data?.message || 'Gagal memuat daftar sertifikat TOEFL Anda.';
        setErrorMsg(msg);
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDaftar();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') loadDaftar({ silent: true });
    }, 30000);
    const onVis = () => {
      if (document.visibilityState === 'visible') loadDaftar({ silent: true });
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [loadDaftar]);

  useEffect(() => {
    setPage(1);
  }, [cari, filterStatus, pendaftaranFilter]);

  useEffect(() => {
    const activeUrl = pdfPreview?.blobUrl;
    return () => {
      if (activeUrl) URL.revokeObjectURL(activeUrl);
    };
  }, [pdfPreview?.blobUrl]);

  const bukaPreviewToeflPdf = async (item) => {
    if (!item?.bisa_dicetak || item.status_efektif === 'dicabut') {
      toast.error(item?.alasan_tidak_bisa_cetak || 'Sertifikat yang telah dicabut tidak dapat dicetak.');
      return;
    }

    setPdfPreview({ item, loading: true, error: '', blobUrl: null });
    try {
      const res = await api.get(`/sertifikat/saya/${item.id_sertifikat}/pdf`, {
        responseType: 'blob',
      });
      const blob = new Blob([res.data], { type: 'application/pdf' });
      const blobUrl = URL.createObjectURL(blob);
      setPdfPreview({ item, loading: false, error: '', blobUrl });
    } catch (err) {
      const { message, status } = await bacaPesanErrorBlob(err, 'Gagal memuat preview PDF sertifikat TOEFL.');
      setPdfPreview({ item, loading: false, error: message, blobUrl: null });
      toast.error(message);
      if (err.response?.status === 403 && status === 'dicabut') {
        loadDaftar();
      }
    }
  };

  const handleDownloadToeflPdf = async (item) => {
    if (!item?.bisa_dicetak || item.status_efektif === 'dicabut') {
      toast.error(item?.alasan_tidak_bisa_cetak || 'Sertifikat yang telah dicabut tidak dapat diunduh.');
      return;
    }
    if (downloadingId === item.id_sertifikat) return;

    setDownloadingId(item.id_sertifikat);
    try {
      const res = await api.get(`/sertifikat/saya/${item.id_sertifikat}/pdf?download=1`, {
        responseType: 'blob',
      });
      const blob = new Blob([res.data], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const fallbackName = `Sertifikat-TOEFL-${String(item.no_sertifikat || item.id_sertifikat).replace(/[^a-zA-Z0-9]+/g, '-')}.pdf`;
      const filename = ekstrakNamaFilePdf(res.headers, fallbackName);

      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast.success(`Sertifikat ${filename} berhasil diunduh`);
    } catch (err) {
      const { message, status } = await bacaPesanErrorBlob(err, 'Gagal mengunduh file PDF sertifikat.');
      toast.error(message);
      if (err.response?.status === 403 && status === 'dicabut') {
        loadDaftar();
      }
    } finally {
      setDownloadingId(null);
    }
  };

  const ringkasan = useMemo(() => ({
    total: items.length,
    aktif: items.filter((i) => i.status_efektif === 'aktif').length,
    kedaluwarsa: items.filter((i) => i.status_efektif === 'kedaluwarsa').length,
    dicabut: items.filter((i) => i.status_efektif === 'dicabut').length,
  }), [items]);

  const tampil = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return items.filter((item) => {
      if (pendaftaranFilter && String(item.id_pendaftaran) !== pendaftaranFilter) return false;
      if (filterStatus !== 'semua' && item.status_efektif !== filterStatus) return false;
      if (!q) return true;
      return (
        (item.no_sertifikat || '').toLowerCase().includes(q)
        || (item.program || '').toLowerCase().includes(q)
      );
    });
  }, [items, cari, filterStatus, pendaftaranFilter]);

  const totalPages = Math.max(1, Math.ceil(tampil.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = useMemo(
    () => tampil.slice((safePage - 1) * pageSize, safePage * pageSize),
    [tampil, safePage, pageSize],
  );

  const validasiPathToefl = pdfPreview?.item?.no_sertifikat
    ? `/validasi-sertifikat?no_sertifikat=${encodeURIComponent(pdfPreview.item.no_sertifikat)}`
    : null;

  return (
    <div style={{ paddingBottom: 72 }}>
      <PageHeader
        eyebrow="Portal Peserta / Sertifikat"
        title="Sertifikat TOEFL Saya"
        subtitle="Lihat daftar sertifikat resmi TOEFL Anda yang telah diterbitkan UPT Bahasa UNIDHA, pratinjau PDF resmi, dan unduh."
      />

      {!loading && !errorMsg && items.length > 0 && !pendaftaranFilter && (
        <div className="nilai-stat-strip" style={{ marginBottom: 18 }}>
          <div className="nilai-stat-box is-brand">
            <span>Total sertifikat</span>
            <strong>{ringkasan.total}</strong>
            <small>sertifikat TOEFL terbit</small>
          </div>
          <div className="nilai-stat-box is-success">
            <span>Aktif</span>
            <strong>{ringkasan.aktif}</strong>
            <small>masih berlaku</small>
          </div>
          <div className="nilai-stat-box">
            <span>Kedaluwarsa</span>
            <strong>{ringkasan.kedaluwarsa}</strong>
            <small>melewati masa berlaku</small>
          </div>
          <div className="nilai-stat-box is-danger">
            <span>Dicabut</span>
            <strong>{ringkasan.dicabut}</strong>
            <small>tidak berlaku</small>
          </div>
        </div>
      )}

      <section className="panel">
        <header className="panel-head">
          <div>
            <h2 className="panel-title">Daftar Sertifikat TOEFL Terbit</h2>
            <p className="panel-sub">
              {loading
                ? 'Memuat daftar sertifikat...'
                : `${tampil.length} sertifikat ditampilkan · dilengkapi QR Code validasi resmi`}
            </p>
          </div>

          {pendaftaranFilter && (
            <Link to="/dashboard/mahasiswa/sertifikat" className="btn btn-outline btn-sm">
              Semua sertifikat
            </Link>
          )}
        </header>

        <div className="panel-body">
          {!loading && !errorMsg && items.length > 0 && !pendaftaranFilter && (
            <div className="presensi-filter-bar" style={{ marginBottom: 14 }}>
              <div className="input-wrap">
                <Icon name="search" size={16} className="input-icon" />
                <input
                  type="search"
                  className="input"
                  placeholder="Cari nomor sertifikat atau nama sesi TOEFL..."
                  value={cari}
                  onChange={(e) => setCari(e.target.value)}
                  aria-label="Cari sertifikat TOEFL"
                />
              </div>
              <select
                className="input input-plain select"
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                aria-label="Filter status sertifikat"
              >
                <option value="semua">Semua status ({items.length})</option>
                <option value="aktif">Aktif ({ringkasan.aktif})</option>
                <option value="kedaluwarsa">Kedaluwarsa ({ringkasan.kedaluwarsa})</option>
                <option value="dicabut">Dicabut ({ringkasan.dicabut})</option>
              </select>
            </div>
          )}

          {loading ? (
            <p className="table-message">Memuat daftar sertifikat TOEFL Anda...</p>
          ) : errorMsg ? (
            <div className="table-message" role="alert">
              <p>{errorMsg}</p>
              <button type="button" className="btn btn-soft btn-sm" onClick={() => loadDaftar()}>
                <Icon name="refresh" size={15} /> Coba lagi
              </button>
            </div>
          ) : items.length === 0 ? (
            <EmptyState
              icon="award"
              title={pendaftaranFilter ? 'Sertifikat belum tersedia' : 'Belum ada sertifikat TOEFL diterbitkan'}
              text={pendaftaranFilter
                ? 'Sertifikat untuk pendaftaran TOEFL ini belum diterbitkan.'
                : 'Sertifikat digital TOEFL Anda akan tampil di sini setelah sesi selesai, nilai lengkap, dan diterbitkan oleh UPT Bahasa UNIDHA.'}
              action={
                <Link to="/dashboard/mahasiswa/toefl" className="btn btn-primary btn-sm" style={{ textDecoration: 'none' }}>
                  <Icon name="graduation" size={15} /> Tes TOEFL
                </Link>
              }
            />
          ) : tampil.length === 0 ? (
            <EmptyState
              icon="search"
              title="Sertifikat tidak ditemukan"
              text="Coba ubah kata kunci pencarian atau filter status."
            />
          ) : (
            <>
              {ringkasan.dicabut > 0 && (
                <div className="alert alert-danger" role="note" style={{ marginBottom: 14 }}>
                  <Icon name="alert" size={18} />
                  <span>
                    Sertifikat berstatus <strong>Dicabut</strong> tidak dapat dicetak kembali. Silakan hubungi UPT Bahasa UNIDHA apabila membutuhkan klarifikasi.
                  </span>
                </div>
              )}

              <div className="table-wrap table-wrap-flush-x">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Nomor Sertifikat</th>
                      <th>Sesi TOEFL</th>
                      <th>Skor TOEFL</th>
                      <th className="nowrap">Tanggal Terbit</th>
                      <th className="nowrap">Masa Berlaku</th>
                      <th>Status</th>
                      <th className="actions nowrap" style={{ textAlign: 'right' }}>Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paged.map((item) => {
                      const statusMeta = STATUS_BADGE[item.status_efektif] || {
                        label: item.status_efektif || 'Aktif',
                        badge: 'badge-muted',
                      };
                      const isRevoked = item.status_efektif === 'dicabut' || !item.bisa_dicetak;
                      const isExpired = item.status_efektif === 'kedaluwarsa' || item.is_expired;
                      const isDownloading = downloadingId === item.id_sertifikat;

                      return (
                        <tr key={item.id_sertifikat} className={isRevoked ? 'is-muted' : ''}>
                          <td className="nowrap" style={{ verticalAlign: 'middle' }}>
                            <p className="cell-title" style={{ fontFamily: 'monospace', fontSize: '0.86rem' }}>
                              {item.no_sertifikat}
                            </p>
                          </td>
                          <td style={{ verticalAlign: 'middle' }}>
                            <p className="cell-title">{item.program || 'Tes TOEFL'}</p>
                            {item.tanggal_kegiatan && (
                              <p className="cell-sub">
                                Pelaksanaan: {formatTanggalDate(item.tanggal_kegiatan)}
                              </p>
                            )}
                          </td>
                          <td className="nowrap" style={{ verticalAlign: 'middle' }}>
                            <p className="cell-title">{item.hasil_ringkas || '—'}</p>
                          </td>
                          <td className="nowrap cell-sub" style={{ verticalAlign: 'middle' }}>
                            {formatTanggalTerbit(item.tanggal_terbit)}
                          </td>
                          <td className="nowrap" style={{ verticalAlign: 'middle' }}>
                            <span className="cell-sub" style={isExpired ? { color: '#b45309', fontWeight: 600 } : undefined}>
                              {formatTanggalDate(item.berlaku_sampai, 'Berlaku selamanya')}
                            </span>
                          </td>
                          <td className="nowrap" style={{ verticalAlign: 'middle' }}>
                            <span className={`badge ${statusMeta.badge}`}>{statusMeta.label}</span>
                          </td>
                          <td className="actions nowrap" style={{ verticalAlign: 'middle', textAlign: 'right' }}>
                            {isRevoked ? (
                              <span
                                className="cell-sub"
                                title={item.alasan_tidak_bisa_cetak || 'Sertifikat telah dicabut'}
                                style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--danger)' }}
                              >
                                <Icon name="lock" size={14} /> Dicabut
                              </span>
                            ) : (
                              <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'flex-end', gap: 6 }}>
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  onClick={() => bukaPreviewToeflPdf(item)}
                                  title="Lihat pratinjau PDF sertifikat resmi"
                                >
                                  <Icon name="eye" size={14} /> Lihat PDF
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-outline btn-sm"
                                  onClick={() => handleDownloadToeflPdf(item)}
                                  disabled={isDownloading}
                                  title="Unduh file PDF sertifikat resmi"
                                >
                                  <Icon name="download" size={14} />
                                  {isDownloading ? 'Mengunduh...' : 'Unduh PDF'}
                                </button>
                              </div>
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
                  total={tampil.length}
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

      {pdfPreview && (
        <Modal
          title="Pratinjau Sertifikat TOEFL Resmi (PDF)"
          subtitle={`${pdfPreview.item?.no_sertifikat || ''} · ${pdfPreview.item?.program || 'Tes TOEFL'}`}
          size="xl"
          onClose={() => setPdfPreview(null)}
          footer={
            <>
              {validasiPathToefl && (
                <a
                  href={validasiPathToefl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-soft btn-sm"
                  style={{ marginRight: 'auto', textDecoration: 'none' }}
                >
                  <Icon name="shield" size={15} /> Cek Validasi Publik
                </a>
              )}
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setPdfPreview(null)}>
                Tutup
              </button>
              {pdfPreview.blobUrl && (
                <a
                  href={pdfPreview.blobUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-soft btn-sm"
                  style={{ textDecoration: 'none' }}
                >
                  <Icon name="eye" size={14} /> Buka di Tab Baru
                </a>
              )}
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => handleDownloadToeflPdf(pdfPreview.item)}
                disabled={pdfPreview.loading || downloadingId === pdfPreview.item?.id_sertifikat}
              >
                <Icon name="download" size={15} />
                {downloadingId === pdfPreview.item?.id_sertifikat ? 'Mengunduh...' : 'Unduh PDF'}
              </button>
            </>
          }
        >
          {(pdfPreview.item?.is_expired || pdfPreview.item?.status_efektif === 'kedaluwarsa') && (
            <div
              role="alert"
              style={{
                marginBottom: 14,
                padding: '10px 14px',
                borderRadius: 8,
                background: '#fffbeb',
                border: '1px solid #fde68a',
                color: '#92400e',
                fontSize: '0.84rem',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <Icon name="history" size={16} />
              <span>
                Masa berlaku sertifikat ini telah berakhir pada <strong>{formatTanggalDate(pdfPreview.item?.berlaku_sampai)}</strong>.
              </span>
            </div>
          )}

          {pdfPreview.loading ? (
            <p className="table-message">Memuat dokumen PDF sertifikat resmi...</p>
          ) : pdfPreview.error ? (
            <div className="table-message" role="alert">
              <p>{pdfPreview.error}</p>
            </div>
          ) : (
            <iframe
              title={`Preview Sertifikat ${pdfPreview.item?.no_sertifikat || ''}`}
              src={pdfPreview.blobUrl}
              style={{
                width: '100%',
                height: '72vh',
                minHeight: 520,
                border: '1px solid var(--line)',
                borderRadius: 8,
                background: '#eef2f6',
              }}
            />
          )}
        </Modal>
      )}
    </div>
  );
}
