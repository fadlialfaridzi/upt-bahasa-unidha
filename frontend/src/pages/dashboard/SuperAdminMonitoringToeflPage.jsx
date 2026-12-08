import { useEffect, useMemo, useState } from 'react';
import api from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { EmptyState, PageHeader, StatGrid } from '../../components/dashboard/Widgets.jsx';
import { ChartCard, ColumnChart, MeterBar, SegmentedBar } from '../../components/dashboard/Charts.jsx';
import Icon from '../../components/ui/Icon.jsx';
import Pagination from '../../components/ui/Pagination.jsx';
import { unduhPdf } from '../../utils/exportLaporan.js';

const STATUS_SESI_LIST = [
  { key: 'terbuka', label: 'Pendaftaran dibuka', badge: 'badge-success', color: '#008570', ink: '#ffffff' },
  { key: 'menunggu_override', label: 'Menunggu persetujuan', badge: 'badge-warning', color: '#d9b400', ink: '#1a2b28' },
  { key: 'dijadwalkan', label: 'Terjadwal', badge: 'badge-muted', color: '#2b524b', ink: '#ffffff' },
  { key: 'selesai', label: 'Selesai', badge: 'badge-muted', color: '#687975', ink: '#ffffff' },
  { key: 'dibatalkan', label: 'Dibatalkan', badge: 'badge-danger', color: '#c94040', ink: '#ffffff' },
];

const STATUS_SESI_MAP = Object.fromEntries(STATUS_SESI_LIST.map((item) => [item.key, item]));

const INITIAL_OCCUPANCY_LIMIT = 8;

