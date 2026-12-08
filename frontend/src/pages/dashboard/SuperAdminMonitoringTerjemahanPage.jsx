import { useEffect, useMemo, useState } from 'react';
import api from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { EmptyState, PageHeader, StatGrid } from '../../components/dashboard/Widgets.jsx';
import { ChartCard, ColumnChart, SegmentedBar } from '../../components/dashboard/Charts.jsx';
import Icon from '../../components/ui/Icon.jsx';
import Pagination from '../../components/ui/Pagination.jsx';
import { unduhPdf } from '../../utils/exportLaporan.js';

const STATUS_PESANAN_OPTIONS = [
  { key: 'menunggu_pengecekan', label: 'Menunggu Pengecekan', badge: 'badge-warning' },
  { key: 'menunggu_pembayaran', label: 'Menunggu Pembayaran', badge: 'badge-warning' },
  { key: 'menunggu_verifikasi', label: 'Menunggu Verifikasi', badge: 'badge-accent' },
  { key: 'terverifikasi', label: 'Terverifikasi (Siap Alokasi)', badge: 'badge-muted' },
  { key: 'dialokasikan', label: 'Dialokasikan', badge: 'badge-accent' },
  { key: 'dikerjakan', label: 'Dikerjakan', badge: 'badge-accent' },
  { key: 'selesai', label: 'Selesai', badge: 'badge-success' },
  { key: 'revisi', label: 'Revisi', badge: 'badge-warning' },
  { key: 'dibatalkan', label: 'Dibatalkan', badge: 'badge-danger' },
];

const STATUS_PESANAN_MAP = Object.fromEntries(STATUS_PESANAN_OPTIONS.map((item) => [item.key, item]));

// Hanya enum status tagihan yang relevan untuk layanan penerjemahan (tanpa angsuran/cicilan pelatihan)
const STATUS_TAGIHAN_OPTIONS = [
  { key: 'belum_terbit', label: 'Belum Terbit', badge: 'badge-muted' },
  { key: 'menunggu_pembayaran', label: 'Menunggu Pembayaran', badge: 'badge-warning' },
  { key: 'menunggu_verifikasi', label: 'Menunggu Verifikasi', badge: 'badge-accent' },
  { key: 'lunas', label: 'Lunas', badge: 'badge-success' },
  { key: 'kedaluwarsa', label: 'Kedaluwarsa', badge: 'badge-danger' },
  { key: 'dibatalkan', label: 'Dibatalkan', badge: 'badge-danger' },
];

const STATUS_TAGIHAN_MAP = Object.fromEntries(STATUS_TAGIHAN_OPTIONS.map((item) => [item.key, item]));

const STATUS_JOB_OPTIONS = [
  { key: 'belum_dialokasikan', label: 'Belum Dialokasikan', badge: 'badge-muted' },
  { key: 'ditugaskan', label: 'Ditugaskan', badge: 'badge-warning' },
  { key: 'diterima', label: 'Diterima', badge: 'badge-accent' },
  { key: 'dikerjakan', label: 'Dikerjakan', badge: 'badge-accent' },
  { key: 'revisi', label: 'Revisi', badge: 'badge-warning' },
  { key: 'selesai', label: 'Selesai', badge: 'badge-success' },
];

const STATUS_JOB_MAP = {
  ...Object.fromEntries(STATUS_JOB_OPTIONS.map((item) => [item.key, item])),
  dibatalkan: { key: 'dibatalkan', label: 'Dibatalkan', badge: 'badge-danger' },
};

// 6 tahap layanan konsisten dengan backend `distribusi_tahap` (termasuk key `pengecekan_dan_bayar`)
const TAHAP_LAYANAN_META = [
  { key: 'pengecekan_dan_bayar', label: 'Pengecekan & Pembayaran', color: '#d9b400', ink: '#1a2b28' },
  { key: 'siap_alokasi', label: 'Siap Dialokasikan', color: '#4b7d74', ink: '#ffffff' },
  { key: 'proses_penerjemahan', label: 'Proses Penerjemahan', color: '#008570', ink: '#ffffff' },
  { key: 'revisi', label: 'Revisi', color: '#cf5f25', ink: '#ffffff' },
  { key: 'selesai', label: 'Selesai', color: '#2c7f55', ink: '#ffffff' },
  { key: 'dibatalkan', label: 'Dibatalkan', color: '#c94040', ink: '#ffffff' },
];

const INITIAL_SERVICE_LIMIT = 6;

const INITIAL_FILTER = {
  q: '',
  tanggal_mulai: '',
  tanggal_selesai: '',
  status: '',
  status_tagihan: '',
  status_job: '',
  jenis_dokumen: '',
};

const EMPTY_RINGKASAN = {
  total_permintaan: 0,
  permintaan_aktif: 0,
  menunggu_proses_admin: 0,
  menunggu_pengecekan: 0,
  menunggu_pembayaran: 0,
  menunggu_verifikasi: 0,
  siap_dialokasikan: 0,
  dalam_proses_penerjemahan: 0,
  job_belum_dialokasikan: 0,
  job_dialokasikan: 0,
  job_dikerjakan: 0,
  permintaan_revisi: 0,
  permintaan_selesai: 0,
  permintaan_dibatalkan: 0,
  tingkat_penyelesaian: 0,
  job_terlambat_aktif: 0,
  selesai_melewati_tenggat: 0,
  total_pernah_revisi: 0,
};

