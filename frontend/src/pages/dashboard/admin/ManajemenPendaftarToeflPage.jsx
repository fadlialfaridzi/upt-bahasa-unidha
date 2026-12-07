import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api from '../../../services/api.js';
import Icon from '../../../components/ui/Icon.jsx';
import Modal from '../../../components/ui/Modal.jsx';
import Pagination from '../../../components/ui/Pagination.jsx';
import { EmptyState, PageHeader } from '../../../components/dashboard/Widgets.jsx';
import DetailPesertaToeflModal, { kategoriPeserta } from './DetailPesertaToeflModal.jsx';
import { getFotoProfilUrl } from '../../../utils/profil.js';
import { slugifyFile, unduhExcel, unduhPdf } from '../../../utils/exportLaporan.js';

const inisialNama = (nama = '') => nama.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() || '').join('') || '?';

const STATUS_SESI = {
  terbuka: { label: 'Pendaftaran dibuka', badge: 'badge-success' },
  menunggu_override: { label: 'Menunggu persetujuan', badge: 'badge-warning' },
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
  alpha: { label: 'Alpha', badge: 'badge-danger' },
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
  const { sesiId } = useParams();
  const activeSesiId = sesiId ? Number(sesiId) : null;
  const [sesi, setSesi] = useState([]);
  const [filterSesi, setFilterSesi] = useState({ q: '', status: '', tanggal: '' });
  const [pageSesi, setPageSesi] = useState(1);
  const [pageSizeSesi, setPageSizeSesi] = useState(10);
  const [filterPendaftar, setFilterPendaftar] = useState({ q: '', pembayaran: '' });
  const [pagePendaftar, setPagePendaftar] = useState(1);
  const [pageSizePendaftar, setPageSizePendaftar] = useState(10);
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

  const loadSesi = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      setLoadingSesi(true);
      setErrorSesi('');
    }
    try {
      const params = {
        q: filterSesi.q.trim() || undefined,
        status: filterSesi.status || undefined,
      };
      const response = await api.get('/toefl/kuota', { params });
      setSesi(Array.isArray(response.data?.data) ? response.data.data : []);
      setErrorSesi('');
    } catch (error) {
      if (!silent) setErrorSesi(error.response?.data?.message || 'Gagal memuat daftar sesi TOEFL.');
    } finally {
      if (!silent) setLoadingSesi(false);
    }
  }, [filterSesi]);

  useEffect(() => {
    const timer = setTimeout(() => loadSesi(), filterSesi.q ? 300 : 0);
    return () => clearTimeout(timer);
  }, [loadSesi, filterSesi.q]);

  const selected = useMemo(
    () => (activeSesiId ? sesi.find((item) => item.id_sesi === activeSesiId) || null : null),
    [sesi, activeSesiId],
  );

  const loadPendaftar = useCallback(async ({ silent = false } = {}) => {
    const requestId = ++pendaftarRequest.current;
    if (!activeSesiId) {
      setPendaftar([]);
      setLoadingPendaftar(false);
      setErrorPendaftar('');
      return;
    }
    if (!silent) {
      setLoadingPendaftar(true);
      setErrorPendaftar('');
      setPendaftar([]);
    }
    try {
      const response = await api.get(`/toefl/sesi/${activeSesiId}/pendaftar`);
      if (requestId === pendaftarRequest.current) {
        setPendaftar(Array.isArray(response.data?.data) ? response.data.data : []);
        setErrorPendaftar('');
      }
    } catch (error) {
      if (requestId === pendaftarRequest.current && !silent) {
        setErrorPendaftar(error.response?.data?.message || 'Gagal memuat daftar pendaftar sesi.');
      }
    } finally {
      if (requestId === pendaftarRequest.current && !silent) setLoadingPendaftar(false);
    }
  }, [activeSesiId]);

  useEffect(() => {
    setFilterPendaftar({ q: '', pembayaran: '' });
    setPagePendaftar(1);
    loadPendaftar();
  }, [loadPendaftar]);

  useEffect(() => {
    const refreshAll = () => {
      if (document.visibilityState !== 'visible') return;
      loadSesi({ silent: true });
      if (activeSesiId) loadPendaftar({ silent: true });
    };
    const intervalId = window.setInterval(refreshAll, 30000);
    document.addEventListener('visibilitychange', refreshAll);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', refreshAll);
    };
  }, [loadSesi, loadPendaftar, activeSesiId]);

  useEffect(() => {
    if (!riwayatTarget) return undefined;
    let aktif = true;
    setLoadingRiwayat(true);
    setErrorRiwayat('');
    setErrorBukti('');
    setRiwayatPembayaran([]);
    setBuktiPreview(null);

    api.get(`/toefl/pendaftaran/${riwayatTarget.id_pendaftaran}/riwayat-pembayaran`)
      .then(async (response) => {
        if (!aktif) return;
        const list = Array.isArray(response.data?.data) ? response.data.data : [];
        setRiwayatPembayaran(list);
        const latestWithProof = list.find((item) => item.bukti_tersedia);
        if (latestWithProof) {
          setLoadingBuktiId(latestWithProof.id_riwayat);
          try {
            const proofRes = await api.get(
              `/toefl/pendaftaran/${riwayatTarget.id_pendaftaran}/riwayat-pembayaran/${latestWithProof.id_riwayat}/bukti`,
              { responseType: 'blob' },
            );
            if (!aktif) return;
            setBuktiPreview({
              id_riwayat: latestWithProof.id_riwayat,
              waktu: latestWithProof.waktu,
              url: URL.createObjectURL(proofRes.data),
              type: proofRes.data.type,
            });
          } catch (proofErr) {
            if (aktif) {
              setErrorBukti(proofErr.response?.status === 404
                ? 'File bukti tidak tersedia di server. Catatan aktivitas tetap tersimpan.'
                : 'Gagal memuat pratinjau bukti pembayaran.');
            }
          } finally {
            if (aktif) setLoadingBuktiId(null);
          }
        }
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
    if (buktiPreview?.id_riwayat === item.id_riwayat) return;
    setLoadingBuktiId(item.id_riwayat);
    setErrorBukti('');
    try {
      const response = await api.get(
        `/toefl/pendaftaran/${riwayatTarget.id_pendaftaran}/riwayat-pembayaran/${item.id_riwayat}/bukti`,
        { responseType: 'blob' },
      );
      setBuktiPreview({
        id_riwayat: item.id_riwayat,
        waktu: item.waktu,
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

  const filteredSesi = useMemo(() => (
    filterSesi.tanggal
      ? sesi.filter((item) => item.tanggal && String(item.tanggal).slice(0, 10) === filterSesi.tanggal)
      : sesi
  ), [sesi, filterSesi.tanggal]);

  const totalPagesSesi = Math.max(1, Math.ceil(filteredSesi.length / pageSizeSesi));
  const safePageSesi = Math.min(pageSesi, totalPagesSesi);
  const pagedSesi = useMemo(
    () => filteredSesi.slice((safePageSesi - 1) * pageSizeSesi, safePageSesi * pageSizeSesi),
    [filteredSesi, safePageSesi, pageSizeSesi],
  );

  const totalPagesPendaftar = Math.max(1, Math.ceil(daftarPendaftar.length / pageSizePendaftar));
  const safePagePendaftar = Math.min(pagePendaftar, totalPagesPendaftar);
  const pagedPendaftar = useMemo(
    () => daftarPendaftar.slice((safePagePendaftar - 1) * pageSizePendaftar, safePagePendaftar * pageSizePendaftar),
    [daftarPendaftar, safePagePendaftar, pageSizePendaftar],
  );

  const handleDownloadLaporanSesiExcel = () => {
    const today = new Date().toISOString().slice(0, 10);
    const headers = [
      'No',
      'Nama Sesi',
      'Tanggal Ujian',
      'Lokasi',
      'Total Pendaftar',
      'Kapasitas',
      'Pembayaran Lunas',
      'Belum Terverifikasi',
      'Status Sesi',
    ];
    const rows = filteredSesi.map((item, idx) => [
      idx + 1,
      item.nama_sesi || '-',
      formatTanggal(item.tanggal),
      item.ruang || 'Belum ditentukan',
      item.jumlah_pendaftar ?? 0,
      item.kuota_maks ?? 0,
      item.jumlah_terverifikasi ?? 0,
      item.jumlah_menunggu ?? 0,
      (STATUS_SESI[item.status] || STATUS_SESI.terbuka).label,
    ]);
    unduhExcel({
      filename: `laporan-sesi-toefl-${today}.xlsx`,
      sheetName: 'Rekap Sesi TOEFL',
      title: 'REKAP SESI UJIAN TOEFL ITP — UPT BAHASA UNIDHA',
      subtitle: `Total: ${filteredSesi.length} sesi · Diunduh: ${formatTanggalWaktu(new Date())}`,
      headers,
      rows,
    });
  };

  const handleDownloadPendaftarExcel = () => {
    const today = new Date().toISOString().slice(0, 10);
    const headers = [
      'No',
      'Nama Peserta',
      'Email',
      'Kategori',
      'NIM / Nomor Induk',
      'Program Studi / Unit',
      'Kode Tagihan',
      'Nominal Tagihan',
      'Status Pembayaran',
      'Kehadiran',
      'Nilai TOEFL',
      'Tanggal Daftar',
    ];
    const rows = daftarPendaftar.map((item, idx) => {
      const payment = getStatusPembayaran(item);
      const attendance = STATUS_KEHADIRAN[item.status_kehadiran];
      return [
        idx + 1,
        item.pengguna?.nama_lengkap || '-',
        item.pengguna?.email || '-',
        kategoriPeserta(item.pengguna?.tipe_pengguna).label,
        item.pengguna?.nim || '-',
        item.pengguna?.program_studi || '-',
        item.tagihan?.kode_tagihan || '-',
        item.tagihan ? formatRupiah(item.tagihan.total_tagihan) : '-',
        payment.label,
        attendance ? attendance.label : 'Belum absen',
        item.skor_toefl !== null && item.skor_toefl !== undefined ? item.skor_toefl : 'Belum diinput',
        formatTanggal(item.tanggal_daftar),
      ];
    });
    unduhExcel({
      filename: `laporan-pendaftar-${slugifyFile(selected?.nama_sesi)}-${today}.xlsx`,
      sheetName: 'Pendaftar TOEFL',
      title: `LAPORAN PENDAFTAR TOEFL — ${selected?.nama_sesi || 'Sesi TOEFL'}`,
      subtitle: `Jadwal: ${formatTanggal(selected?.tanggal)} · ${selected?.ruang || 'Lokasi belum ditentukan'} · Diunduh: ${formatTanggalWaktu(new Date())}`,
      headers,
      rows,
    });
  };

  const handleDownloadLaporanPendaftarPdf = async () => {
    const today = new Date().toISOString().slice(0, 10);
    await unduhPdf({
      filename: `laporan-pendaftar-${slugifyFile(selected?.nama_sesi)}-${today}.pdf`,
      title: `Laporan Pendaftar TOEFL — ${selected?.nama_sesi || 'Sesi TOEFL'}`,
      landscape: true,
      metaLeft: [
        ['Sesi', selected?.nama_sesi || '-'],
        ['Jadwal', `${formatTanggal(selected?.tanggal)} · ${selected?.ruang || 'Lokasi belum ditentukan'}`],
      ],
      metaRight: [
        ['Total / Lunas', `${ringkasanPendaftar.total} pendaftar (${ringkasanPendaftar.lunas} lunas)`],
        ['Sudah dinilai / Diunduh', `${ringkasanPendaftar.sudahDinilai} peserta · ${formatTanggalWaktu(new Date())}`],
      ],
      headers: ['No', 'Peserta', 'NIM / Unit', 'Pembayaran', 'Kehadiran', 'Nilai', 'Tgl Daftar'],
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        4: { cellWidth: 26 },
        5: { cellWidth: 22, halign: 'center' },
        6: { cellWidth: 28 },
      },
      rows: daftarPendaftar.map((item, idx) => {
        const payment = getStatusPembayaran(item);
        const attendance = STATUS_KEHADIRAN[item.status_kehadiran];
        const skor = item.skor_toefl !== null && item.skor_toefl !== undefined ? String(item.skor_toefl) : 'Belum diinput';
        return [
          idx + 1,
          `${item.pengguna?.nama_lengkap || '-'}\n${item.pengguna?.email || ''}`.trim(),
          `${item.pengguna?.nim || '-'}\n${item.pengguna?.program_studi || ''}`.trim(),
          `${payment.label}\n${item.tagihan?.kode_tagihan || '-'} · ${item.tagihan ? formatRupiah(item.tagihan.total_tagihan) : '-'}`,
          attendance ? attendance.label : 'Belum absen',
          skor,
          formatTanggal(item.tanggal_daftar),
        ];
      }),
    });
  };

  const detailPendaftar = activeSesiId && (
    <>
      <Link to="/dashboard/admin/toefl/pendaftar" className="back-link">
        <Icon name="arrowLeft" size={18} /> Kembali ke Daftar Sesi TOEFL
      </Link>
      <PageHeader
        eyebrow="TOEFL / Manajemen Pendaftar"
        title={selected?.nama_sesi || 'Daftar Pendaftar Sesi TOEFL'}
        subtitle={selected ? `${formatTanggal(selected.tanggal)} · ${selected.ruang || 'Lokasi belum ditentukan'}` : 'Memuat informasi sesi...'}
        action={(
          <div className="toolbar toefl-manager-actions">
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={handleDownloadPendaftarExcel}
              disabled={daftarPendaftar.length === 0}
              title="Unduh laporan pendaftar dalam format Microsoft Excel (.xlsx)"
            >
              <Icon name="download" size={16} /> Unduh Excel
            </button>
            <button
              type="button"
              className="btn btn-soft btn-sm"
              onClick={handleDownloadLaporanPendaftarPdf}
              disabled={daftarPendaftar.length === 0}
              title="Unduh laporan pendaftar langsung sebagai file PDF"
            >
              <Icon name="file" size={16} /> Unduh PDF
            </button>
            <Link to="/dashboard/admin/pembayaran" className="btn btn-soft btn-sm">
              <Icon name="wallet" size={16} /> Validasi pembayaran
            </Link>
            <Link to="/dashboard/admin/toefl/nilai" className="btn btn-primary btn-sm">
              <Icon name="clipboard" size={16} /> Pengelolaan nilai
            </Link>
          </div>
        )}
      />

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
                onChange={(event) => { setFilterPendaftar((value) => ({ ...value, q: event.target.value })); setPagePendaftar(1); }}
                aria-label="Cari pendaftar TOEFL"
              />
            </div>
            <select
              className="input input-plain select"
              value={filterPendaftar.pembayaran}
              onChange={(event) => { setFilterPendaftar((value) => ({ ...value, pembayaran: event.target.value })); setPagePendaftar(1); }}
              aria-label="Filter status pembayaran"
            >
              <option value="">Semua pembayaran</option>
              {FILTER_PEMBAYARAN.map((status) => (
                <option key={status.value} value={status.value}>{status.label}</option>
              ))}
            </select>
          </div>

          {loadingPendaftar ? (
            <p className="table-message">Memuat data pendaftar...</p>
          ) : errorPendaftar ? (
            <div className="table-message" role="alert">
              <p>{errorPendaftar}</p>
              <button type="button" className="btn btn-soft btn-sm" onClick={() => loadPendaftar()}>Coba lagi</button>
            </div>
          ) : daftarPendaftar.length === 0 ? (
            <EmptyState
              icon="users"
              title={pendaftar.length ? 'Tidak ada pendaftar yang cocok' : 'Belum ada pendaftar'}
              text={pendaftar.length ? 'Ubah kata kunci atau filter pembayaran.' : 'Peserta yang mendaftar pada sesi ini akan muncul di sini.'}
            />
          ) : (
            <>
              <div
                className="table-wrap table-wrap-flush-x toefl-manager-table-wrap"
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
                    {pagedPendaftar.map((item) => {
                    const payment = getStatusPembayaran(item);
                    const attendance = STATUS_KEHADIRAN[item.status_kehadiran];
                    const score = item.skor_toefl;
                    const fotoUrl = getFotoProfilUrl(item.pengguna?.foto_profil);
                    return (
                      <tr key={item.id_pendaftaran}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                            {fotoUrl ? (
                              <img
                                src={fotoUrl}
                                alt={item.pengguna?.nama_lengkap || 'Peserta'}
                                style={{
                                  width: 40,
                                  height: 40,
                                  borderRadius: '50%',
                                  objectFit: 'cover',
                                  border: '1.5px solid var(--line)',
                                  flexShrink: 0,
                                }}
                              />
                            ) : (
                              <span
                                aria-hidden="true"
                                style={{
                                  width: 40,
                                  height: 40,
                                  borderRadius: '50%',
                                  background: '#e9f2f0',
                                  color: 'var(--brand-800, #2e554e)',
                                  fontWeight: 700,
                                  fontSize: '0.82rem',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  flexShrink: 0,
                                }}
                              >
                                {inisialNama(item.pengguna?.nama_lengkap)}
                              </span>
                            )}
                            <div>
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
                            </div>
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
              <div style={{ margin: '0 -22px -22px' }}>
                <Pagination
                  total={daftarPendaftar.length}
                  page={safePagePendaftar}
                  pageSize={pageSizePendaftar}
                  onPageChange={setPagePendaftar}
                  onPageSizeChange={setPageSizePendaftar}
                />
              </div>
            </>
          )}
        </div>
      </section>
    </>
  );

  return (
    <div style={{ paddingBottom: 72 }}>
      {activeSesiId ? (
        detailPendaftar
      ) : (
        <>
          <PageHeader
            eyebrow="TOEFL / Administrasi ujian"
            title="Manajemen Pendaftar TOEFL"
            subtitle="Pilih sesi TOEFL untuk memantau status pembayaran, kehadiran, dan progres input nilai peserta."
            action={(
              <div className="toolbar toefl-manager-actions">
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={handleDownloadLaporanSesiExcel}
                  disabled={filteredSesi.length === 0}
                  title="Unduh rekap seluruh sesi TOEFL dalam format Microsoft Excel (.xlsx)"
                >
                  <Icon name="download" size={17} /> Unduh Excel
                </button>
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
                <h2 className="panel-title">Daftar sesi TOEFL</h2>
                <p className="panel-sub">Klik Lihat pendaftar untuk membuka halaman detail pendaftar sesi terkait.</p>
              </div>
              <span className="badge badge-muted">{filteredSesi.length} sesi</span>
            </header>
            <div className="panel-body">
              <div className="toolbar">
                <div className="input-wrap toolbar-search">
                  <Icon name="search" size={18} className="input-icon" />
                  <input
                    className="input"
                    placeholder="Cari nama sesi atau lokasi"
                    value={filterSesi.q}
                    onChange={(event) => { setFilterSesi((value) => ({ ...value, q: event.target.value })); setPageSesi(1); }}
                    aria-label="Cari sesi TOEFL"
                  />
                </div>
                <input
                  type="date"
                  className="input input-plain"
                  style={{ width: 'auto', minWidth: 165 }}
                  value={filterSesi.tanggal}
                  onChange={(event) => { setFilterSesi((value) => ({ ...value, tanggal: event.target.value })); setPageSesi(1); }}
                  aria-label="Filter tanggal ujian"
                  title="Filter berdasarkan tanggal ujian"
                />
                <select
                  className="input input-plain select"
                  value={filterSesi.status}
                  onChange={(event) => { setFilterSesi((value) => ({ ...value, status: event.target.value })); setPageSesi(1); }}
                  aria-label="Filter status sesi"
                >
                  <option value="">Semua status</option>
                  {Object.entries(STATUS_SESI).map(([value, status]) => (
                    <option key={value} value={value}>{status.label}</option>
                  ))}
                </select>
                {(filterSesi.q || filterSesi.status || filterSesi.tanggal) && (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => { setFilterSesi({ q: '', status: '', tanggal: '' }); setPageSesi(1); }}
                  >
                    <Icon name="x" size={14} /> Reset
                  </button>
                )}
              </div>

              {loadingSesi ? (
                <p className="table-message">Memuat daftar sesi TOEFL...</p>
              ) : errorSesi ? (
                <div className="table-message" role="alert">
                  <p>{errorSesi}</p>
                  <button type="button" className="btn btn-soft btn-sm" onClick={() => loadSesi()}>Coba lagi</button>
                </div>
              ) : filteredSesi.length === 0 ? (
                <EmptyState
                  icon="graduation"
                  title={sesi.length ? 'Tidak ada sesi yang cocok' : 'Belum ada sesi TOEFL'}
                  text={sesi.length ? 'Ubah kata kunci, tanggal ujian, atau filter status.' : 'Tambahkan sesi TOEFL di menu Kelola Sesi.'}
                />
              ) : (
                <>
                  <div
                    className="table-wrap table-wrap-flush-x toefl-manager-table-wrap toefl-manager-sesi-wrap"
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
                        {pagedSesi.map((item) => {
                          const status = STATUS_SESI[item.status] || STATUS_SESI.terbuka;
                          const total = item.jumlah_pendaftar ?? 0;
                          const kapasitas = item.kuota_maks || 0;
                          const persen = kapasitas ? Math.min(100, Math.round((total / kapasitas) * 100)) : 0;
                          return (
                            <tr key={item.id_sesi} id={`baris-sesi-toefl-${item.id_sesi}`} className="toefl-manager-sesi-row">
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
                                <Link
                                  to={`/dashboard/admin/toefl/pendaftar/${item.id_sesi}`}
                                  className="btn btn-soft btn-sm"
                                >
                                  Lihat pendaftar
                                </Link>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <div style={{ margin: '0 -22px -22px' }}>
                    <Pagination
                      total={filteredSesi.length}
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
        </>
      )}

      {detailTarget && (
        <DetailPesertaToeflModal pendaftaran={detailTarget} onClose={() => setDetailTarget(null)} />
      )}

      {riwayatTarget && (() => {
        const payStatus = getStatusPembayaran(riwayatTarget);
        const jumlahBukti = riwayatPembayaran.filter((item) => item.bukti_tersedia).length;
        return (
          <Modal
            title="Riwayat & Bukti Pembayaran"
            subtitle={`${riwayatTarget.pengguna?.nama_lengkap || 'Peserta'} · ${riwayatTarget.tagihan?.kode_tagihan || 'Tagihan TOEFL'}`}
            onClose={tutupRiwayat}
            size="lg"
          >
            {/* Ringkasan tagihan */}
            <div style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 14,
              flexWrap: 'wrap',
              padding: '12px 14px',
              marginBottom: 16,
              borderRadius: 10,
              background: '#f5f8f7',
              border: '1px solid #dfeae7',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap' }}>
                <div>
                  <span style={{ display: 'block', fontSize: '0.74rem', color: 'var(--muted)' }}>Nominal tagihan</span>
                  <strong style={{ fontSize: '0.98rem' }}>
                    {riwayatTarget.tagihan ? formatRupiah(riwayatTarget.tagihan.total_tagihan) : '—'}
                  </strong>
                </div>
                <div>
                  <span style={{ display: 'block', fontSize: '0.74rem', color: 'var(--muted)' }}>Status pembayaran</span>
                  <span className={`badge ${payStatus.badge}`}>{payStatus.label}</span>
                </div>
                <div>
                  <span style={{ display: 'block', fontSize: '0.74rem', color: 'var(--muted)' }}>Lokasi bayar</span>
                  <strong style={{ fontSize: '0.86rem' }}>DAL Bank UNIDHA</strong>
                </div>
              </div>
              {payStatus.key === 'menunggu_verifikasi' && (
                <Link to="/dashboard/admin/pembayaran?jenis_layanan=toefl" className="btn btn-primary btn-sm">
                  <Icon name="wallet" size={14} /> Verifikasi pembayaran
                </Link>
              )}
            </div>

            {loadingRiwayat ? (
              <p className="table-message">Memuat riwayat &amp; bukti pembayaran…</p>
            ) : errorRiwayat ? (
              <p className="toefl-payment-history-error" role="alert">{errorRiwayat}</p>
            ) : riwayatPembayaran.length === 0 ? (
              <EmptyState
                icon="file"
                title="Belum ada riwayat pembayaran"
                text="Aktivitas unggah dan verifikasi bukti pembayaran akan tampil di sini."
              />
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: 16, alignItems: 'start' }}>
                {/* Kolom kiri: Pratinjau bukti langsung tampil otomatis */}
                <section
                  aria-label="Pratinjau bukti pembayaran"
                  style={{
                    border: '1px solid var(--line)',
                    borderRadius: 10,
                    background: '#f7faf9',
                    overflow: 'hidden',
                  }}
                >
                  <div style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                    padding: '10px 14px',
                    borderBottom: '1px solid var(--line)',
                    background: '#fff',
                  }}>
                    <div>
                      <strong style={{ fontSize: '0.84rem', display: 'block' }}>Bukti pembayaran</strong>
                      {buktiPreview?.waktu && (
                        <small style={{ fontSize: '0.74rem', color: 'var(--muted)' }}>
                          Diunggah {formatTanggalWaktu(buktiPreview.waktu)}
                        </small>
                      )}
                    </div>
                    {buktiPreview?.url && (
                      <a
                        className="btn btn-soft btn-sm"
                        href={buktiPreview.url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <Icon name="externalLink" size={14} /> Tab baru
                      </a>
                    )}
                  </div>
                  <div style={{ padding: 14, minHeight: 220, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
                    {loadingBuktiId ? (
                      <p className="cell-sub" style={{ margin: 0 }}>Memuat pratinjau bukti…</p>
                    ) : errorBukti ? (
                      <p className="toefl-payment-history-error" role="alert" style={{ margin: 0, textAlign: 'center' }}>{errorBukti}</p>
                    ) : buktiPreview ? (
                      buktiPreview.type.startsWith('image/') ? (
                        <img
                          src={buktiPreview.url}
                          alt="Bukti pembayaran TOEFL"
                          style={{ maxHeight: 340, maxWidth: '100%', width: 'auto', objectFit: 'contain', borderRadius: 8, border: '1px solid var(--line)', background: '#fff' }}
                        />
                      ) : buktiPreview.type === 'application/pdf' ? (
                        <iframe
                          src={buktiPreview.url}
                          title="Bukti pembayaran TOEFL"
                          style={{ width: '100%', height: 360, border: '1px solid var(--line)', borderRadius: 8, background: '#fff' }}
                        />
                      ) : (
                        <a className="btn btn-outline btn-sm" href={buktiPreview.url} target="_blank" rel="noreferrer">
                          Buka file bukti
                        </a>
                      )
                    ) : (
                      <div style={{ textAlign: 'center', color: 'var(--muted)', padding: 12 }}>
                        <Icon name="file" size={26} />
                        <p style={{ margin: '8px 0 0', fontSize: '0.84rem' }}>Belum ada file bukti pembayaran.</p>
                      </div>
                    )}
                  </div>
                </section>

                {/* Kolom kanan: Log riwayat aktivitas */}
                <div>
                  <p style={{ margin: '0 0 8px', fontSize: '0.82rem', fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    Log aktivitas ({riwayatPembayaran.length})
                  </p>
                  <ol style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: 10 }}>
                    {riwayatPembayaran.map((item) => {
                      const status = STATUS_RIWAYAT[item.status] || STATUS_RIWAYAT.menunggu;
                      const sedangDitampilkan = buktiPreview?.id_riwayat === item.id_riwayat;
                      return (
                        <li
                          key={item.id_riwayat}
                          style={{
                            padding: '12px 14px',
                            border: `1px solid ${sedangDitampilkan ? 'var(--brand-700, #3b6a62)' : 'var(--line)'}`,
                            borderRadius: 10,
                            background: sedangDitampilkan ? '#f4f9f7' : '#fff',
                            display: 'grid',
                            gap: 6,
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <span className={`badge ${status.badge}`}>{status.label}</span>
                            <time dateTime={item.waktu} style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>
                              {formatTanggalWaktu(item.waktu)}
                            </time>
                          </div>
                          {item.nama_pelaku && (
                            <p className="cell-sub" style={{ margin: 0 }}>Oleh <strong>{item.nama_pelaku}</strong></p>
                          )}
                          {item.catatan && (
                            <p style={{ margin: 0, fontSize: '0.83rem' }}>
                              <strong>Catatan:</strong> {item.catatan}
                            </p>
                          )}
                          {item.bukti_tersedia && jumlahBukti > 1 && (
                            <div style={{ marginTop: 2 }}>
                              <button
                                type="button"
                                className={`btn btn-sm ${sedangDitampilkan ? 'btn-soft' : 'btn-outline'}`}
                                onClick={() => lihatBuktiRiwayat(item)}
                                disabled={loadingBuktiId === item.id_riwayat || sedangDitampilkan}
                              >
                                <Icon name="eye" size={14} />
                                {sedangDitampilkan ? 'Sedang ditampilkan' : 'Tampilkan bukti ini'}
                              </button>
                            </div>
                          )}
                          {!item.bukti_tersedia && item.status === 'menunggu' && (
                            <p className="cell-sub" style={{ margin: 0 }}>Bukti lama tidak tersimpan untuk pratinjau.</p>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                </div>
              </div>
            )}
          </Modal>
        );
      })()}
    </div>
  );
}

export default ManajemenPendaftarToeflPage;
