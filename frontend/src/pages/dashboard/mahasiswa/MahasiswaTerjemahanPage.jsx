import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'react-toastify';
import api from '../../../services/api.js';
import Icon from '../../../components/ui/Icon.jsx';
import Modal from '../../../components/ui/Modal.jsx';
import Pagination from '../../../components/ui/Pagination.jsx';
import { EmptyState, PageHeader } from '../../../components/dashboard/Widgets.jsx';

const STATUS = {
  menunggu_pengecekan: { label: 'Menunggu pengecekan', badge: 'badge-warning' },
  menunggu_pembayaran: { label: 'Menunggu pembayaran', badge: 'badge-warning' },
  menunggu_verifikasi: { label: 'Menunggu verifikasi', badge: 'badge-accent' },
  terverifikasi: { label: 'Pembayaran terverifikasi', badge: 'badge-success' },
  dialokasikan: { label: 'Menunggu penerjemah', badge: 'badge-accent' },
  dikerjakan: { label: 'Dalam pengerjaan', badge: 'badge-accent' },
  selesai: { label: 'Selesai', badge: 'badge-success' },
  revisi: { label: 'Revisi diajukan', badge: 'badge-warning' },
  dibatalkan: { label: 'Dibatalkan', badge: 'badge-danger' },
};

const TAGIHAN_STATUS = {
  menunggu_pembayaran: 'Belum dibayar',
  menunggu_verifikasi: 'Menunggu verifikasi',
  lunas: 'Lunas',
  kedaluwarsa: 'Kedaluwarsa',
  dibatalkan: 'Dibatalkan',
};

const MIN_ALASAN_REVISI = 10;
const MAX_ALASAN_REVISI = 1000;
const TIPE_BUKTI = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const MAKS_BUKTI = 5 * 1024 * 1024;

const formatTanggal = (value) => (value
  ? new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(value))
  : '—');

const formatTanggalWaktu = (value) => {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
};

const formatRupiah = (value) => (value == null
  ? 'Belum ditentukan'
  : new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(value)));

const labelRiwayat = (event) => {
  if (event.status === 'menunggu_pengecekan') {
    return 'Pesanan diajukan';
  }
  if (event.status === 'dialokasikan') {
    return event.keterangan?.toLocaleLowerCase('id-ID').includes('menerima')
      ? 'Penugasan diterima penerjemah'
      : 'Penerjemah ditugaskan';
  }
  if (event.status === 'dikerjakan') {
    return event.keterangan?.toLocaleLowerCase('id-ID').includes('revisi')
      ? 'Revisi sedang dikerjakan'
      : 'Sedang dikerjakan';
  }
  if (event.status === 'selesai') {
    return event.keterangan?.toLocaleLowerCase('id-ID').includes('revisi')
      ? 'Hasil revisi tersedia'
      : 'Hasil terjemahan tersedia';
  }
  return STATUS[event.status]?.label || event.status;
};

const getInfoPenolakanAdmin = (item) => {
  if (item?.status !== 'dibatalkan') return null;
  const riwayat = item.riwayat_status_terjemahan || [];
  const ev = [...riwayat]
    .reverse()
    .find((e) => e.status === 'dibatalkan' && /ditolak/i.test(e.keterangan || ''));
  if (!ev) return null;
  const match = (ev.keterangan || '').match(/:\s*(.+)$/);
  return {
    keterangan: ev.keterangan,
    alasan: match?.[1]?.trim() || '',
    waktu: ev.waktu,
  };
};