const parseIsoDateUtc = (iso) => {
  if (!iso || typeof iso !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    Number.isNaN(date.getTime())
    || date.getUTCFullYear() !== year
    || date.getUTCMonth() !== month - 1
    || date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
};

const formatTanggalLengkap = (iso) => {
  const date = parseIsoDateUtc(iso);
  if (!date) return '—';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
};

const formatTanggalPendek = (iso, sertakanTahun = false) => {
  const date = parseIsoDateUtc(iso);
  if (!date) return iso || '—';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    ...(sertakanTahun ? { year: '2-digit' } : {}),
    timeZone: 'UTC',
  }).format(date);
};

const formatPersen = (nilai) => {
  const angka = Number(nilai);
  if (!Number.isFinite(angka)) return '0%';
  const dibulatkan = Math.round(angka * 10) / 10;
  return `${Number.isInteger(dibulatkan) ? dibulatkan : String(dibulatkan).replace('.', ',')}%`;
};

const formatJenisDokumen = (value) => {
  if (!value) return '—';
  return String(value)
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
};

const badgeStatusTenggat = (statusTenggat, hariTerlambat) => {
  switch (statusTenggat) {
    case 'terlambat':
      return { label: `Terlambat ${hariTerlambat} hari`, badge: 'badge-danger' };
    case 'tenggat_hari_ini':
      return { label: 'Tenggat hari ini', badge: 'badge-warning' };
    case 'dalam_tenggat':
      return { label: 'Dalam tenggat', badge: 'badge-muted' };
    case 'selesai_tepat_waktu':
      return { label: 'Selesai tepat waktu', badge: 'badge-success' };
    case 'selesai_melewati_tenggat':
      return { label: `Lewat tenggat (${hariTerlambat} hr)`, badge: 'badge-warning' };
    case 'dibatalkan':
      return { label: 'Dibatalkan', badge: 'badge-muted' };
    default:
      return { label: 'Belum ada job', badge: 'badge-muted' };
  }
};

const isFilterTerisi = (filterObj) => Object.values(filterObj).some((val) => String(val || '').trim() !== '');

const bangunQueryParams = (filterObj) => {
  const params = {};
  const entries = [
    ['tanggal_mulai', filterObj.tanggal_mulai],
    ['tanggal_selesai', filterObj.tanggal_selesai],
    ['status', filterObj.status],
    ['status_tagihan', filterObj.status_tagihan],
    ['status_job', filterObj.status_job],
    ['jenis_dokumen', filterObj.jenis_dokumen],
    ['q', filterObj.q],
  ];
  for (const [key, raw] of entries) {
    const clean = typeof raw === 'string' ? raw.trim() : '';
    if (clean) params[key] = clean;
  }
  return params;
};