const EMPTY_RINGKASAN = {
  total_sesi: 0,
  total_pendaftar: 0,
  total_terverifikasi: 0,
  total_menunggu_pembayaran: 0,
  total_kapasitas: 0,
  sesi_aktif: 0,
  sesi_penuh: 0,
  sesi_belum_memenuhi_minimum: 0,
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
  if (!date) return 'Belum ditentukan';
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

const formatJadwalJam = (mulai, selesai) => {
  if (mulai && selesai) return `${mulai} – ${selesai} WIB`;
  if (mulai) return `${mulai} WIB`;
  return 'Waktu belum ditentukan';
};

function SuperAdminMonitoringToeflPage() {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === 'super_admin';

  // Filter states
  const [tableSearch, setTableSearch] = useState('');
  const [tanggalMulai, setTanggalMulai] = useState('');
  const [tanggalSelesai, setTanggalSelesai] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Data & UI states
  const [monitoring, setMonitoring] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [showAllOccupancy, setShowAllOccupancy] = useState(false);

  // Validasi rentang tanggal di frontend
  const dateRangeError = useMemo(() => {
    if (tanggalMulai && tanggalSelesai && tanggalMulai > tanggalSelesai) {
      return 'Tanggal pelaksanaan mulai tidak boleh lebih besar dari tanggal selesai.';
    }
    return '';
  }, [tanggalMulai, tanggalSelesai]);

  const hasActiveFilter = Boolean(tanggalMulai || tanggalSelesai || statusFilter);

  // Fetch monitoring data dari backend dengan AbortController
  useEffect(() => {
    if (!isSuperAdmin) return undefined;
    if (dateRangeError) {
      setLoading(false);
      return undefined;
    }

    const controller = new AbortController();
    let active = true;

    const loadMonitoring = async () => {
      setLoading(true);
      setErrorMessage('');
      setMonitoring(null);
      try {
        const res = await api.get('/toefl/monitoring', {
          params: {
            tanggal_mulai: tanggalMulai || undefined,
            tanggal_selesai: tanggalSelesai || undefined,
            status: statusFilter || undefined,
          },
          signal: controller.signal,
        });
        if (!active) return;
        setMonitoring({
          ringkasan: res.data?.ringkasan || EMPTY_RINGKASAN,
          distribusi_status: Array.isArray(res.data?.distribusi_status) ? res.data.distribusi_status : [],
          tren_pendaftaran: Array.isArray(res.data?.tren_pendaftaran) ? res.data.tren_pendaftaran : [],
          data: Array.isArray(res.data?.data) ? res.data.data : [],
        });
        setShowAllOccupancy(false);
        setPage(1);
      } catch (err) {
        if (!active) return;
        if (err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError') return;
        const msg = err?.response?.data?.message || 'Gagal memuat data monitoring TOEFL. Pastikan layanan backend berjalan.';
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
  }, [isSuperAdmin, dateRangeError, tanggalMulai, tanggalSelesai, statusFilter, reloadKey]);

  const handleResetFilter = () => {
    setTanggalMulai('');
    setTanggalSelesai('');
    setStatusFilter('');
  };

  const handleReload = () => {
    if (dateRangeError) return;
    setReloadKey((prev) => prev + 1);
  };

  const ringkasan = monitoring?.ringkasan || EMPTY_RINGKASAN;
  const sesiList = useMemo(() => monitoring?.data || [], [monitoring]);
  const trenPendaftaran = useMemo(() => monitoring?.tren_pendaftaran || [], [monitoring]);

  // Normalisasi distribusi 6 status agar status bernilai 0 tetap tampil lengkap
  const distribusiLengkap = useMemo(() => {
    const rawMap = new Map(
      (monitoring?.distribusi_status || []).map((item) => [item.status, Number(item.jumlah) || 0]),
    );
    const total = STATUS_SESI_LIST.reduce((acc, st) => acc + (rawMap.get(st.key) ?? 0), 0);
    return STATUS_SESI_LIST.map((st) => {
      const jumlah = rawMap.get(st.key) ?? 0;
      const persen = total > 0 ? Math.round((jumlah / total) * 1000) / 10 : 0;
      return {
        ...st,
        jumlah,
        persen,
      };
    });
  }, [monitoring]);

  const totalDistribusi = useMemo(
    () => distribusiLengkap.reduce((acc, item) => acc + item.jumlah, 0),
    [distribusiLengkap],
  );

  // Siapkan data grafik tren pendaftaran (jumlah absolut, label aman lintas tahun)
  const trenMultiTahun = useMemo(() => {
    const years = new Set(trenPendaftaran.map((item) => String(item.tanggal || '').slice(0, 4)).filter(Boolean));
    return years.size > 1;
  }, [trenPendaftaran]);

  const trenChartData = useMemo(
    () => trenPendaftaran.map((item) => ({
      label: formatTanggalPendek(item.tanggal, trenMultiTahun),
      value: Number(item.total_pendaftar) || 0,
      tip: `${formatTanggalLengkap(item.tanggal)} · ${item.terverifikasi ?? 0} terverifikasi · ${item.menunggu_pembayaran ?? 0} menunggu bayar`,
    })),
    [trenPendaftaran, trenMultiTahun],
  );

  const trenRingkasanTotal = useMemo(() => trenPendaftaran.reduce(
    (acc, item) => ({
      total: acc.total + (Number(item.total_pendaftar) || 0),
      terverifikasi: acc.terverifikasi + (Number(item.terverifikasi) || 0),
      menunggu: acc.menunggu + (Number(item.menunggu_pembayaran) || 0),
    }),
    { total: 0, terverifikasi: 0, menunggu: 0 },
  ), [trenPendaftaran]);

  const visibleOccupancyList = useMemo(
    () => (showAllOccupancy ? sesiList : sesiList.slice(0, INITIAL_OCCUPANCY_LIMIT)),
    [sesiList, showAllOccupancy],
  );

  const okupansiPersenGlobal = ringkasan.total_kapasitas > 0
    ? Math.min(100, Math.round((ringkasan.total_terverifikasi / ringkasan.total_kapasitas) * 1000) / 10)
    : null;

  const filteredSesiList = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    if (!q) return sesiList;
    return sesiList.filter((s) => [
      s.nama_sesi,
      s.ruang,
      (STATUS_SESI_MAP[s.status] || { label: s.status }).label,
    ].some((v) => String(v || '').toLowerCase().includes(q)));
  }, [sesiList, tableSearch]);

  const totalPages = Math.max(1, Math.ceil(filteredSesiList.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedSesiList = useMemo(
    () => filteredSesiList.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredSesiList, safePage, pageSize],
  );

  const handleDownloadPdf = async () => {
    const today = new Date().toISOString().slice(0, 10);
    const periodeLabel = tanggalMulai || tanggalSelesai
      ? `${tanggalMulai ? formatTanggalLengkap(tanggalMulai) : 'Awal'} s.d. ${tanggalSelesai ? formatTanggalLengkap(tanggalSelesai) : 'Sekarang'}`
      : 'Semua periode';

    await unduhPdf({
      filename: `laporan-monitoring-toefl-${today}.pdf`,
      title: 'Laporan Monitoring TOEFL — UPT Bahasa UNIDHA',
      landscape: true,
      metaLeft: [
        ['Periode', periodeLabel],
        ['Total Sesi', `${ringkasan.total_sesi} sesi (${ringkasan.sesi_aktif} aktif · ${ringkasan.sesi_penuh} penuh)`],
        ['Okupansi Global', okupansiPersenGlobal !== null ? formatPersen(okupansiPersenGlobal) : '—'],
      ],
      metaRight: [
        ['Total Pendaftar', `${ringkasan.total_pendaftar} pendaftar (${ringkasan.total_terverifikasi} terverifikasi)`],
        ['Menunggu Bayar', `${ringkasan.total_menunggu_pembayaran} pendaftar`],
        ['Diunduh', formatTanggalLengkap(today)],
      ],
      headers: ['No', 'Nama Sesi', 'Jadwal & Ruang', 'Status', 'Pendaftar', 'Terverifikasi', 'Kuota', 'Okupansi'],
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        4: { cellWidth: 20, halign: 'center' },
        5: { cellWidth: 24, halign: 'center' },
        6: { cellWidth: 22, halign: 'center' },
        7: { cellWidth: 22, halign: 'center' },
      },
      rows: filteredSesiList.map((s, idx) => [
        idx + 1,
        s.nama_sesi || '-',
        `${formatTanggalLengkap(s.tanggal)}\n${formatJadwalJam(s.jam_mulai, s.jam_selesai)} · ${s.ruang || 'Belum ditentukan'}`,
        (STATUS_SESI_MAP[s.status] || { label: s.status }).label,
        s.jumlah_pendaftar ?? 0,
        s.jumlah_terverifikasi ?? 0,
        `${s.kuota_min ?? 0}–${s.kuota_maks ?? 0}`,
        formatPersen(s.progress_kuota ?? 0),
      ]),
    });
  };

  // Defense-in-depth authorization check
  if (!isSuperAdmin) {
    return (
      <EmptyState
        icon="shield"
        title="Akses terbatas"
        text="Halaman monitoring TOEFL hanya dapat diakses oleh Kepala UPT Bahasa (Super Admin)."
      />
    );
  }

  return (
    <div style={{ paddingBottom: 72 }}>
      <PageHeader
        eyebrow="Dashboard / Kepala UPT Bahasa / Monitoring TOEFL"
        title="Monitoring TOEFL"
        subtitle="Pantau statistik pendaftaran, okupansi kuota, status sesi, dan tren pendaftaran TOEFL secara menyeluruh."
        action={(
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={handleDownloadPdf}
            disabled={loading || Boolean(dateRangeError) || filteredSesiList.length === 0}
            title="Unduh laporan monitoring TOEFL dalam format PDF"
          >
            <Icon name="download" size={15} /> Unduh PDF
          </button>
        )}
      />

      {/* Filter Global — memengaruhi KPI, seluruh grafik, dan tabel monitoring */}
      <section className="panel monitoring-filter-panel" aria-label="Filter monitoring TOEFL">
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))',
            gap: 12,
            alignItems: 'end',
          }}
        >
          <div className="monitoring-filter-field">
            <label htmlFor="monitoring-tanggal-mulai" className="field-label">Tanggal mulai</label>
            <input
              id="monitoring-tanggal-mulai"
              type="date"
              className="input input-plain"
              value={tanggalMulai}
              onChange={(e) => setTanggalMulai(e.target.value)}
              aria-invalid={Boolean(dateRangeError)}
            />
          </div>

          <div className="monitoring-filter-field">
            <label htmlFor="monitoring-tanggal-selesai" className="field-label">Tanggal selesai</label>
            <input
              id="monitoring-tanggal-selesai"
              type="date"
              className="input input-plain"
              value={tanggalSelesai}
              onChange={(e) => setTanggalSelesai(e.target.value)}
              aria-invalid={Boolean(dateRangeError)}
            />
          </div>

          <div className="monitoring-filter-field">
            <label htmlFor="monitoring-status" className="field-label">Status sesi</label>
            <select
              id="monitoring-status"
              className="input input-plain select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">Semua status</option>
              {STATUS_SESI_LIST.map((st) => (
                <option key={st.key} value={st.key}>{st.label}</option>
              ))}
            </select>
          </div>

          <div className="monitoring-filter-reset">
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={handleResetFilter}
              disabled={!hasActiveFilter}
            >
              <Icon name="x" size={15} />
              Reset filter
            </button>
          </div>
        </div>

        {dateRangeError && (
          <p className="field-error monitoring-filter-error" role="alert">
            {dateRangeError}
          </p>
        )}
      </section>

      {/* State: Validasi rentang tanggal */}
      {dateRangeError ? (
        <section className="panel">
          <div className="table-message" role="alert">
            <p>{dateRangeError}</p>
            <button type="button" className="btn btn-soft btn-sm" onClick={handleResetFilter}>
              <Icon name="x" size={15} />
              Reset filter
            </button>
          </div>
        </section>
      ) : loading ? (
        /* State: Loading (tidak menampilkan data lama seolah sesuai filter baru) */
        <section className="panel" aria-busy="true" aria-live="polite">
          <div className="table-message">
            <p>Memuat data monitoring TOEFL...</p>
          </div>
        </section>
      ) : errorMessage ? (
        /* State: Error API */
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
          {/* Banner Peringatan Kuota Minimum (khusus sesi non-batal) */}
          {ringkasan.sesi_belum_memenuhi_minimum > 0 && (
            <div className="notice notice-warning" role="status">
              <Icon name="alert" size={18} />
              <p>
                <strong>{ringkasan.sesi_belum_memenuhi_minimum} sesi TOEFL belum memenuhi kuota minimum.</strong>{' '}
                Sesi berstatus dibatalkan tidak termasuk dalam peringatan ini. Pantau progres pendaftar terverifikasi pada grafik okupansi dan daftar sesi di bawah.
              </p>
            </div>
          )}

          {/* Ringkasan 4 KPI Utama */}
          <StatGrid
            items={[
              {
                label: 'Total Sesi',
                value: ringkasan.total_sesi,
                icon: 'graduation',
                hint: `${ringkasan.sesi_aktif} sesi aktif · ${ringkasan.sesi_penuh} sesi penuh`,
              },
              {
                label: 'Total Pendaftar Aktif',
                value: ringkasan.total_pendaftar,
                icon: 'users',
                hint: `${ringkasan.total_terverifikasi} terverifikasi · ${ringkasan.total_menunggu_pembayaran} menunggu pembayaran`,
              },
              {
                label: 'Okupansi Kapasitas',
                value: `${ringkasan.total_terverifikasi} / ${ringkasan.total_kapasitas}`,
                icon: 'checkCircle',
                hint: `Total kapasitas ${ringkasan.total_kapasitas} kursi${okupansiPersenGlobal !== null ? ` (${formatPersen(okupansiPersenGlobal)})` : ''}`,
              },
              {
                label: 'Sesi Belum Memenuhi Minimum',
                value: ringkasan.sesi_belum_memenuhi_minimum,
                icon: 'alert',
                hint: 'Sesi non-batal di bawah kuota minimum',
              },
            ]}
          />

          {/* Baris Visualisasi 1: Tren Pendaftaran & Distribusi Status Sesi */}
          <div className="dash-grid cols-2-1" style={{ alignItems: 'stretch' }}>
            <ChartCard
              title="Tren Pendaftaran TOEFL"
              subtitle="Jumlah pendaftar aktif per tanggal pendaftaran (WIB) · arahkan kursor untuk rincian"
              icon="chart"
              table={{
                columns: ['Tanggal', 'Total Pendaftar', 'Terverifikasi', 'Menunggu Pembayaran'],
                rows: trenPendaftaran.length > 0
                  ? trenPendaftaran.map((item) => [
                    formatTanggalLengkap(item.tanggal),
                    item.total_pendaftar,
                    item.terverifikasi,
                    item.menunggu_pembayaran,
                  ])
                  : [['Belum ada data', 0, 0, 0]],
              }}
            >
              {trenChartData.length > 0 ? (
                <>
                  <ColumnChart
                    data={trenChartData}
                    format={(v) => `${v}`}
                    height={210}
                    label="Grafik tren pendaftaran TOEFL per tanggal"
                  />
                  <div className="monitoring-chart-summary">
                    <span>Total periode tampil: <strong>{trenRingkasanTotal.total}</strong> pendaftar</span>
                    <span>Terverifikasi: <strong>{trenRingkasanTotal.terverifikasi}</strong></span>
                    <span>Menunggu pembayaran: <strong>{trenRingkasanTotal.menunggu}</strong></span>
                  </div>
                </>
              ) : (
                <EmptyState
                  icon="chart"
                  title="Belum ada tren pendaftaran"
                  text={
                    hasActiveFilter
                      ? 'Tidak ada pendaftaran aktif pada sesi yang sesuai filter saat ini.'
                      : 'Data tren pendaftaran akan tampil setelah terdapat pendaftaran aktif TOEFL.'
                  }
                />
              )}
            </ChartCard>

            <ChartCard
              title="Distribusi Status Sesi"
              subtitle="Komposisi seluruh 6 status sesi TOEFL"
              icon="filter"
              table={{
                columns: ['Status', 'Jumlah Sesi', 'Persentase'],
                rows: distribusiLengkap.map((item) => [
                  item.label,
                  item.jumlah,
                  formatPersen(item.persen),
                ]),
              }}
            >
              {totalDistribusi > 0 ? (
                <SegmentedBar
                  label="Distribusi status sesi TOEFL"
                  format={(v) => `${v} sesi`}
                  parts={distribusiLengkap.map((item) => ({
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
                  <p className="panel-note">Belum ada sesi pada filter saat ini.</p>
                  <ul className="segbar-legend">
                    {distribusiLengkap.map((item) => (
                      <li key={item.key}>
                        <span className="swatch" style={{ background: item.color }} />
                        <span className="segbar-legend-label">{item.label}</span>
                        <strong>0 sesi</strong>
                        <small>0%</small>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </ChartCard>
          </div>

          {/* Baris Visualisasi 2: Okupansi Kuota per Sesi */}
          <div className="dash-grid">
            <ChartCard
              title="Okupansi Kuota per Sesi"
              subtitle="Perbandingan peserta terverifikasi terhadap kuota maksimum · garis kuning menandakan kuota minimum masing-masing sesi"
              icon="users"
              action={
                sesiList.length > INITIAL_OCCUPANCY_LIMIT ? (
                  <button
                    type="button"
                    className="chip-btn"
                    onClick={() => setShowAllOccupancy((prev) => !prev)}
                  >
                    {showAllOccupancy ? `Ringkas (${INITIAL_OCCUPANCY_LIMIT} sesi)` : `Lihat semua (${sesiList.length} sesi)`}
                  </button>
                ) : null
              }
              table={{
                columns: [
                  'Sesi TOEFL',
                  'Terverifikasi',
                  'Kuota Min',
                  'Kuota Maks',
                  'Okupansi',
                  'Sisa Kuota',
                  'Menunggu Bayar',
                  'Status Minimum',
                ],
                rows: sesiList.length > 0
                  ? sesiList.map((sesi) => [
                    sesi.nama_sesi,
                    sesi.jumlah_terverifikasi,
                    sesi.kuota_min,
                    sesi.kuota_maks,
                    formatPersen(sesi.progress_kuota),
                    sesi.sisa_kuota,
                    sesi.jumlah_menunggu_pembayaran,
                    sesi.status === 'dibatalkan'
                      ? 'Dibatalkan'
                      : sesi.memenuhi_minimum
                        ? 'Memenuhi minimum'
                        : 'Belum memenuhi',
                  ])
                  : [['Belum ada sesi', 0, 0, 0, '0%', 0, 0, '—']],
              }}
            >
              {sesiList.length === 0 ? (
                <EmptyState
                  icon="users"
                  title={hasActiveFilter ? 'Tidak ada sesi yang cocok' : 'Belum ada sesi TOEFL'}
                  text={
                    hasActiveFilter
                      ? 'Ubah atau reset filter untuk melihat perbandingan okupansi kuota sesi.'
                      : 'Perbandingan okupansi kuota per sesi akan tampil setelah sesi TOEFL tersedia.'
                  }
                />
              ) : (
                <>
                  <ul className="meter-list monitoring-occupancy-list">
                    {visibleOccupancyList.map((sesi) => {
                      const isCancelled = sesi.status === 'dibatalkan';
                      const isBelowMin = !isCancelled && !sesi.memenuhi_minimum;
                      const minPct = sesi.kuota_maks > 0
                        ? Math.min(100, Math.round((sesi.kuota_min / sesi.kuota_maks) * 10000) / 100)
                        : 0;
                      const progressPct = Math.min(100, Math.max(0, Number(sesi.progress_kuota) || 0));
                      const statusMeta = STATUS_SESI_MAP[sesi.status] || { label: sesi.status, badge: 'badge-muted' };

                      return (
                        <li key={sesi.id_sesi} className="monitoring-occupancy-item">
                          <div className="meter-list-head monitoring-occupancy-head">
                            <div className="monitoring-occupancy-title">
                              <span className="meter-list-name" title={sesi.nama_sesi}>
                                {sesi.nama_sesi}
                              </span>
                              <span className={`badge ${statusMeta.badge}`}>{statusMeta.label}</span>
                              {sesi.kuota_penuh && (
                                <span className="badge badge-accent">Penuh</span>
                              )}
                              {isBelowMin && (
                                <span className="badge badge-warning" title={`Kuota minimum ${sesi.kuota_min} peserta terverifikasi`}>
                                  <Icon name="alert" size={12} />
                                  Di bawah min.
                                </span>
                              )}
                            </div>

                            <strong className={isBelowMin ? 'text-warning' : ''}>
                              {sesi.jumlah_terverifikasi}/{sesi.kuota_maks} ({formatPersen(progressPct)})
                            </strong>
                          </div>

                          <div
                            className={`viz-meter ${isBelowMin ? 'viz-meter-accent' : 'viz-meter-series'}`}
                            role="meter"
                            aria-valuenow={Math.round(progressPct)}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-label={`${sesi.nama_sesi}: ${sesi.jumlah_terverifikasi} dari ${sesi.kuota_maks} terverifikasi (${formatPersen(progressPct)}), kuota minimum ${sesi.kuota_min}`}
                          >
                            <span style={{ width: `${progressPct}%` }} />
                            {sesi.kuota_maks > 0 && sesi.kuota_min > 0 && (
                              <i
                                style={{ left: `${minPct}%` }}
                                title={`Kuota minimum: ${sesi.kuota_min} peserta (${formatPersen(minPct)})`}
                              />
                            )}
                          </div>

                          <div className="meter-list-sub monitoring-occupancy-sub">
                            <span>Kuota min: <strong>{sesi.kuota_min}</strong></span>
                            <span>Sisa kuota: <strong>{sesi.sisa_kuota}</strong> kursi</span>
                            <span>Menunggu bayar: <strong>{sesi.jumlah_menunggu_pembayaran}</strong></span>
                            <span>
                              {isCancelled
                                ? 'Sesi dibatalkan'
                                : sesi.memenuhi_minimum
                                  ? 'Memenuhi kuota minimum'
                                  : `Kurang ${Math.max(0, sesi.kuota_min - sesi.jumlah_terverifikasi)} peserta dari minimum`}
                            </span>
                          </div>
                        </li>
                      );
                    })}
                  </ul>

                  {sesiList.length > INITIAL_OCCUPANCY_LIMIT && (
                    <div className="monitoring-occupancy-foot">
                      <span className="cell-sub">
                        Menampilkan {visibleOccupancyList.length} dari {sesiList.length} sesi.
                      </span>
                      <button
                        type="button"
                        className="btn btn-soft btn-sm"
                        onClick={() => setShowAllOccupancy((prev) => !prev)}
                      >
                        {showAllOccupancy ? 'Tampilkan lebih ringkas' : `Tampilkan semua ${sesiList.length} sesi`}
                      </button>
                    </div>
                  )}
                </>
              )}
            </ChartCard>
          </div>

          {/* Tabel Monitoring Detail (Read-Only, Tanpa Kolom Aksi & Tanpa PII) */}
          <section className="panel">
            <header className="panel-head">
              <div className="panel-title-wrap">
                <span className="icon-tile"><Icon name="graduation" /></span>
                <div>
                  <h2 className="panel-title">Daftar Sesi TOEFL</h2>
                  <p className="panel-sub">
                    Ringkasan kapasitas, pendaftar aktif, dan status kelayakan kuota per sesi.
                  </p>
                </div>
              </div>
              <span className="badge badge-muted">{filteredSesiList.length} sesi</span>
            </header>

            {sesiList.length > 0 && (
              <div className="presensi-filter-bar" style={{ marginBottom: 16 }}>
                <div className="input-wrap" style={{ flex: '1 1 260px', maxWidth: 420 }}>
                  <Icon name="search" size={16} className="input-icon" />
                  <input
                    type="search"
                    className="input"
                    placeholder="Cari nama sesi atau ruangan di tabel..."
                    value={tableSearch}
                    onChange={(e) => { setTableSearch(e.target.value); setPage(1); }}
                    aria-label="Cari sesi di tabel monitoring TOEFL"
                  />
                </div>
                {tableSearch.trim() && (
                  <button type="button" className="btn btn-soft btn-sm" onClick={() => { setTableSearch(''); setPage(1); }}>
                    Reset pencarian
                  </button>
                )}
              </div>
            )}

            {filteredSesiList.length === 0 ? (
              <div className="monitoring-empty-wrap">
                <EmptyState
                  icon={tableSearch.trim() || hasActiveFilter ? 'search' : 'graduation'}
                  title={tableSearch.trim()
                    ? 'Sesi tidak ditemukan'
                    : hasActiveFilter
                      ? 'Tidak ada sesi yang cocok dengan filter'
                      : 'Belum ada sesi TOEFL'}
                  text={tableSearch.trim()
                    ? 'Coba ubah kata kunci pencarian di tabel.'
                    : hasActiveFilter
                      ? 'Coba ubah rentang tanggal pelaksanaan atau status sesi.'
                      : 'Data sesi TOEFL yang terdaftar di sistem akan muncul di sini.'}
                />
                {(tableSearch.trim() || hasActiveFilter) && (
                  <button
                    type="button"
                    className="btn btn-soft btn-sm"
                    onClick={() => {
                      setTableSearch('');
                      if (hasActiveFilter) handleResetFilter();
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
                        <th style={{ width: '24%' }}>Sesi TOEFL</th>
                        <th style={{ width: '20%' }}>Jadwal</th>
                        <th style={{ width: '13%' }}>Status</th>
                        <th style={{ width: '19%' }}>Pendaftar</th>
                        <th style={{ width: '24%' }}>Kuota &amp; Okupansi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pagedSesiList.map((sesi) => {
                        const statusMeta = STATUS_SESI_MAP[sesi.status] || { label: sesi.status, badge: 'badge-muted' };
                        const isCancelled = sesi.status === 'dibatalkan';
                        const isBelowMin = !isCancelled && !sesi.memenuhi_minimum;
                        const progressPct = Math.min(100, Math.max(0, Number(sesi.progress_kuota) || 0));

                        return (
                          <tr key={sesi.id_sesi}>
                            <td style={{ verticalAlign: 'middle' }}>
                              <p className="cell-title">{sesi.nama_sesi}</p>
                              <p className="cell-sub">{sesi.ruang || 'Ruang belum ditentukan'}</p>
                            </td>
                            <td className="nowrap" style={{ verticalAlign: 'middle' }}>
                              <p>{formatTanggalLengkap(sesi.tanggal)}</p>
                              <p className="cell-sub">{formatJadwalJam(sesi.jam_mulai, sesi.jam_selesai)}</p>
                            </td>
                            <td className="nowrap" style={{ verticalAlign: 'middle' }}>
                              <span className={`badge ${statusMeta.badge}`}>{statusMeta.label}</span>
                            </td>
                            <td style={{ verticalAlign: 'middle' }}>
                              <p><strong>{sesi.jumlah_pendaftar}</strong> pendaftar aktif</p>
                              <p className="cell-sub">
                                {sesi.jumlah_terverifikasi} verif · {sesi.jumlah_menunggu_pembayaran} tunggu
                              </p>
                            </td>
                            <td style={{ verticalAlign: 'middle' }}>
                              <div className="monitoring-okupansi-top">
                                <strong>{sesi.jumlah_terverifikasi}/{sesi.kuota_maks} ({formatPersen(progressPct)})</strong>
                                {sesi.kuota_penuh && <span className="badge badge-accent">Penuh</span>}
                              </div>
                              <MeterBar
                                value={sesi.jumlah_terverifikasi}
                                max={sesi.kuota_maks || 1}
                                tone={isBelowMin ? 'accent' : 'series'}
                                label={`Okupansi ${sesi.nama_sesi}`}
                              />
                              <p className={`cell-sub ${isBelowMin ? 'text-warning' : ''}`} style={{ marginTop: 3 }}>
                                Min {sesi.kuota_min} · Sisa {sesi.sisa_kuota} kursi
                                {!isCancelled && !sesi.memenuhi_minimum ? ' · Belum min.' : ''}
                              </p>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div style={{ margin: '0 -22px -22px' }}>
                  <Pagination
                    total={filteredSesiList.length}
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

export default SuperAdminMonitoringToeflPage;