const buatTimeline = (item) => {
  const riwayat = item.riwayat_status_terjemahan || [];
  const adaRiwayatAwal = riwayat.some((event) => event.status === 'menunggu_pengecekan');
  const adaRiwayatAlokasi = riwayat.some(
    (event) => event.status === 'dialokasikan'
      && !event.keterangan?.toLocaleLowerCase('id-ID').includes('menerima'),
  );

  const timeline = [];

  if (!adaRiwayatAwal) {
    timeline.push({
      id: `ajuan-${item.id_pesanan}`,
      label: 'Pesanan diajukan',
      detail: 'Pengajuan Anda telah tercatat.',
      waktu: item.tanggal_ajuan,
    });
  }

  if (item.job_order?.tanggal_alokasi && !adaRiwayatAlokasi) {
    timeline.push({
      id: `alokasi-${item.job_order.id_job}`,
      label: 'Penerjemah ditugaskan',
      detail: 'Pesanan telah dialokasikan kepada penerjemah.',
      waktu: item.job_order.tanggal_alokasi,
    });
  }

  for (const event of riwayat) {
    timeline.push({
      id: `riwayat-${event.id_riwayat}`,
      label: labelRiwayat(event),
      detail: event.keterangan,
      waktu: event.waktu,
    });
  }

  return timeline.sort((a, b) => new Date(a.waktu) - new Date(b.waktu));
};