function SuperAdminMonitoringTerjemahanPage() {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === 'super_admin';

  // Filter draft (input form) & filter aktif yang sudah diterapkan
  const [draftFilter, setDraftFilter] = useState(INITIAL_FILTER);
  const [appliedFilter, setAppliedFilter] = useState(INITIAL_FILTER);
  const [reloadKey, setReloadKey] = useState(0);

  // Data & UI states
  const [monitoring, setMonitoring] = useState(null);
  const [opsiJenisDokumen, setOpsiJenisDokumen] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [showAllServices, setShowAllServices] = useState(false);

  // Validasi rentang tanggal pada draft form
  const draftDateError = useMemo(() => {
    if (
      draftFilter.tanggal_mulai
      && draftFilter.tanggal_selesai
      && draftFilter.tanggal_mulai > draftFilter.tanggal_selesai
    ) {
      return 'Tanggal mulai tidak boleh lebih besar dari tanggal selesai.';
    }
    return '';
  }, [draftFilter.tanggal_mulai, draftFilter.tanggal_selesai]);

  const hasDraftFilter = useMemo(() => isFilterTerisi(draftFilter), [draftFilter]);
  const hasAppliedFilter = useMemo(() => isFilterTerisi(appliedFilter), [appliedFilter]);

  const hasPendingChanges = useMemo(
    () => Object.keys(INITIAL_FILTER).some(
      (key) => String(draftFilter[key] || '').trim() !== String(appliedFilter[key] || '').trim(),
    ),
    [draftFilter, appliedFilter],
  );

  // Fetch data monitoring dari GET /api/terjemahan/monitoring
  useEffect(() => {
    if (!isSuperAdmin) return undefined;

    const controller = new AbortController();
    let active = true;

    const loadMonitoring = async () => {
      setLoading(true);
      setErrorMessage('');
      setMonitoring(null);
      try {
        const params = bangunQueryParams(appliedFilter);
        const res = await api.get('/terjemahan/monitoring', {
          params,
          signal: controller.signal,
        });
        if (!active) return;

        const payload = res.data || {};
        setMonitoring({
          ringkasan: payload.ringkasan || EMPTY_RINGKASAN,
          distribusi_status: Array.isArray(payload.distribusi_status) ? payload.distribusi_status : [],
          distribusi_tahap: Array.isArray(payload.distribusi_tahap) ? payload.distribusi_tahap : [],
          distribusi_job: Array.isArray(payload.distribusi_job) ? payload.distribusi_job : [],
          distribusi_layanan: Array.isArray(payload.distribusi_layanan) ? payload.distribusi_layanan : [],
          tren_permintaan: Array.isArray(payload.tren_permintaan) ? payload.tren_permintaan : [],
          data: Array.isArray(payload.data) ? payload.data : [],
        });

        const jenisFromApi = Array.isArray(payload.opsi_filter?.jenis_dokumen)
          ? payload.opsi_filter.jenis_dokumen.filter(Boolean)
          : [];
        setOpsiJenisDokumen(jenisFromApi);
        setShowAllServices(false);
      } catch (err) {
        if (!active) return;
        if (err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError') return;
        const msg = err?.response?.data?.message
          || 'Gagal memuat data monitoring penerjemahan. Pastikan layanan backend berjalan.';
        setErrorMessage(msg);
      } finally {
        if (active) setLoading(false);
      }
    };

    loadMonitoring();
    return () => {
      active = false;
      controller.abort();
    };
  }, [isSuperAdmin, appliedFilter, reloadKey]);

  const handleFieldChange = (field) => (event) => {
    const value = event.target.value;
    setDraftFilter((prev) => ({ ...prev, [field]: value }));
  };

  const handleApplyFilter = (event) => {
    event.preventDefault();
    if (draftDateError) return;
    setAppliedFilter({ ...draftFilter, q: draftFilter.q.trim() });
    setReloadKey((prev) => prev + 1);
  };

  const handleResetFilter = () => {
    setDraftFilter(INITIAL_FILTER);
    setAppliedFilter(INITIAL_FILTER);
    setReloadKey((prev) => prev + 1);
  };

  const handleReload = () => {
    setReloadKey((prev) => prev + 1);
  };

  const ringkasan = monitoring?.ringkasan || EMPTY_RINGKASAN;
  const pesananList = useMemo(() => monitoring?.data || [], [monitoring]);
  const trenPermintaan = useMemo(() => monitoring?.tren_permintaan || [], [monitoring]);
  const distribusiLayanan = useMemo(() => monitoring?.distribusi_layanan || [], [monitoring]);

  const totalNonBatal = Math.max(0, ringkasan.total_permintaan - ringkasan.permintaan_dibatalkan);

  // Normalisasi 6 tahap layanan dari backend `distribusi_tahap` (termasuk `pengecekan_dan_bayar`)
  const distribusiTahapLengkap = useMemo(() => {
    const rawMap = new Map(
      (monitoring?.distribusi_tahap || []).map((item) => [item.tahap, item]),
    );
    const total = TAHAP_LAYANAN_META.reduce(
      (acc, meta) => acc + (Number(rawMap.get(meta.key)?.jumlah) || 0),
      0,
    );
    return TAHAP_LAYANAN_META.map((meta) => {
      const apiRow = rawMap.get(meta.key);
      const jumlah = Number(apiRow?.jumlah) || 0;
      const persen = total > 0 ? Math.round((jumlah / total) * 1000) / 10 : 0;
      return {
        ...meta,
        label: apiRow?.label || meta.label,
        jumlah,
        persen,
      };
    });
  }, [monitoring]);

  const totalDistribusiTahap = useMemo(
    () => distribusiTahapLengkap.reduce((acc, item) => acc + item.jumlah, 0),
    [distribusiTahapLengkap],
  );

  // Siapkan data grafik tren permintaan (jumlah absolut, label aman lintas tahun)
  const trenMultiTahun = useMemo(() => {
    const years = new Set(trenPermintaan.map((item) => String(item.tanggal || '').slice(0, 4)).filter(Boolean));
    return years.size > 1;
  }, [trenPermintaan]);

  const trenChartData = useMemo(
    () => trenPermintaan.map((item) => ({
      label: formatTanggalPendek(item.tanggal, trenMultiTahun),
      value: Number(item.total_permintaan) || 0,
      tip: `${formatTanggalLengkap(item.tanggal)} · ${item.aktif ?? 0} aktif · ${item.selesai ?? 0} selesai · ${item.revisi ?? 0} revisi · ${item.dibatalkan ?? 0} dibatalkan`,
    })),
    [trenPermintaan, trenMultiTahun],
  );

  const trenRingkasanTotal = useMemo(() => trenPermintaan.reduce(
    (acc, item) => ({
      total: acc.total + (Number(item.total_permintaan) || 0),
      aktif: acc.aktif + (Number(item.aktif) || 0),
      selesai: acc.selesai + (Number(item.selesai) || 0),
      revisi: acc.revisi + (Number(item.revisi) || 0),
      dibatalkan: acc.dibatalkan + (Number(item.dibatalkan) || 0),
    }),
    { total: 0, aktif: 0, selesai: 0, revisi: 0, dibatalkan: 0 },
  ), [trenPermintaan]);

  const visibleServices = useMemo(
    () => (showAllServices ? distribusiLayanan : distribusiLayanan.slice(0, INITIAL_SERVICE_LIMIT)),
    [distribusiLayanan, showAllServices],
  );

  // Pastikan opsi jenis dokumen mencakup nilai yang sedang dipilih
  const daftarOpsiJenisDokumen = useMemo(() => {
    const set = new Set(opsiJenisDokumen);
    if (draftFilter.jenis_dokumen) set.add(draftFilter.jenis_dokumen);
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id-ID'));
  }, [opsiJenisDokumen, draftFilter.jenis_dokumen]);

  const [tableSearch, setTableSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const filteredPesananList = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    if (!q) return pesananList;
    return pesananList.filter((row) => [
      row.kode_pesanan,
      row.kode_tagihan,
      formatJenisDokumen(row.jenis_dokumen),
      row.pasangan_bahasa,
      (STATUS_PESANAN_MAP[row.status_pesanan] || { label: row.status_pesanan }).label,
      (STATUS_TAGIHAN_MAP[row.status_tagihan] || { label: row.status_tagihan }).label,
    ].some((v) => String(v || '').toLowerCase().includes(q)));
  }, [pesananList, tableSearch]);

  const totalPages = Math.max(1, Math.ceil(filteredPesananList.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedPesananList = useMemo(
    () => filteredPesananList.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredPesananList, safePage, pageSize],
  );

  const handleDownloadPdf = async () => {
    const today = new Date().toISOString().slice(0, 10);
    const periodeLabel = appliedFilter.tanggal_mulai || appliedFilter.tanggal_selesai
      ? `${appliedFilter.tanggal_mulai ? formatTanggalLengkap(appliedFilter.tanggal_mulai) : 'Awal'} s.d. ${appliedFilter.tanggal_selesai ? formatTanggalLengkap(appliedFilter.tanggal_selesai) : 'Sekarang'}`
      : 'Semua periode';

    await unduhPdf({
      filename: `laporan-monitoring-penerjemahan-${today}.pdf`,
      title: 'Laporan Monitoring Penerjemahan — UPT Bahasa UNIDHA',
      landscape: true,
      metaLeft: [
        ['Periode', periodeLabel],
        ['Total Permintaan', `${ringkasan.total_permintaan} permintaan (${ringkasan.permintaan_aktif} aktif · ${ringkasan.permintaan_selesai} selesai)`],
        ['Tingkat Penyelesaian', `${ringkasan.tingkat_penyelesaian ?? 0}%`],
      ],
      metaRight: [
        ['Revisi / Terlambat', `${ringkasan.permintaan_revisi} revisi aktif · ${ringkasan.job_terlambat_aktif} terlambat`],
        ['Dibatalkan', `${ringkasan.permintaan_dibatalkan} permintaan`],
        ['Diunduh', formatTanggalLengkap(today)],
      ],
      headers: ['No', 'Dokumen & Bahasa', 'Kode', 'Halaman', 'Status Pesanan', 'Status Tagihan', 'Status Job', 'Tgl Ajuan / Tenggat'],
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        3: { cellWidth: 16, halign: 'center' },
      },
      rows: filteredPesananList.map((row, idx) => [
        idx + 1,
        `${formatJenisDokumen(row.jenis_dokumen)}\n${row.pasangan_bahasa || '-'}`,
        `${row.kode_pesanan || '-'}\n${row.kode_tagihan || 'Belum terbit'}`,
        row.jumlah_halaman != null ? `${row.jumlah_halaman} hal.` : '—',
        (STATUS_PESANAN_MAP[row.status_pesanan] || { label: row.status_pesanan || '—' }).label,
        (STATUS_TAGIHAN_MAP[row.status_tagihan] || { label: row.status_tagihan || '—' }).label,
        (STATUS_JOB_MAP[row.kategori_job] || { label: row.kategori_job || '—' }).label,
        `Ajuan ${formatTanggalLengkap(row.tanggal_ajuan)}\nTenggat ${formatTanggalLengkap(row.tenggat)}`,
      ]),
    });
  };

  // Defense-in-depth authorization check
  if (!isSuperAdmin) {
    return (
      <EmptyState
        icon="shield"
        title="Akses terbatas"
        text="Halaman monitoring penerjemahan hanya dapat diakses oleh Kepala UPT Bahasa (Super Admin)."
      />
    );
  }

  return (
    <div style={{ paddingBottom: 72 }}>
      <PageHeader
        eyebrow="Dashboard / Kepala UPT Bahasa / Monitoring Penerjemahan"
        title="Monitoring Penerjemahan"
        subtitle="Pantau statistik permintaan, progres tahap layanan, keterlambatan tenggat, dan distribusi dokumen penerjemahan secara menyeluruh."
        action={(
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={handleDownloadPdf}
            disabled={loading || filteredPesananList.length === 0}
            title="Unduh laporan monitoring penerjemahan dalam format PDF"
          >
            <Icon name="download" size={15} /> Unduh PDF
          </button>
        )}
      />

      {/* Panel Filter Global */}
      <section className="panel monitoring-filter-panel" aria-label="Filter monitoring penerjemahan">
        <form onSubmit={handleApplyFilter} noValidate>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))',
              gap: 12,
              alignItems: 'end',
            }}
          >
            <div className="monitoring-filter-field">
              <label htmlFor="mon-trj-mulai" className="field-label">Tanggal mulai</label>
              <input
                id="mon-trj-mulai"
                type="date"
                className="input input-plain"
                value={draftFilter.tanggal_mulai}
                onChange={handleFieldChange('tanggal_mulai')}
                aria-invalid={Boolean(draftDateError)}
              />
            </div>

            <div className="monitoring-filter-field">
              <label htmlFor="mon-trj-selesai" className="field-label">Tanggal selesai</label>
              <input
                id="mon-trj-selesai"
                type="date"
                className="input input-plain"
                value={draftFilter.tanggal_selesai}
                onChange={handleFieldChange('tanggal_selesai')}
                aria-invalid={Boolean(draftDateError)}
              />
            </div>

            <div className="monitoring-filter-field">
              <label htmlFor="mon-trj-status" className="field-label">Status pesanan</label>
              <select
                id="mon-trj-status"
                className="input input-plain select"
                value={draftFilter.status}
                onChange={handleFieldChange('status')}
              >
                <option value="">Semua status pesanan</option>
                {STATUS_PESANAN_OPTIONS.map((item) => (
                  <option key={item.key} value={item.key}>{item.label}</option>
                ))}
              </select>
            </div>

            <div className="monitoring-filter-field">
              <label htmlFor="mon-trj-tagihan" className="field-label">Status tagihan</label>
              <select
                id="mon-trj-tagihan"
                className="input input-plain select"
                value={draftFilter.status_tagihan}
                onChange={handleFieldChange('status_tagihan')}
              >
                <option value="">Semua status tagihan</option>
                {STATUS_TAGIHAN_OPTIONS.map((item) => (
                  <option key={item.key} value={item.key}>{item.label}</option>
                ))}
              </select>
            </div>

            <div className="monitoring-filter-field">
              <label htmlFor="mon-trj-job" className="field-label">Status job order</label>
              <select
                id="mon-trj-job"
                className="input input-plain select"
                value={draftFilter.status_job}
                onChange={handleFieldChange('status_job')}
              >
                <option value="">Semua status job order</option>
                {STATUS_JOB_OPTIONS.map((item) => (
                  <option key={item.key} value={item.key}>{item.label}</option>
                ))}
              </select>
            </div>

            <div className="monitoring-filter-field">
              <label htmlFor="mon-trj-jenis" className="field-label">Jenis dokumen</label>
              <select
                id="mon-trj-jenis"
                className="input input-plain select"
                value={draftFilter.jenis_dokumen}
                onChange={handleFieldChange('jenis_dokumen')}
              >
                <option value="">Semua jenis dokumen</option>
                {daftarOpsiJenisDokumen.map((jenis) => (
                  <option key={jenis} value={jenis}>{formatJenisDokumen(jenis)}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="monitoring-trj-filter-foot">
            <div className="monitoring-trj-filter-status">
              {draftDateError ? (
                <p className="field-error" role="alert">{draftDateError}</p>
              ) : hasPendingChanges ? (
                <p className="cell-sub">Klik <strong>Terapkan filter</strong> untuk memperbarui data.</p>
              ) : hasAppliedFilter ? (
                <p className="cell-sub">Menampilkan data sesuai filter aktif.</p>
              ) : (
                <p className="cell-sub">Filter tanggal mengacu pada tanggal pengajuan pesanan (WIB).</p>
              )}
            </div>

            <div className="monitoring-trj-filter-actions">
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={handleResetFilter}
                disabled={loading || (!hasDraftFilter && !hasAppliedFilter)}
              >
                <Icon name="x" size={15} />
                Reset filter
              </button>
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={loading || Boolean(draftDateError)}
              >
                <Icon name="filter" size={15} />
                Terapkan filter
              </button>
            </div>
          </div>
        </form>
      </section>

      {/* State: Loading / Error / Konten */}
      {loading ? (
        <section className="panel" aria-busy="true" aria-live="polite">
          <div className="table-message">
            <p>Memuat data monitoring penerjemahan...</p>
          </div>
        </section>
      ) : errorMessage ? (
        <section className="panel">
          <div className="table-message" role="alert">
            <p>{errorMessage}</p>
            <button type="button" className="btn btn-soft btn-sm" onClick={handleReload}>
              <Icon name="refresh" size={15} />
              Coba lagi
            </button>
          </div>
        </section>
      ) : (
        <>
          {/* Indikator / Warning Terpisah: Job Order Aktif Terlambat & Selesai Lewat Tenggat */}
          {(ringkasan.job_terlambat_aktif > 0 || ringkasan.selesai_melewati_tenggat > 0) && (
            <div className="monitoring-trj-alerts">
              {ringkasan.job_terlambat_aktif > 0 && (
                <div className="notice notice-warning" role="status">
                  <Icon name="alert" size={18} />
                  <p>
                    <strong>{ringkasan.job_terlambat_aktif} job order aktif telah melewati tenggat pengerjaan.</strong>{' '}
                    Periksa kolom Status Tenggat pada daftar pesanan untuk melihat rincian keterlambatan yang masih berjalan.
                  </p>
                </div>
              )}
              {ringkasan.selesai_melewati_tenggat > 0 && (
                <div className="notice" role="status">
                  <Icon name="clock" size={18} />
                  <p>
                    <strong>{ringkasan.selesai_melewati_tenggat} permintaan selesai melewati tenggat.</strong>{' '}
                    Catatan: tanggal penyelesaian mengacu pada unggahan hasil terakhir (termasuk hasil revisi bila ada).
                  </p>
                </div>
              )}
            </div>
          )}

          {/* 4 KPI Utama */}
          <StatGrid
            items={[
              {
                label: 'Total Permintaan',
                value: ringkasan.total_permintaan,
                icon: 'languages',
                hint: `${ringkasan.permintaan_aktif} aktif · ${ringkasan.permintaan_dibatalkan} dibatalkan`,
              },
              {
                label: 'Menunggu Proses Admin',
                value: ringkasan.menunggu_proses_admin,
                icon: 'wallet',
                hint: `${ringkasan.menunggu_pengecekan} cek · ${ringkasan.menunggu_pembayaran + ringkasan.menunggu_verifikasi} bayar/verif · ${ringkasan.siap_dialokasikan} siap alokasi`,
              },
              {
                label: 'Dalam Proses Penerjemahan',
                value: ringkasan.dalam_proses_penerjemahan,
                icon: 'clock',
                hint: `${ringkasan.job_dialokasikan} dialokasikan · ${ringkasan.job_dikerjakan} dikerjakan · ${ringkasan.permintaan_revisi} revisi`,
              },
              {
                label: 'Penyelesaian',
                value: `${ringkasan.permintaan_selesai} (${formatPersen(ringkasan.tingkat_penyelesaian)})`,
                icon: 'checkCircle',
                hint: `Dari ${totalNonBatal} permintaan non-batal · ${ringkasan.total_pernah_revisi} pernah revisi`,
              },
            ]}
          />

          {/* Baris Visualisasi 1: Tren Permintaan & Distribusi Tahap Layanan */}
          <div className="dash-grid cols-2-1" style={{ alignItems: 'stretch' }}>
            <ChartCard
              title="Tren Permintaan Penerjemahan"
              subtitle="Jumlah permintaan berdasarkan tanggal pengajuan (WIB) · arahkan kursor untuk rincian"
              icon="chart"
              table={{
                columns: ['Tanggal', 'Total', 'Aktif', 'Selesai', 'Revisi', 'Dibatalkan'],
                rows: trenPermintaan.length > 0
                  ? trenPermintaan.map((item) => [
                    formatTanggalLengkap(item.tanggal),
                    item.total_permintaan,
                    item.aktif,
                    item.selesai,
                    item.revisi,
                    item.dibatalkan,
                  ])
                  : [['Belum ada data', 0, 0, 0, 0, 0]],
              }}
            >
              {trenChartData.length > 0 ? (
                <>
                  <ColumnChart
                    data={trenChartData}
                    format={(v) => `${v}`}
                    height={210}
                    label="Grafik tren permintaan penerjemahan per tanggal"
                  />
                  <div className="monitoring-chart-summary">
                    <span>Total: <strong>{trenRingkasanTotal.total}</strong></span>
                    <span>Aktif: <strong>{trenRingkasanTotal.aktif}</strong></span>
                    <span>Selesai: <strong>{trenRingkasanTotal.selesai}</strong></span>
                    <span>Revisi: <strong>{trenRingkasanTotal.revisi}</strong></span>
                    <span>Dibatalkan: <strong>{trenRingkasanTotal.dibatalkan}</strong></span>
                  </div>
                </>
              ) : (
                <EmptyState
                  icon="chart"
                  title="Belum ada tren permintaan"
                  text={
                    hasAppliedFilter
                      ? 'Tidak ada permintaan penerjemahan yang sesuai dengan filter saat ini.'
                      : 'Grafik tren akan tampil setelah terdapat data permintaan penerjemahan.'
                  }
                />
              )}
            </ChartCard>

            <ChartCard
              title="Distribusi Tahap Layanan"
              subtitle="Komposisi 6 tahap alur penerjemahan"
              icon="filter"
              table={{
                columns: ['Tahap Layanan', 'Jumlah', 'Persentase'],
                rows: distribusiTahapLengkap.map((item) => [
                  item.label,
                  item.jumlah,
                  formatPersen(item.persen),
                ]),
              }}
            >
              {totalDistribusiTahap > 0 ? (
                <SegmentedBar
                  label="Distribusi tahap layanan penerjemahan"
                  format={(v) => `${v} permintaan`}
                  parts={distribusiTahapLengkap.map((item) => ({
                    key: item.key,
                    label: item.label,
                    value: item.jumlah,
                    color: item.color,
                    ink: item.ink,
                    detail: formatPersen(item.persen),
                  }))}
                />
              ) : (
                <div>
                  <p className="panel-note">Belum ada permintaan pada filter saat ini.</p>
                  <ul className="segbar-legend">
                    {distribusiTahapLengkap.map((item) => (
                      <li key={item.key}>
                        <span className="swatch" style={{ background: item.color }} />
                        <span className="segbar-legend-label">{item.label}</span>
                        <strong>0 permintaan</strong>
                        <small>0%</small>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </ChartCard>
          </div>

          {/* Baris Visualisasi 2: Distribusi Layanan (Jenis Dokumen & Pasangan Bahasa) */}
          <div className="dash-grid">
            <ChartCard
              title="Distribusi Layanan Penerjemahan"
              subtitle="Volume permintaan dan tingkat penyelesaian berdasarkan jenis dokumen dan pasangan bahasa"
              icon="file"
              action={
                distribusiLayanan.length > INITIAL_SERVICE_LIMIT ? (
                  <button
                    type="button"
                    className="chip-btn"
                    onClick={() => setShowAllServices((prev) => !prev)}
                  >
                    {showAllServices
                      ? `Ringkas (${INITIAL_SERVICE_LIMIT} kategori)`
                      : `Lihat semua (${distribusiLayanan.length} kategori)`}
                  </button>
                ) : null
              }
              table={{
                columns: [
                  'Jenis Dokumen',
                  'Pasangan Bahasa',
                  'Total',
                  'Aktif',
                  'Selesai',
                  'Revisi',
                  'Dibatalkan',
                  'Penyelesaian',
                ],
                rows: distribusiLayanan.length > 0
                  ? distribusiLayanan.map((item) => [
                    formatJenisDokumen(item.jenis_dokumen),
                    item.pasangan_bahasa,
                    item.total_permintaan,
                    item.aktif,
                    item.selesai,
                    item.revisi,
                    item.dibatalkan,
                    formatPersen(item.tingkat_penyelesaian),
                  ])
                  : [['Belum ada data', '—', 0, 0, 0, 0, 0, '0%']],
              }}
            >
              {distribusiLayanan.length === 0 ? (
                <EmptyState
                  icon="file"
                  title={hasAppliedFilter ? 'Tidak ada kategori yang cocok' : 'Belum ada distribusi layanan'}
                  text={
                    hasAppliedFilter
                      ? 'Ubah atau reset filter untuk melihat distribusi jenis dokumen dan pasangan bahasa.'
                      : 'Distribusi jenis dokumen dan pasangan bahasa akan muncul setelah pesanan tercatat.'
                  }
                />
              ) : (
                <>
                  <ul className="meter-list monitoring-occupancy-list">
                    {visibleServices.map((item) => {
                      const pctSelesai = Math.min(100, Math.max(0, Number(item.tingkat_penyelesaian) || 0));
                      return (
                        <li key={`${item.jenis_dokumen}-${item.pasangan_bahasa}`} className="monitoring-occupancy-item">
                          <div className="meter-list-head monitoring-occupancy-head">
                            <div className="monitoring-occupancy-title">
                              <span className="meter-list-name">
                                {formatJenisDokumen(item.jenis_dokumen)}
                              </span>
                              <span className="badge badge-muted">{item.pasangan_bahasa}</span>
                              {item.revisi > 0 && (
                                <span className="badge badge-warning">{item.revisi} revisi</span>
                              )}
                            </div>
                            <strong>
                              {item.total_permintaan} permintaan · {formatPersen(pctSelesai)} selesai
                            </strong>
                          </div>

                          <div
                            className="viz-meter viz-meter-series"
                            role="meter"
                            aria-valuenow={Math.round(pctSelesai)}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-label={`${formatJenisDokumen(item.jenis_dokumen)} (${item.pasangan_bahasa}): ${item.selesai} selesai (${formatPersen(pctSelesai)}) dari ${item.total_permintaan} permintaan`}
                          >
                            <span style={{ width: `${pctSelesai}%` }} />
                          </div>

                          <div className="meter-list-sub monitoring-occupancy-sub">
                            <span>Selesai: <strong>{item.selesai}</strong></span>
                            <span>Aktif: <strong>{item.aktif}</strong></span>
                            <span>Revisi: <strong>{item.revisi}</strong></span>
                            <span>Dibatalkan: <strong>{item.dibatalkan}</strong></span>
                          </div>
                        </li>
                      );
                    })}
                  </ul>

                  {distribusiLayanan.length > INITIAL_SERVICE_LIMIT && (
                    <div className="monitoring-occupancy-foot">
                      <span className="cell-sub">
                        Menampilkan {visibleServices.length} dari {distribusiLayanan.length} kategori layanan.
                      </span>
                      <button
                        type="button"
                        className="btn btn-soft btn-sm"
                        onClick={() => setShowAllServices((prev) => !prev)}
                      >
                        {showAllServices
                          ? 'Tampilkan lebih ringkas'
                          : `Tampilkan semua ${distribusiLayanan.length} kategori`}
                      </button>
                    </div>
                  )}
                </>
              )}
            </ChartCard>
          </div>

          {/* Tabel Monitoring Detail (Read-Only, Tanpa PII & Tanpa Path/Isi Dokumen) */}
          <section className="panel">
            <header className="panel-head">
              <div className="panel-title-wrap">
                <span className="icon-tile"><Icon name="languages" /></span>
                <div>
                  <h2 className="panel-title">Daftar Permintaan Penerjemahan</h2>
                  <p className="panel-sub">
                    Ringkasan status layanan, tagihan, job order, dan ketepatan tenggat per pesanan.
                  </p>
                </div>
              </div>
              <span className="badge badge-muted">{filteredPesananList.length} pesanan</span>
            </header>

            {pesananList.length > 0 && (
              <div className="presensi-filter-bar" style={{ marginBottom: 16 }}>
                <div className="input-wrap" style={{ flex: '1 1 260px', maxWidth: 420 }}>
                  <Icon name="search" size={16} className="input-icon" />
                  <input
                    type="search"
                    className="input"
                    placeholder="Cari jenis dokumen, bahasa, kode pesanan, atau tagihan..."
                    value={tableSearch}
                    onChange={(e) => { setTableSearch(e.target.value); setPage(1); }}
                    aria-label="Cari pesanan di tabel monitoring penerjemahan"
                  />
                </div>
                {tableSearch.trim() && (
                  <button type="button" className="btn btn-soft btn-sm" onClick={() => { setTableSearch(''); setPage(1); }}>
                    Reset pencarian
                  </button>
                )}
              </div>
            )}

            {filteredPesananList.length === 0 ? (
              <div className="monitoring-empty-wrap">
                <EmptyState
                  icon={tableSearch.trim() || hasAppliedFilter ? 'search' : 'languages'}
                  title={tableSearch.trim()
                    ? 'Permintaan tidak ditemukan'
                    : hasAppliedFilter
                      ? 'Tidak ada permintaan yang cocok dengan filter'
                      : 'Belum ada permintaan penerjemahan'}
                  text={tableSearch.trim()
                    ? 'Coba ubah kata kunci pencarian di tabel.'
                    : hasAppliedFilter
                      ? 'Coba ubah rentang tanggal, jenis dokumen, atau filter status.'
                      : 'Data permintaan penerjemahan yang masuk ke sistem akan ditampilkan di sini.'}
                />
                {(tableSearch.trim() || hasAppliedFilter) && (
                  <button
                    type="button"
                    className="btn btn-soft btn-sm"
                    onClick={() => {
                      setTableSearch('');
                      if (hasAppliedFilter) handleResetFilter();
                    }}
                  >
                    <Icon name="x" size={15} />
                    Reset filter
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="table-wrap table-wrap-flush-x">
                  <table className="table">
                    <thead>
                      <tr>
                        <th style={{ width: '26%' }}>Dokumen &amp; Bahasa</th>
                        <th style={{ width: '22%' }}>Pengajuan &amp; Tenggat</th>
                        <th style={{ width: '17%' }}>Status Pesanan</th>
                        <th style={{ width: '17%' }}>Status Tagihan</th>
                        <th style={{ width: '18%' }}>Job Order</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pagedPesananList.map((row) => {
                        const statusPesananMeta = STATUS_PESANAN_MAP[row.status_pesanan]
                          || { label: row.status_pesanan, badge: 'badge-muted' };
                        const statusTagihanMeta = STATUS_TAGIHAN_MAP[row.status_tagihan]
                          || { label: row.status_tagihan, badge: 'badge-muted' };
                        const statusJobMeta = STATUS_JOB_MAP[row.kategori_job]
                          || { label: row.kategori_job, badge: 'badge-muted' };
                        const statusTenggatMeta = badgeStatusTenggat(row.status_tenggat, row.hari_terlambat);

                        return (
                          <tr key={row.id_pesanan}>
                            <td style={{ verticalAlign: 'middle' }}>
                              <p className="cell-title">{formatJenisDokumen(row.jenis_dokumen)}</p>
                              <p className="cell-sub">
                                {row.pasangan_bahasa}
                                {row.jumlah_halaman != null ? ` · ${row.jumlah_halaman} hal.` : ''}
                              </p>
                              <p className="cell-sub">
                                {row.kode_pesanan}{row.kode_tagihan ? ` · ${row.kode_tagihan}` : ''}
                              </p>
                            </td>
                            <td style={{ verticalAlign: 'middle' }}>
                              <p>Ajuan {formatTanggalLengkap(row.tanggal_ajuan)}</p>
                              <p className="cell-sub">
                                Tenggat {formatTanggalLengkap(row.tenggat)}
                                {row.estimasi_hari != null ? ` (${row.estimasi_hari} hr)` : ''}
                              </p>
                              <div style={{ marginTop: 4 }}>
                                <span className={`badge ${statusTenggatMeta.badge}`} style={{ fontSize: '0.7rem' }}>
                                  {statusTenggatMeta.label}
                                </span>
                              </div>
                            </td>
                            <td className="nowrap" style={{ verticalAlign: 'middle' }}>
                              <span className={`badge ${statusPesananMeta.badge}`}>
                                {statusPesananMeta.label}
                              </span>
                            </td>
                            <td className="nowrap" style={{ verticalAlign: 'middle' }}>
                              <span className={`badge ${statusTagihanMeta.badge}`}>
                                {statusTagihanMeta.label}
                              </span>
                            </td>
                            <td style={{ verticalAlign: 'middle' }}>
                              <span className={`badge ${statusJobMeta.badge}`}>
                                {statusJobMeta.label}
                              </span>
                              {row.versi_hasil > 0 && (
                                <p className="cell-sub" style={{ marginTop: 4 }}>
                                  Hasil v{row.versi_hasil}{row.pernah_revisi ? ' · revisi' : ''}
                                </p>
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
                    total={filteredPesananList.length}
                    page={safePage}
                    pageSize={pageSize}
                    onPageChange={setPage}
                    onPageSizeChange={(n) => { setPageSize(n); setPage(1); }}
                  />
                </div>
              </>
            )}
          </section>
        </>
      )}
    </div>
  );
}

export default SuperAdminMonitoringTerjemahanPage;