function MahasiswaTerjemahanPage() {
  const [pesanan, setPesanan] = useState([]);
  const [loading, setLoading] = useState(true);
  const [gagal, setGagal] = useState(false);
  const [cari, setCari] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [detailPesananId, setDetailPesananId] = useState(null);
  const [revisionId, setRevisionId] = useState(null);
  const [alasan, setAlasan] = useState('');
  const [submittingId, setSubmittingId] = useState(null);
  const [confirmTarget, setConfirmTarget] = useState(null);
  const [confirmingId, setConfirmingId] = useState(null);
  const [downloadingId, setDownloadingId] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelingId, setCancelingId] = useState(null);
  const [paymentTarget, setPaymentTarget] = useState(null);
  const [paymentFile, setPaymentFile] = useState(null);
  const [paymentError, setPaymentError] = useState('');
  const [uploadingPayment, setUploadingPayment] = useState(false);

  const loadPesanan = useCallback(async () => {
    setGagal(false);
    try {
      const response = await api.get('/terjemahan/my-orders');
      setPesanan(response.data.data || []);
    } catch {
      setGagal(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPesanan();
  }, [loadPesanan]);

  const filteredPesanan = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return pesanan.filter((item) => {
      if (statusFilter === 'ditolak_admin' && !getInfoPenolakanAdmin(item)) return false;
      if (statusFilter === 'dibatalkan' && (item.status !== 'dibatalkan' || getInfoPenolakanAdmin(item))) return false;
      if (statusFilter && !['ditolak_admin', 'dibatalkan'].includes(statusFilter) && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        (item.tarif_penerjemahan?.jenis_dokumen || '').toLowerCase().includes(q)
        || (item.tagihan?.kode_tagihan || '').toLowerCase().includes(q)
        || (item.tarif_penerjemahan?.bahasa_asal || '').toLowerCase().includes(q)
        || (item.tarif_penerjemahan?.bahasa_tujuan || '').toLowerCase().includes(q)
      );
    });
  }, [pesanan, cari, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredPesanan.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedPesanan = useMemo(
    () => filteredPesanan.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredPesanan, safePage, pageSize],
  );
  const detailTarget = pesanan.find((item) => item.id_pesanan === detailPesananId) || null;

  const bukaDetailPesanan = (idPesanan) => setDetailPesananId(idPesanan);

  const bukaFormRevisi = (idPesanan) => {
    setRevisionId(idPesanan);
    setAlasan('');
  };

  const bukaModalBayar = (item) => {
    setPaymentTarget(item);
    setPaymentFile(null);
    setPaymentError('');
  };

  const tutupModalBayar = () => {
    if (uploadingPayment) return;
    setPaymentTarget(null);
    setPaymentFile(null);
    setPaymentError('');
  };

  const pilihBukti = (file) => {
    setPaymentError('');
    setPaymentFile(null);
    if (!file) return;
    if (!TIPE_BUKTI.includes(file.type)) {
      setPaymentError('Format bukti harus JPG, PNG, WebP, atau PDF.');
      return;
    }
    if (file.size > MAKS_BUKTI) {
      setPaymentError('Ukuran file bukti maksimal 5 MB.');
      return;
    }
    setPaymentFile(file);
  };

  const kirimBuktiBayar = async (event) => {
    event.preventDefault();
    if (!paymentTarget || !paymentFile) {
      setPaymentError('Pilih berkas bukti pembayaran terlebih dahulu.');
      return;
    }
    setUploadingPayment(true);
    setPaymentError('');
    try {
      const form = new FormData();
      form.append('bukti', paymentFile);
      const res = await api.post(`/terjemahan/my-orders/${paymentTarget.id_pesanan}/pembayaran`, form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      toast.success(res.data?.message || 'Bukti pembayaran berhasil diunggah.');
      setPaymentTarget(null);
      setPaymentFile(null);
      await loadPesanan();
    } catch (error) {
      setPaymentError(error.response?.data?.message || 'Gagal mengunggah bukti pembayaran.');
    } finally {
      setUploadingPayment(false);
    }
  };

  const unduhHasil = async (item) => {
    setDownloadingId(item.id_pesanan);
    try {
      const response = await api.get(`/terjemahan/my-orders/${item.id_pesanan}/hasil`, {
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

  const kirimPengajuanRevisi = async (event, item) => {
    event.preventDefault();
    const alasanBersih = alasan.trim();
    if (alasanBersih.length < MIN_ALASAN_REVISI) {
      toast.error(`Jelaskan bagian yang perlu direvisi (minimal ${MIN_ALASAN_REVISI} karakter).`);
      return;
    }

    setSubmittingId(item.id_pesanan);
    try {
      const response = await api.post(`/terjemahan/my-orders/${item.id_pesanan}/revisi`, {
        alasan: alasanBersih,
      });
      toast.success(response.data.message);
      setRevisionId(null);
      setAlasan('');
      await loadPesanan();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal mengirim pengajuan revisi.');
    } finally {
      setSubmittingId(null);
    }
  };

  const konfirmasiSelesai = async () => {
    if (!confirmTarget) return;
    setConfirmingId(confirmTarget.id_pesanan);
    try {
      const response = await api.post(`/terjemahan/my-orders/${confirmTarget.id_pesanan}/konfirmasi-selesai`);
      toast.success(response.data?.message || 'Hasil terjemahan berhasil dikonfirmasi selesai.');
      setConfirmTarget(null);
      setRevisionId(null);
      setAlasan('');
      await loadPesanan();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal mengonfirmasi penerimaan hasil.');
    } finally {
      setConfirmingId(null);
    }
  };

  const batalkanPesanan = async () => {
    if (!cancelTarget) return;
    setCancelingId(cancelTarget.id_pesanan);
    try {
      const response = await api.post(`/terjemahan/my-orders/${cancelTarget.id_pesanan}/cancel`);
      toast.success(response.data?.message || 'Pesanan penerjemahan berhasil dibatalkan.');
      setCancelTarget(null);
      await loadPesanan();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal membatalkan pesanan penerjemahan.');
    } finally {
      setCancelingId(null);
    }
  };

  return (
    <div style={{ paddingBottom: 72 }}>
      <PageHeader
        eyebrow="Portal Peserta / Penerjemahan"
        title="Pesanan penerjemahan saya"
        subtitle="Pantau status pesanan, unggah bukti pembayaran, dan sampaikan bagian yang perlu diperbaiki setelah hasil tersedia."
        action={(
          <Link to="/dashboard/mahasiswa/terjemahan/ajukan" className="btn btn-primary">
            <Icon name="plus" size={16} /> Ajukan penerjemahan
          </Link>
        )}
      />

      <section className="panel student-translation-panel">
        <header className="panel-head student-translation-panel-head">
          <div>
            <h2 className="panel-title">Riwayat pesanan</h2>
            <p className="panel-sub">Lacak progres setiap tahap pesanan penerjemahan Anda secara real-time.</p>
          </div>
          <span className="badge badge-muted">{filteredPesanan.length} pesanan</span>
        </header>

        {!loading && !gagal && pesanan.length > 0 && (
          <div className="presensi-filter-bar" style={{ marginBottom: 14 }}>
            <div className="input-wrap">
              <Icon name="search" size={16} className="input-icon" />
              <input
                type="search"
                className="input"
                placeholder="Cari jenis dokumen, kode tagihan, atau bahasa..."
                value={cari}
                onChange={(e) => { setCari(e.target.value); setPage(1); }}
                aria-label="Cari pesanan penerjemahan"
              />
            </div>
            <select
              className="input input-plain select"
              aria-label="Filter status pesanan penerjemahan"
              value={statusFilter}
              onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
            >
              <option value="">Semua status ({pesanan.length})</option>
              {Object.entries(STATUS).map(([key, meta]) => (
                <option key={key} value={key}>{meta.label}</option>
              ))}
              <option value="ditolak_admin">Ditolak</option>
            </select>
          </div>
        )}

        {loading ? (
          <p className="table-message">Memuat pesanan penerjemahan...</p>
        ) : gagal ? (
          <div className="table-message">
            <p>Pesanan penerjemahan gagal dimuat.</p>
            <button type="button" className="btn btn-soft btn-sm" onClick={loadPesanan}>Coba lagi</button>
          </div>
        ) : filteredPesanan.length === 0 ? (
          <EmptyState
            icon="languages"
            title={pesanan.length === 0 ? 'Belum ada pesanan penerjemahan' : 'Tidak ada pesanan pada status ini'}
            text={pesanan.length === 0
              ? 'Pesanan yang Anda ajukan akan tampil di sini setelah tercatat oleh UPT Bahasa.'
              : 'Pilih status lain atau tampilkan semua status untuk melihat pesanan Anda.'}
          />
        ) : (
          <div className="table-wrap table-wrap-flush-x">
            <table className="table student-translation-table">
              <thead>
                <tr>
                  <th>Pesanan / Dokumen</th>
                  <th>Bahasa</th>
                  <th>Diajukan / Estimasi</th>
                  <th>Status</th>
                  <th>Tagihan</th>
                  <th className="actions">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {pagedPesanan.map((item) => {
                  const status = STATUS[item.status] || { label: item.status, badge: 'badge-muted' };
                  const job = item.job_order;
                  const tagihan = item.tagihan;
                  const penolakan = getInfoPenolakanAdmin(item);

                  return (
                    <tr key={item.id_pesanan}>
                      <td>
                        <p className="cell-title">{item.tarif_penerjemahan.jenis_dokumen}</p>
                        <p className="cell-sub">{tagihan?.kode_tagihan || 'Tagihan belum diterbitkan'}</p>
                      </td>
                      <td className="nowrap">
                        {item.tarif_penerjemahan.bahasa_asal} → {item.tarif_penerjemahan.bahasa_tujuan}
                      </td>
                      <td>
                        <p>{formatTanggal(item.tanggal_ajuan)}</p>
                        <p className="cell-sub">
                          {item.jumlah_halaman ?? '—'} lbr · {item.estimasi_hari != null ? `${item.estimasi_hari} hari kerja` : 'Estimasi manual'}
                        </p>
                        {job?.tenggat && <p className="cell-sub">Target {formatTanggal(job.tenggat)}</p>}
                      </td>
                      <td className="nowrap">
                        <span className={`badge ${status.badge}`}>
                          {penolakan ? 'Ditolak' : status.label}
                        </span>
                      </td>
                      <td>
                        <strong>{formatRupiah(tagihan ? tagihan.total_tagihan : item.estimasi_biaya)}</strong>
                        <p className="cell-sub">
                          {tagihan ? TAGIHAN_STATUS[tagihan.status] || tagihan.status : 'Estimasi biaya'}
                        </p>
                      </td>
                      <td className="actions">
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => bukaDetailPesanan(item.id_pesanan)}
                          aria-haspopup="dialog"
                          aria-label={`Lihat detail pesanan ${item.tarif_penerjemahan.jenis_dokumen}`}
                        >
                          Detail
                          <Icon name="chevronDown" size={14} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {!loading && !gagal && filteredPesanan.length > 0 && (
          <div style={{ margin: '0 -22px -22px' }}>
            <Pagination
              total={filteredPesanan.length}
              page={safePage}
              pageSize={pageSize}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
            />
          </div>
        )}
      </section>

      {detailTarget && (() => {
        const item = detailTarget;
        const status = STATUS[item.status] || { label: item.status, badge: 'badge-muted' };
        const job = item.job_order;
        const tagihan = item.tagihan;
        const penolakan = getInfoPenolakanAdmin(item);
        const pembayaranDitolak = tagihan?.pembayaran?.status === 'ditolak';
        const canUploadPayment = item.status === 'menunggu_pembayaran' && Boolean(tagihan);
        const canCancel = ['menunggu_pengecekan', 'menunggu_pembayaran'].includes(item.status)
          && (!tagihan || ['menunggu_pembayaran', 'kedaluwarsa'].includes(tagihan.status))
          && !tagihan?.pembayaran;
        const infoRevisi = item.info_revisi || null;
        const canRequestRevision = Boolean(
          infoRevisi
            ? infoRevisi.bisa_revisi
            : (item.status === 'selesai' && job?.status === 'selesai' && job.ada_hasil),
        );
        const canConfirmDone = Boolean(infoRevisi?.bisa_konfirmasi);
        const sudahKonfirmasiSelesai = Boolean(infoRevisi?.dikonfirmasi_selesai);
        const formId = `revision-form-${item.id_pesanan}`;
        const timeline = buatTimeline(item);

        return (
          <Modal
            title={item.tarif_penerjemahan.jenis_dokumen}
            subtitle={tagihan?.kode_tagihan || 'Tagihan belum diterbitkan'}
            onClose={() => setDetailPesananId(null)}
            size="lg"
          >
            <article className="student-translation-card">
              <div className="student-translation-meta">
                <span><strong>Bahasa</strong>{item.tarif_penerjemahan.bahasa_asal} → {item.tarif_penerjemahan.bahasa_tujuan}</span>
                <span><strong>Diajukan</strong>{formatTanggal(item.tanggal_ajuan)}</span>
                <span><strong>Halaman &amp; Estimasi</strong>{item.jumlah_halaman ?? '—'} lbr · {item.estimasi_hari != null ? `${item.estimasi_hari} hari kerja` : 'Ditentukan manual oleh Admin'}</span>
                <span>
                  <strong>{tagihan ? 'Tagihan final' : 'Estimasi biaya'}</strong>
                  {tagihan
                    ? `${formatRupiah(tagihan.total_tagihan)} (${TAGIHAN_STATUS[tagihan.status] || tagihan.status})`
                    : formatRupiah(item.estimasi_biaya)}
                </span>
                {job?.tenggat && (
                  <span><strong>Target selesai</strong>{formatTanggal(job.tenggat)}</span>
                )}
                {tagihan?.batas_bayar && item.status === 'menunggu_pembayaran' && (
                  <span><strong>Batas bayar</strong>{formatTanggal(tagihan.batas_bayar)}</span>
                )}
              </div>

              {penolakan && (
                <div className="alert alert-danger" role="alert" style={{ marginBottom: 14 }}>
                  <Icon name="alert" size={18} style={{ flexShrink: 0 }} />
                  <div style={{ flex: 1 }}>
                    <strong>Pengajuan ditolak oleh Admin.</strong>
                    <p style={{ margin: '4px 0 0', fontSize: '0.86rem' }}>
                      {penolakan.alasan
                        ? `Alasan: ${penolakan.alasan}`
                        : 'Dokumen belum memenuhi persyaratan. Silakan perbaiki dokumen Anda lalu ajukan ulang.'}
                    </p>
                  </div>
                  <Link to="/dashboard/mahasiswa/terjemahan/ajukan" className="btn btn-outline btn-sm" style={{ flexShrink: 0, textDecoration: 'none' }}>
                    Ajukan Ulang
                  </Link>
                </div>
              )}

              {pembayaranDitolak && item.status === 'menunggu_pembayaran' && (
                <div className="notice notice-warning" role="status">
                  <Icon name="alert" size={18} />
                  <p>
                    <strong>Bukti pembayaran sebelumnya ditolak.</strong>{' '}
                    {tagihan.pembayaran.catatan || 'Silakan unggah ulang bukti pembayaran yang sesuai.'}
                  </p>
                </div>
              )}

              {canUploadPayment && (
                <div className="student-translation-result">
                  <Icon name="wallet" size={17} />
                  <span>
                    Tagihan <strong>{formatRupiah(tagihan.total_tagihan)}</strong> siap dibayar.
                  </span>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => {
                        setDetailPesananId(null);
                        bukaModalBayar(item);
                      }}
                    >
                      <Icon name="upload" size={15} />
                      {pembayaranDitolak ? 'Unggah ulang bukti bayar' : 'Unggah bukti bayar'}
                    </button>
                    <Link to="/dashboard/mahasiswa/tagihan" className="btn btn-outline btn-sm">
                      Lihat di Tagihan Saya
                    </Link>
                  </div>
                </div>
              )}

              <details className="student-translation-timeline">
                <summary>
                  <span>
                    <strong>Progres pesanan</strong>
                    <small>{status.label}</small>
                  </span>
                  <span className="student-translation-timeline-count">{timeline.length} tahap</span>
                </summary>
                <ol>
                  {timeline.map((event) => (
                    <li key={event.id}>
                      <span className="student-translation-timeline-dot" />
                      <div>
                        <strong>{event.label}</strong>
                        {event.detail && <p>{event.detail}</p>}
                        <small>{formatTanggalWaktu(event.waktu)}</small>
                      </div>
                    </li>
                  ))}
                </ol>
              </details>

              {canCancel && (
                <div className="student-translation-result">
                  <span>Pesanan dapat dibatalkan sebelum bukti pembayaran diunggah.</span>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => {
                      setDetailPesananId(null);
                      setCancelTarget(item);
                    }}
                  >
                    Batalkan Pesanan
                  </button>
                </div>
              )}

              {job?.versi_hasil > 0 && (
                <div className="student-translation-result">
                  <Icon name="file" size={17} />
                  <span>
                    Hasil versi {job.versi_hasil} tersedia
                    {job.tanggal_unggah_hasil ? ` · diunggah ${formatTanggal(job.tanggal_unggah_hasil)}` : ''}
                  </span>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => unduhHasil(item)}
                    disabled={downloadingId === item.id_pesanan}
                  >
                    <Icon name="download" size={15} />
                    {downloadingId === item.id_pesanan ? 'Menyiapkan...' : 'Unduh hasil'}
                  </button>
                </div>
              )}

              {(item.status === 'revisi' || job?.batas_revisi) && (
                <div className="student-translation-revision-note" role="status">
                  <strong>Catatan revisi Anda</strong>
                  <p>{job?.catatan_revisi || 'Pengajuan revisi sudah diterima dan menunggu tindak lanjut penerjemah.'}</p>
                  {job?.batas_revisi && (
                    <p>Batas waktu revisi: <strong>{formatTanggal(job.batas_revisi)}</strong> (3 hari kerja sejak diajukan).</p>
                  )}
                  <small>Penerjemah akan melihat catatan ini sebelum mengunggah hasil revisi.</small>
                </div>
              )}

              {sudahKonfirmasiSelesai ? (
                <div
                  role="status"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '10px 14px',
                    borderRadius: 'var(--radius-sm)',
                    background: '#f0fdf4',
                    border: '1px solid #bbf7d0',
                    color: '#166534',
                    fontSize: '0.84rem',
                  }}
                >
                  <Icon name="checkCircle" size={17} style={{ flexShrink: 0 }} />
                  <span>
                    <strong>Pesanan selesai final.</strong> Hasil terjemahan telah Anda konfirmasi diterima
                    {infoRevisi?.tanggal_konfirmasi ? ` pada ${formatTanggal(infoRevisi.tanggal_konfirmasi)}` : ''}.
                  </span>
                </div>
              ) : (canRequestRevision || canConfirmDone) ? (
                revisionId === item.id_pesanan ? (
                  <form id={formId} className="student-translation-revision-form" onSubmit={(event) => kirimPengajuanRevisi(event, item)}>
                    <label className="field" htmlFor={`revision-reason-${item.id_pesanan}`}>
                      <span className="field-label">Bagian yang perlu direvisi</span>
                      <textarea
                        id={`revision-reason-${item.id_pesanan}`}
                        className="input"
                        value={alasan}
                        onChange={(event) => setAlasan(event.target.value)}
                        minLength={MIN_ALASAN_REVISI}
                        maxLength={MAX_ALASAN_REVISI}
                        rows={4}
                        placeholder="Contoh: Mohon perbaiki penulisan nama pada halaman pertama dan cek kembali paragraf kedua."
                        required
                      />
                      <small className="student-translation-help">
                        Jelaskan secara spesifik agar penerjemah tahu bagian yang perlu diperbaiki. {alasan.trim().length}/{MAX_ALASAN_REVISI} karakter.
                      </small>
                    </label>
                    <div className="student-translation-form-actions">
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => { setRevisionId(null); setAlasan(''); }}
                        disabled={submittingId === item.id_pesanan}
                      >
                        Batal
                      </button>
                      <button
                        type="submit"
                        className="btn btn-primary btn-sm"
                        disabled={submittingId === item.id_pesanan || alasan.trim().length < MIN_ALASAN_REVISI}
                      >
                        <Icon name="edit" size={15} />
                        {submittingId === item.id_pesanan ? 'Mengirim...' : 'Kirim pengajuan revisi'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div style={{ display: 'grid', gap: 10 }}>
                    {infoRevisi && (
                      <p className="student-translation-hint" style={{ margin: 0 }}>
                        {infoRevisi.sisa_revisi <= 0
                          ? `Kuota revisi (${infoRevisi.maks_revisi}×) telah habis. Silakan konfirmasi penerimaan hasil.`
                          : infoRevisi.batas_waktu_terlewat
                            ? 'Masa pengajuan revisi (7 hari sejak unggah hasil) telah berakhir. Silakan konfirmasi penerimaan hasil.'
                            : `Sisa kuota revisi: ${infoRevisi.sisa_revisi} dari ${infoRevisi.maks_revisi}×${infoRevisi.batas_pengajuan_revisi ? ` · Berlaku hingga ${formatTanggal(infoRevisi.batas_pengajuan_revisi)}` : ''}.`}
                      </p>
                    )}
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                      {canConfirmDone && (
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => setConfirmTarget(item)}
                        >
                          <Icon name="checkCircle" size={16} /> Terima Hasil
                        </button>
                      )}
                      {canRequestRevision && (
                        <button type="button" className="btn btn-outline" onClick={() => bukaFormRevisi(item.id_pesanan)}>
                          <Icon name="edit" size={16} /> Ajukan revisi
                        </button>
                      )}
                    </div>
                  </div>
                )
              ) : item.status === 'selesai' ? (
                <p className="student-translation-hint">Tombol revisi akan tersedia setelah penerjemah mengunggah hasil.</p>
              ) : null}
            </article>
          </Modal>
        );
      })()}

      {confirmTarget && (
        <Modal
          title="Terima hasil terjemahan?"
          subtitle={confirmTarget.tarif_penerjemahan?.jenis_dokumen || 'Dokumen penerjemahan'}
          onClose={() => !confirmingId && setConfirmTarget(null)}
          busy={Boolean(confirmingId)}
          footer={(
            <>
              <button type="button" className="btn btn-outline" onClick={() => setConfirmTarget(null)} disabled={Boolean(confirmingId)}>
                Kembali
              </button>
              <button type="button" className="btn btn-primary" onClick={konfirmasiSelesai} disabled={Boolean(confirmingId)}>
                {confirmingId ? 'Menyimpan...' : 'Ya, Terima Hasil'}
              </button>
            </>
          )}
        >
          <p>
            Dengan mengonfirmasi penerimaan hasil, pesanan ini akan dianggap <strong>selesai final</strong> dan tidak dapat diajukan revisi lagi. Anda tetap dapat mengunduh dokumen hasil kapan saja.
          </p>
        </Modal>
      )}

      {cancelTarget && (
        <Modal
          title="Batalkan pesanan penerjemahan?"
          subtitle={cancelTarget.tarif_penerjemahan?.jenis_dokumen || 'Pesanan penerjemahan'}
          onClose={() => {
            if (cancelingId !== cancelTarget.id_pesanan) setCancelTarget(null);
          }}
          busy={cancelingId === cancelTarget.id_pesanan}
          size="sm"
          footer={(
            <>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => setCancelTarget(null)}
                disabled={cancelingId === cancelTarget.id_pesanan}
              >
                Kembali
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={batalkanPesanan}
                disabled={cancelingId === cancelTarget.id_pesanan}
              >
                {cancelingId === cancelTarget.id_pesanan ? 'Membatalkan...' : 'Ya, Batalkan Pesanan'}
              </button>
            </>
          )}
        >
          <p>
            Pesanan ini akan dibatalkan. Jika tagihan sudah terbit tetapi belum ada bukti pembayaran, tagihan tersebut juga akan dibatalkan.
          </p>
          <p className="field-hint">Pembatalan tidak dapat dilakukan setelah bukti pembayaran diunggah.</p>
        </Modal>
      )}

      {paymentTarget && (
        <Modal
          title="Unggah Bukti Pembayaran Penerjemahan"
          subtitle={[paymentTarget.tarif_penerjemahan?.jenis_dokumen, paymentTarget.tagihan?.kode_tagihan].filter(Boolean).join(' · ')}
          onClose={tutupModalBayar}
          busy={uploadingPayment}
          size="md"
          footer={(
            <>
              <button type="button" className="btn btn-outline" onClick={tutupModalBayar} disabled={uploadingPayment}>
                Batal
              </button>
              <button
                type="submit"
                form="upload-bukti-terjemahan-form"
                className="btn btn-primary"
                disabled={uploadingPayment || !paymentFile}
              >
                <Icon name="upload" size={15} />
                {uploadingPayment ? 'Mengunggah...' : 'Kirim bukti pembayaran'}
              </button>
            </>
          )}
        >
          <form id="upload-bukti-terjemahan-form" onSubmit={kirimBuktiBayar} className="form-grid">
            <div className="field field-full">
              <div className="notice" style={{ display: 'block' }}>
                <p style={{ margin: 0 }}>
                  Total tagihan: <strong>{formatRupiah(paymentTarget.tagihan?.total_tagihan)}</strong>
                </p>
                {paymentTarget.tagihan?.batas_bayar && (
                  <p style={{ margin: '4px 0 0', fontSize: '0.84rem' }}>
                    Batas bayar: {formatTanggal(paymentTarget.tagihan.batas_bayar)}
                  </p>
                )}
              </div>
            </div>
            <div className="field field-full">
              <label htmlFor="bukti-terjemahan-input" className="field-label">
                Berkas bukti pembayaran (JPG, PNG, WebP, atau PDF · maks. 5 MB) *
              </label>
              <input
                id="bukti-terjemahan-input"
                type="file"
                accept=".jpg,.jpeg,.png,.webp,.pdf"
                className="input input-plain"
                onChange={(e) => pilihBukti(e.target.files?.[0] || null)}
                disabled={uploadingPayment}
              />
              {paymentFile && (
                <p className="field-hint">
                  Dipilih: <strong>{paymentFile.name}</strong> ({(paymentFile.size / 1024 / 1024).toFixed(2)} MB)
                </p>
              )}
              {paymentError && <p className="field-error">{paymentError}</p>}
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

export default MahasiswaTerjemahanPage;
