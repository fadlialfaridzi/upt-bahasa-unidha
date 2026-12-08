import { useEffect, useMemo, useState } from 'react';
import api from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { JENIS_PELATIHAN, STATUS_KELAS, TIPE_KELAS, toOptions } from '../../config/pelatihan.js';
import { EmptyState, PageHeader } from '../../components/dashboard/Widgets.jsx';
import { ChartCard, ColumnChart, MeterBar, SegmentedBar } from '../../components/dashboard/Charts.jsx';
import Icon from '../../components/ui/Icon.jsx';
import Pagination from '../../components/ui/Pagination.jsx';
import { unduhPdf } from '../../utils/exportLaporan.js';

const STATUS_KELAS_LIST = [
  { key: 'dibuka', label: STATUS_KELAS.dibuka.label, badge: STATUS_KELAS.dibuka.badge, color: '#008570', ink: '#ffffff' },
  { key: 'berjalan', label: STATUS_KELAS.berjalan.label, badge: STATUS_KELAS.berjalan.badge, color: '#cf5f25', ink: '#ffffff' },
  { key: 'selesai', label: STATUS_KELAS.selesai.label, badge: STATUS_KELAS.selesai.badge, color: '#687975', ink: '#ffffff' },
  { key: 'dibatalkan', label: STATUS_KELAS.dibatalkan.label, badge: STATUS_KELAS.dibatalkan.badge, color: '#c94040', ink: '#ffffff' },
];

const STATUS_TAGIHAN_LABELS = {
  lunas: 'Lunas',
  sebagian: 'Cicilan Berjalan',
  menunggu_verifikasi: 'Menunggu Verifikasi',
  menunggu_persetujuan_angsuran: 'Menunggu Persetujuan Angsuran',
  menunggu_pembayaran: 'Menunggu Pembayaran',
  kedaluwarsa: 'Kedaluwarsa',
  dibatalkan: 'Dibatalkan',
};

const TAHAP_PEMBAYARAN_META = [
  { key: 'lunas', label: 'Lunas', color: '#008570', ink: '#ffffff' },
  { key: 'sebagian', label: 'Cicilan Berjalan', color: '#2b524b', ink: '#ffffff' },
  { key: 'menunggu_verifikasi', label: 'Menunggu Verifikasi', color: '#cf5f25', ink: '#ffffff' },
  { key: 'menunggu_persetujuan_angsuran', label: 'Menunggu Persetujuan Angsuran', color: '#d9b400', ink: '#1a2b28' },
  { key: 'menunggu_pembayaran', label: 'Menunggu Pembayaran', color: '#8d9b97', ink: '#ffffff' },
  { key: 'kedaluwarsa_atau_batal', label: 'Kedaluwarsa / Dibatalkan', color: '#c94040', ink: '#ffffff' },
];

const JENIS_OPTIONS = toOptions(JENIS_PELATIHAN);
const TIPE_OPTIONS = toOptions(TIPE_KELAS);

const PAGE_SIZE = 10;

const EMPTY_RINGKASAN = {
  total_kelas: 0,
  kelas_dibuka: 0,
  kelas_berjalan: 0,
  kelas_selesai: 0,
  kelas_dibatalkan: 0,
  total_pendaftar: 0,
  total_terverifikasi: 0,
  total_menunggu_pembayaran: 0,
  total_kapasitas: 0,
  total_terisi: 0,
  okupansi_persen: 0,
  rerata_kehadiran: null,
  ambang_ews: 75,
  peserta_berisiko_ews: 0,
  kelas_terdampak_ews: 0,
  peserta_sudah_dinilai: 0,
  persen_dinilai: 0,
  rerata_nilai_pretest: null,
  rerata_nilai_akhir: null,
  rerata_selisih_nilai: null,
  rerata_kuesioner: null,
  total_respons_kuesioner: 0,
  kelas_jadwal_belum_lengkap: 0,
  tagihan_menunggu_persetujuan_angsuran: 0,
};

const EMPTY_PERINGATAN = {
  ews: { aktif: false, peserta_berisiko: 0, kelas_terdampak: 0, ambang_ews: 75 },
  jadwal: { aktif: false, kelas_belum_lengkap: 0 },
  angsuran: { aktif: false, menunggu_persetujuan: 0 },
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

const formatAngka = (nilai, desimal = 1) => {
  if (nilai === null || nilai === undefined) return '—';
  const angka = Number(nilai);
  if (!Number.isFinite(angka)) return '—';
  const faktor = 10 ** desimal;
  const dibulatkan = Math.round(angka * faktor) / faktor;
  return Number.isInteger(dibulatkan) ? String(dibulatkan) : String(dibulatkan).replace('.', ',');
};

const formatDeltaNilai = (nilai) => {
  if (nilai === null || nilai === undefined) return null;
  const angka = Number(nilai);
  if (!Number.isFinite(angka)) return null;
  const prefix = angka > 0 ? '+' : '';
  return `${prefix}${formatAngka(angka, 1)}`;
};

const formatWaktuPembaruan = (date) => {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(date);
};

function SuperAdminMonitoringPelatihanPage() {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === 'super_admin';

  // Filter states
  const [tableSearch, setTableSearch] = useState('');
  const [tanggalMulai, setTanggalMulai] = useState('');
  const [tanggalSelesai, setTanggalSelesai] = useState('');
  const [jenisFilter, setJenisFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [tipeFilter, setTipeFilter] = useState('');
  const [pengajarFilter, setPengajarFilter] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  // Data & UI states
  const [monitoring, setMonitoring] = useState(null);
  const [opsiPengajar, setOpsiPengajar] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [lastUpdated, setLastUpdated] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZE);

  // Validasi rentang tanggal sebelum request
  const dateRangeError = useMemo(() => {
    if (tanggalMulai && tanggalSelesai && tanggalMulai > tanggalSelesai) {
      return 'Tanggal mulai tidak boleh lebih besar dari tanggal selesai.';
    }
    return '';
  }, [tanggalMulai, tanggalSelesai]);

  const hasActiveFilter = Boolean(
    tanggalMulai
    || tanggalSelesai
    || jenisFilter
    || statusFilter
    || tipeFilter
    || pengajarFilter,
  );

  // Fetch data monitoring dari GET /api/pelatihan/monitoring dengan AbortController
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
        const params = {};
        if (tanggalMulai) params.tanggal_mulai = tanggalMulai;
        if (tanggalSelesai) params.tanggal_selesai = tanggalSelesai;
        if (jenisFilter) params.jenis_pelatihan = jenisFilter;
        if (statusFilter) params.status = statusFilter;
        if (tipeFilter) params.tipe_kelas = tipeFilter;
        if (pengajarFilter) params.id_pengajar = pengajarFilter;

        const res = await api.get('/pelatihan/monitoring', {
          params,
          signal: controller.signal,
        });
        if (!active) return;

        const payload = res.data || {};
        setMonitoring({
          ringkasan: payload.ringkasan || EMPTY_RINGKASAN,
          peringatan: payload.peringatan || EMPTY_PERINGATAN,
          distribusi_status: Array.isArray(payload.distribusi_status) ? payload.distribusi_status : [],
          distribusi_tagihan: Array.isArray(payload.distribusi_tagihan) ? payload.distribusi_tagihan : [],
          distribusi_pembayaran_tahap: Array.isArray(payload.distribusi_pembayaran_tahap)
            ? payload.distribusi_pembayaran_tahap
            : [],
          distribusi_jenis: Array.isArray(payload.distribusi_jenis) ? payload.distribusi_jenis : [],
          tren_pendaftaran: Array.isArray(payload.tren_pendaftaran) ? payload.tren_pendaftaran : [],
          data: Array.isArray(payload.data) ? payload.data : [],
        });

        const pengajarApi = Array.isArray(payload.opsi_filter?.pengajar)
          ? payload.opsi_filter.pengajar.filter((p) => p && p.id_pengguna)
          : [];
        setOpsiPengajar(pengajarApi);
        setLastUpdated(new Date());
        setCurrentPage(1);
      } catch (err) {
        if (!active) return;
        if (err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError') return;
        const msg = err?.response?.data?.message
          || 'Gagal memuat data monitoring pelatihan. Pastikan layanan backend berjalan.';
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
  }, [
    isSuperAdmin,
    dateRangeError,
    tanggalMulai,
    tanggalSelesai,
    jenisFilter,
    statusFilter,
    tipeFilter,
    pengajarFilter,
    reloadKey,
  ]);

  const handleResetFilter = () => {
    setTanggalMulai('');
    setTanggalSelesai('');
    setJenisFilter('');
    setStatusFilter('');
    setTipeFilter('');
    setPengajarFilter('');
  };

  const handleReload = () => {
    if (dateRangeError) return;
    setReloadKey((prev) => prev + 1);
  };

  const ringkasan = monitoring?.ringkasan || EMPTY_RINGKASAN;
  const peringatan = monitoring?.peringatan || EMPTY_PERINGATAN;
  const kelasList = useMemo(() => monitoring?.data || [], [monitoring]);
  const trenPendaftaran = useMemo(() => monitoring?.tren_pendaftaran || [], [monitoring]);
  const distribusiJenis = useMemo(() => monitoring?.distribusi_jenis || [], [monitoring]);

  // Daftar chip filter aktif agar pengguna tahu filter apa saja yang sedang diterapkan
  const activeFilterChips = useMemo(() => {
    const chips = [];
    if (tanggalMulai) {
      chips.push({
        key: 'tanggal_mulai',
        label: `Mulai: ${formatTanggalLengkap(tanggalMulai)}`,
        onRemove: () => setTanggalMulai(''),
      });
    }
    if (tanggalSelesai) {
      chips.push({
        key: 'tanggal_selesai',
        label: `Selesai: ${formatTanggalLengkap(tanggalSelesai)}`,
        onRemove: () => setTanggalSelesai(''),
      });
    }
    if (jenisFilter) {
      chips.push({
        key: 'jenis_pelatihan',
        label: `Jenis: ${JENIS_PELATIHAN[jenisFilter] || jenisFilter}`,
        onRemove: () => setJenisFilter(''),
      });
    }
    if (statusFilter) {
      chips.push({
        key: 'status',
        label: `Status: ${STATUS_KELAS[statusFilter]?.label || statusFilter}`,
        onRemove: () => setStatusFilter(''),
      });
    }
    if (tipeFilter) {
      chips.push({
        key: 'tipe_kelas',
        label: `Tipe: ${TIPE_KELAS[tipeFilter] || tipeFilter}`,
        onRemove: () => setTipeFilter(''),
      });
    }
    if (pengajarFilter) {
      const found = opsiPengajar.find((p) => String(p.id_pengguna) === String(pengajarFilter));
      chips.push({
        key: 'id_pengajar',
        label: `Pengajar: ${found?.nama_lengkap || `#${pengajarFilter}`}`,
        onRemove: () => setPengajarFilter(''),
      });
    }
    return chips;
  }, [
    tanggalMulai,
    tanggalSelesai,
    jenisFilter,
    statusFilter,
    tipeFilter,
    pengajarFilter,
    opsiPengajar,
  ]);

  // Normalisasi 4 status kelas agar nilai 0 tetap muncul lengkap
  const distribusiStatusLengkap = useMemo(() => {
    const rawMap = new Map(
      (monitoring?.distribusi_status || []).map((item) => [item.status, Number(item.jumlah) || 0]),
    );
    const total = STATUS_KELAS_LIST.reduce((acc, st) => acc + (rawMap.get(st.key) ?? 0), 0);
    return STATUS_KELAS_LIST.map((st) => {
      const jumlah = rawMap.get(st.key) ?? 0;
      const persen = total > 0 ? Math.round((jumlah / total) * 1000) / 10 : 0;
      return { ...st, jumlah, persen };
    });
  }, [monitoring]);

  const totalDistribusiStatus = useMemo(
    () => distribusiStatusLengkap.reduce((acc, item) => acc + item.jumlah, 0),
    [distribusiStatusLengkap],
  );

  // Normalisasi 6 tahap pembayaran dari `distribusi_pembayaran_tahap`
  const distribusiPembayaranLengkap = useMemo(() => {
    const rawMap = new Map(
      (monitoring?.distribusi_pembayaran_tahap || []).map((item) => [item.tahap, item]),
    );
    const total = TAHAP_PEMBAYARAN_META.reduce(
      (acc, meta) => acc + (Number(rawMap.get(meta.key)?.jumlah) || 0),
      0,
    );
    return TAHAP_PEMBAYARAN_META.map((meta) => {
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

  const totalDistribusiPembayaran = useMemo(
    () => distribusiPembayaranLengkap.reduce((acc, item) => acc + item.jumlah, 0),
    [distribusiPembayaranLengkap],
  );

  // Tabel rinci seluruh 7 status tagihan (untuk mode Tabel pada ChartCard Distribusi Pembayaran)
  const distribusiTagihanRows = useMemo(() => {
    const list = monitoring?.distribusi_tagihan || [];
    const total = list.reduce((acc, item) => acc + (Number(item.jumlah) || 0), 0);
    if (!list.length) {
      return Object.entries(STATUS_TAGIHAN_LABELS).map(([, label]) => [label, 0, '0%']);
    }
    return list.map((item) => {
      const jumlah = Number(item.jumlah) || 0;
      const persen = total > 0 ? Math.round((jumlah / total) * 1000) / 10 : 0;
      return [STATUS_TAGIHAN_LABELS[item.status] || item.status, jumlah, formatPersen(persen)];
    });
  }, [monitoring]);

  // Siapkan data grafik tren pendaftaran (WIB, jumlah absolut, aman lintas tahun)
  const trenMultiTahun = useMemo(() => {
    const years = new Set(trenPendaftaran.map((item) => String(item.tanggal || '').slice(0, 4)).filter(Boolean));
    return years.size > 1;
  }, [trenPendaftaran]);

  const trenChartData = useMemo(
    () => trenPendaftaran.map((item) => {
      const perJenis = item.per_jenis || {};
      const rincianJenis = Object.entries(JENIS_PELATIHAN)
        .filter(([key]) => (Number(perJenis[key]) || 0) > 0)
        .map(([key, label]) => `${label}: ${perJenis[key]}`)
        .join(', ');
      return {
        label: formatTanggalPendek(item.tanggal, trenMultiTahun),
        value: Number(item.total_pendaftar) || 0,
        tip: `${formatTanggalLengkap(item.tanggal)} · ${item.terverifikasi ?? 0} terverifikasi · ${item.menunggu_pembayaran ?? 0} menunggu bayar${rincianJenis ? ` (${rincianJenis})` : ''}`,
      };
    }),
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

  const adaDataJenis = useMemo(
    () => distribusiJenis.some((item) => (Number(item.jumlah_kelas) || 0) > 0),
    [distribusiJenis],
  );

  const adaPeringatanAktif = Boolean(
    peringatan?.ews?.aktif || peringatan?.jadwal?.aktif || peringatan?.angsuran?.aktif,
  );

  // Filter pencarian instan khusus tabel (tanpa reload KPI & grafik)
  const filteredKelasList = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    if (!q) return kelasList;
    return kelasList.filter((row) => [
      row.nama_kelas,
      JENIS_PELATIHAN[row.jenis_pelatihan] || row.jenis_pelatihan,
      TIPE_KELAS[row.tipe_kelas] || row.tipe_kelas,
      ...(Array.isArray(row.pengajar) ? row.pengajar : []),
    ].some((val) => String(val || '').toLowerCase().includes(q)));
  }, [kelasList, tableSearch]);

  // Pagination tabel kelas monitoring
  const totalPages = Math.max(1, Math.ceil(filteredKelasList.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedKelas = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredKelasList.slice(start, start + pageSize);
  }, [filteredKelasList, safePage, pageSize]);

  const handleDownloadPdf = async () => {
    const today = new Date().toISOString().slice(0, 10);
    const periodeLabel = tanggalMulai || tanggalSelesai
      ? `${tanggalMulai ? formatTanggalLengkap(tanggalMulai) : 'Awal'} s.d. ${tanggalSelesai ? formatTanggalLengkap(tanggalSelesai) : 'Sekarang'}`
      : 'Semua periode';

    await unduhPdf({
      filename: `laporan-monitoring-pelatihan-${today}.pdf`,
      title: 'Laporan Monitoring Pelatihan — UPT Bahasa UNIDHA',
      landscape: true,
      metaLeft: [
        ['Periode', periodeLabel],
        ['Kelas / Pendaftar', `${ringkasan.total_kelas} kelas · ${ringkasan.total_pendaftar} pendaftar (${ringkasan.total_terverifikasi} terverifikasi)`],
        ['Okupansi', `${ringkasan.total_terisi}/${ringkasan.total_kapasitas} kursi (${formatPersen(ringkasan.okupansi_persen)})`],
      ],
      metaRight: [
        ['Kehadiran / EWS', `${ringkasan.rerata_kehadiran !== null ? formatPersen(ringkasan.rerata_kehadiran) : '—'} · ${ringkasan.peserta_berisiko_ews} berisiko (ambang ${ringkasan.ambang_ews}%)`],
        ['Nilai / Kuesioner', `${formatPersen(ringkasan.persen_dinilai)} dinilai · Kuesioner ${ringkasan.rerata_kuesioner !== null ? `${formatAngka(ringkasan.rerata_kuesioner, 2)}/5` : '—'}`],
        ['Diunduh', `${formatTanggalLengkap(today)}${lastUpdated ? ` · ${formatWaktuPembaruan(lastUpdated)} WIB` : ''}`],
      ],
      headers: ['No', 'Nama Kelas', 'Jenis / Tipe', 'Pengajar', 'Status', 'Jadwal', 'Peserta / Bayar', 'Kehadiran / EWS', 'Nilai / Kuesioner'],
      columnStyles: {
        0: { cellWidth: 9, halign: 'center' },
        4: { cellWidth: 22 },
        5: { cellWidth: 24 },
      },
      rows: filteredKelasList.map((row, idx) => {
        const statusMeta = STATUS_KELAS[row.status] || { label: row.status };
        const bayar = row.pembayaran || {};
        const evalInfo = row.evaluasi || {};
        const kuesInfo = row.kuesioner || {};
        const ewsText = row.status === 'dibatalkan'
          ? '—'
          : row.peserta_berisiko_ews > 0
            ? `${row.peserta_berisiko_ews} EWS`
            : row.sesi_presensi_valid > 0 && row.peserta_terverifikasi > 0
              ? 'Aman'
              : 'Belum data';
        return [
          idx + 1,
          `${row.nama_kelas}\nMulai ${formatTanggalLengkap(row.tanggal_mulai)}`,
          `${JENIS_PELATIHAN[row.jenis_pelatihan] || row.jenis_pelatihan}\n${TIPE_KELAS[row.tipe_kelas] || row.tipe_kelas}`,
          row.belum_dijadwalkan || !row.pengajar?.length ? 'Belum dijadwalkan' : row.pengajar.join(', '),
          statusMeta.label,
          `${row.pertemuan_terjadwal}/${row.jumlah_pertemuan_target} sesi\n${row.pertemuan_terlaksana} terlaksana`,
          `${row.total_pendaftar}/${row.kuota_maks} (${formatPersen(row.okupansi_persen)})\nLunas ${bayar.lunas ?? 0} · Cicil ${bayar.sebagian ?? 0}`,
          `${row.rerata_kehadiran !== null ? formatPersen(row.rerata_kehadiran) : '—'}\n${ewsText}`,
          `${evalInfo.sudah_dinilai ?? 0}/${evalInfo.total_peserta ?? 0} dinilai\nKuesioner ${kuesInfo.rerata_skor != null ? `${formatAngka(kuesInfo.rerata_skor, 2)}/5` : '—'}`,
        ];
      }),
    });
  };

  // Defense-in-depth authorization check
  if (!isSuperAdmin) {
    return (
      <EmptyState
        icon="shield"
        title="Akses terbatas"
        text="Halaman monitoring pelatihan hanya dapat diakses oleh Kepala UPT Bahasa (Super Admin)."
      />
    );
  }

  const deltaStr = formatDeltaNilai(ringkasan.rerata_selisih_nilai);

  return (
    <div style={{ paddingBottom: 72 }}>
      <PageHeader
        eyebrow="Dashboard / Kepala UPT Bahasa / Monitoring Pelatihan"
        title="Monitoring Pelatihan"
        subtitle="Pantau status kelas, pendaftaran, pembayaran, kapasitas, kehadiran, EWS, jadwal, evaluasi, dan kuesioner secara terpusat."
        action={(
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={handleDownloadPdf}
            disabled={loading || Boolean(dateRangeError) || filteredKelasList.length === 0}
            title="Unduh laporan monitoring pelatihan dalam format PDF"
          >
            <Icon name="download" size={15} /> Unduh PDF
          </button>
        )}
      />

      {/* Filter Global — memengaruhi KPI, peringatan, seluruh grafik, dan tabel monitoring */}
      <section className="panel monitoring-filter-panel" aria-label="Filter monitoring pelatihan">
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))',
            gap: 12,
            alignItems: 'end',
          }}
        >
          <div className="monitoring-filter-field">
            <label htmlFor="mon-plt-mulai" className="field-label">Tanggal mulai kelas</label>
            <input
              id="mon-plt-mulai"
              type="date"
              className="input input-plain"
              value={tanggalMulai}
              onChange={(e) => setTanggalMulai(e.target.value)}
              aria-invalid={Boolean(dateRangeError)}
            />
          </div>

          <div className="monitoring-filter-field">
            <label htmlFor="mon-plt-selesai" className="field-label">Tanggal akhir</label>
            <input
              id="mon-plt-selesai"
              type="date"
              className="input input-plain"
              value={tanggalSelesai}
              onChange={(e) => setTanggalSelesai(e.target.value)}
              aria-invalid={Boolean(dateRangeError)}
            />
          </div>

          <div className="monitoring-filter-field">
            <label htmlFor="mon-plt-jenis" className="field-label">Jenis pelatihan</label>
            <select
              id="mon-plt-jenis"
              className="input input-plain select"
              value={jenisFilter}
              onChange={(e) => setJenisFilter(e.target.value)}
            >
              <option value="">Semua jenis</option>
              {JENIS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </div>

          <div className="monitoring-filter-field">
            <label htmlFor="mon-plt-status" className="field-label">Status kelas</label>
            <select
              id="mon-plt-status"
              className="input input-plain select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">Semua status</option>
              {STATUS_KELAS_LIST.map((st) => (
                <option key={st.key} value={st.key}>{st.label}</option>
              ))}
            </select>
          </div>

          <div className="monitoring-filter-field">
            <label htmlFor="mon-plt-tipe" className="field-label">Tipe kelas</label>
            <select
              id="mon-plt-tipe"
              className="input input-plain select"
              value={tipeFilter}
              onChange={(e) => setTipeFilter(e.target.value)}
            >
              <option value="">Semua tipe</option>
              {TIPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </div>

          <div className="monitoring-filter-field">
            <label htmlFor="mon-plt-pengajar" className="field-label">Pengajar</label>
            <select
              id="mon-plt-pengajar"
              className="input input-plain select"
              value={pengajarFilter}
              onChange={(e) => setPengajarFilter(e.target.value)}
            >
              <option value="">Semua pengajar</option>
              {opsiPengajar.map((p) => (
                <option key={p.id_pengguna} value={String(p.id_pengguna)}>{p.nama_lengkap}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="monitoring-trj-filter-foot">
          <div className="monitoring-trj-filter-status">
            {dateRangeError ? (
              <p className="field-error" role="alert">{dateRangeError}</p>
            ) : activeFilterChips.length > 0 ? (
              <div className="monitoring-plt-active-filters" aria-label="Filter aktif">
                <span className="cell-sub">Filter aktif:</span>
                {activeFilterChips.map((chip) => (
                  <button
                    key={chip.key}
                    type="button"
                    className="chip-btn monitoring-plt-chip"
                    onClick={chip.onRemove}
                    title={`Hapus filter ${chip.label}`}
                  >
                    <span>{chip.label}</span>
                    <Icon name="x" size={12} />
                  </button>
                ))}
              </div>
            ) : (
              <p className="cell-sub">
                Filter tanggal menyaring kelas berdasarkan tanggal mulai pelatihan.
              </p>
            )}
          </div>

          <div className="monitoring-trj-filter-actions">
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
      </section>

      {/* State: Validasi rentang tanggal / Loading / Error / Konten */}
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
        <section className="panel" aria-busy="true" aria-live="polite">
          <div className="monitoring-plt-skeleton-grid">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div key={n} className="monitoring-plt-skeleton-card" />
            ))}
          </div>
          <div className="table-message">
            <p>Memuat data monitoring pelatihan...</p>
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
          {/* Section Peringatan Operasional (bersumber langsung dari `peringatan` backend) */}
          <section className="monitoring-trj-alerts" aria-label="Peringatan operasional pelatihan">
            {adaPeringatanAktif ? (
              <>
                {peringatan.ews?.aktif && (
                  <div className="alert alert-danger" role="status">
                    <Icon name="alert" size={18} />
                    <p>
                      <strong>
                        Early Warning System (EWS): {peringatan.ews.peserta_berisiko} peserta berisiko di{' '}
                        {peringatan.ews.kelas_terdampak} kelas.
                      </strong>{' '}
                      Tingkat kehadiran peserta terverifikasi berada di bawah ambang minimum{' '}
                      <strong>{peringatan.ews.ambang_ews}%</strong>.
                    </p>
                  </div>
                )}

                {peringatan.jadwal?.aktif && (
                  <div className="notice notice-warning" role="status">
                    <Icon name="calendar" size={18} />
                    <p>
                      <strong>
                        Jadwal Belum Lengkap: {peringatan.jadwal.kelas_belum_lengkap} kelas aktif belum memenuhi target pertemuan.
                      </strong>{' '}
                      Periksa kolom Jadwal &amp; Progres pada tabel di bawah untuk melihat kelas dibuka/berjalan yang perlu dilengkapi plotting pertemuannya.
                    </p>
                  </div>
                )}

                {peringatan.angsuran?.aktif && (
                  <div className="notice notice-warning" role="status">
                    <Icon name="wallet" size={18} />
                    <p>
                      <strong>
                        Persetujuan Cicilan Pending: {peringatan.angsuran.menunggu_persetujuan} tagihan menunggu persetujuan angsuran.
                      </strong>{' '}
                      Koordinasikan dengan Admin UPT untuk menindaklanjuti pengajuan skema cicilan peserta.
                    </p>
                  </div>
                )}
              </>
            ) : (
              <div className="alert alert-success" role="status">
                <Icon name="checkCircle" size={18} />
                <p>
                  <strong>Tidak ada peringatan saat ini.</strong> Tidak terdapat peserta berisiko EWS, kelas aktif dengan jadwal belum lengkap, maupun pengajuan cicilan yang menunggu persetujuan.
                </p>
              </div>
            )}
          </section>

          {/* 6 KPI Utama — nilai langsung dari `ringkasan` backend tanpa kalkulasi ulang */}
          <section className="stat-grid monitoring-plt-stat-grid" aria-label="Ringkasan KPI pelatihan">
            <div className="stat-card">
              <div className="stat-top">
                <span className="icon-tile icon-tile-sm"><Icon name="book" size={17} /></span>
                <span className="stat-label">Total Kelas</span>
              </div>
              <p className="stat-value">{ringkasan.total_kelas}</p>
              <p className="stat-hint">
                {ringkasan.kelas_dibuka} dibuka · {ringkasan.kelas_berjalan} berlangsung · {ringkasan.kelas_selesai} selesai · {ringkasan.kelas_dibatalkan} dibatalkan
              </p>
            </div>

            <div className="stat-card">
              <div className="stat-top">
                <span className="icon-tile icon-tile-sm"><Icon name="users" size={17} /></span>
                <span className="stat-label">Total Pendaftar</span>
              </div>
              <p className="stat-value">{ringkasan.total_pendaftar}</p>
              <p className="stat-hint">
                {ringkasan.total_terverifikasi} terverifikasi · {ringkasan.total_menunggu_pembayaran} menunggu pembayaran
              </p>
            </div>

            <div className="stat-card">
              <div className="stat-top">
                <span className="icon-tile icon-tile-sm"><Icon name="chart" size={17} /></span>
                <span className="stat-label">Kapasitas &amp; Okupansi</span>
              </div>
              <p className="stat-value">{formatPersen(ringkasan.okupansi_persen)}</p>
              <p className="stat-hint">
                {ringkasan.total_terisi} / {ringkasan.total_kapasitas} kursi terisi (kelas non-dibatalkan)
              </p>
            </div>

            <div className="stat-card">
              <div className="stat-top">
                <span className="icon-tile icon-tile-sm"><Icon name="checkCircle" size={17} /></span>
                <span className="stat-label">Kehadiran &amp; EWS</span>
              </div>
              <p className="stat-value">
                {ringkasan.rerata_kehadiran !== null ? formatPersen(ringkasan.rerata_kehadiran) : '—'}
              </p>
              <p className="stat-hint">
                Ambang EWS {ringkasan.ambang_ews}% · {ringkasan.peserta_berisiko_ews} berisiko di {ringkasan.kelas_terdampak_ews} kelas
              </p>
            </div>

            <div className="stat-card">
              <div className="stat-top">
                <span className="icon-tile icon-tile-sm"><Icon name="clipboard" size={17} /></span>
                <span className="stat-label">Progres Evaluasi Nilai</span>
              </div>
              <p className="stat-value">{formatPersen(ringkasan.persen_dinilai)}</p>
              <p className="stat-hint">
                {ringkasan.peserta_sudah_dinilai}/{ringkasan.total_terverifikasi} dinilai · Pre {formatAngka(ringkasan.rerata_nilai_pretest)} → Akhir {formatAngka(ringkasan.rerata_nilai_akhir)}
                {deltaStr ? ` (${deltaStr})` : ''}
              </p>
            </div>

            <div className="stat-card">
              <div className="stat-top">
                <span className="icon-tile icon-tile-sm"><Icon name="award" size={17} /></span>
                <span className="stat-label">Evaluasi Kuesioner</span>
              </div>
              <p className="stat-value">
                {ringkasan.rerata_kuesioner !== null ? `${formatAngka(ringkasan.rerata_kuesioner, 2)} / 5` : '—'}
              </p>
              <p className="stat-hint">
                {ringkasan.total_respons_kuesioner} respons anonim peserta terverifikasi
              </p>
            </div>
          </section>

          {/* Baris Visualisasi 1: Tren Pendaftaran & Distribusi Status Kelas */}
          <div className="dash-grid cols-2-1" style={{ alignItems: 'stretch' }}>
            <ChartCard
              title="Tren Pendaftaran Pelatihan"
              subtitle="Jumlah pendaftar aktif per tanggal pendaftaran (WIB) pada kelas non-dibatalkan · arahkan kursor untuk rincian"
              icon="chart"
              table={{
                columns: ['Tanggal', 'Total', 'Terverifikasi', 'Menunggu Bayar', 'TOEFL Prep', 'TOEFL', 'IELTS', 'Conversation'],
                rows: trenPendaftaran.length > 0
                  ? trenPendaftaran.map((item) => [
                    formatTanggalLengkap(item.tanggal),
                    item.total_pendaftar ?? 0,
                    item.terverifikasi ?? 0,
                    item.menunggu_pembayaran ?? 0,
                    item.per_jenis?.toefl_preparation ?? 0,
                    item.per_jenis?.toefl ?? 0,
                    item.per_jenis?.ielts ?? 0,
                    item.per_jenis?.conversation ?? 0,
                  ])
                  : [['Belum ada data', 0, 0, 0, 0, 0, 0, 0]],
              }}
            >
              {trenChartData.length > 0 ? (
                <>
                  <ColumnChart
                    data={trenChartData}
                    format={(v) => `${v}`}
                    height={210}
                    label="Grafik tren pendaftaran pelatihan per tanggal"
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
                      ? 'Tidak ada pendaftaran aktif pada kelas non-dibatalkan yang sesuai filter saat ini.'
                      : 'Grafik tren akan tampil setelah terdapat pendaftaran peserta pelatihan.'
                  }
                />
              )}
            </ChartCard>

            <ChartCard
              title="Distribusi Status Kelas"
              subtitle="Komposisi 4 status operasional kelas pelatihan"
              icon="filter"
              table={{
                columns: ['Status Kelas', 'Jumlah Kelas', 'Persentase'],
                rows: distribusiStatusLengkap.map((item) => [
                  item.label,
                  item.jumlah,
                  formatPersen(item.persen),
                ]),
              }}
            >
              {totalDistribusiStatus > 0 ? (
                <SegmentedBar
                  label="Distribusi status kelas pelatihan"
                  format={(v) => `${v} kelas`}
                  parts={distribusiStatusLengkap.map((item) => ({
                    key: item.key,
                    label: item.label,
                    value: item.jumlah,
                    color: item.color,
                    ink: item.ink,
                    detail: formatPersen(item.persen),
                  }))}
                />
              ) : (
                <EmptyState
                  icon="filter"
                  title="Belum ada kelas pelatihan"
                  text={
                    hasActiveFilter
                      ? 'Tidak ada kelas pelatihan yang cocok dengan filter aktif.'
                      : 'Distribusi status akan tampil setelah kelas pelatihan dibuat.'
                  }
                />
              )}
            </ChartCard>
          </div>

          {/* Baris Visualisasi 2: Distribusi Status Pembayaran & Perbandingan Jenis Pelatihan */}
          <div className="dash-grid cols-2" style={{ alignItems: 'stretch' }}>
            <ChartCard
              title="Distribusi Status Pembayaran"
              subtitle="Rekap tagihan pendaftaran aktif (kelas non-dibatalkan) · klik Tabel untuk rincian 7 status tagihan"
              icon="wallet"
              table={{
                columns: ['Status Tagihan', 'Jumlah Tagihan', 'Persentase'],
                rows: distribusiTagihanRows,
              }}
            >
              {totalDistribusiPembayaran > 0 ? (
                <SegmentedBar
                  label="Distribusi tahap pembayaran pelatihan"
                  format={(v) => `${v} tagihan`}
                  parts={distribusiPembayaranLengkap.map((item) => ({
                    key: item.key,
                    label: item.label,
                    value: item.jumlah,
                    color: item.color,
                    ink: item.ink,
                    detail: formatPersen(item.persen),
                  }))}
                />
              ) : (
                <EmptyState
                  icon="wallet"
                  title="Belum ada data pembayaran"
                  text={
                    hasActiveFilter
                      ? 'Tidak ada tagihan pendaftaran aktif pada kelas yang sesuai filter.'
                      : 'Distribusi status pembayaran akan tampil setelah peserta mendaftar pelatihan.'
                  }
                />
              )}
            </ChartCard>

            <ChartCard
              title="Perbandingan Jenis Pelatihan"
              subtitle="Okupansi, kehadiran, dan EWS dihitung dari kelas non-dibatalkan · total kelas mencakup seluruh status"
              icon="graduation"
              table={{
                columns: [
                  'Jenis Pelatihan',
                  'Total Kelas',
                  'Kelas Aktif',
                  'Pendaftar',
                  'Terverifikasi',
                  'Kapasitas',
                  'Okupansi',
                  'Kehadiran',
                  'EWS',
                ],
                rows: distribusiJenis.length > 0
                  ? distribusiJenis.map((item) => [
                    JENIS_PELATIHAN[item.jenis_pelatihan] || item.jenis_pelatihan,
                    item.jumlah_kelas ?? 0,
                    item.kelas_aktif ?? 0,
                    item.total_pendaftar ?? 0,
                    item.peserta_terverifikasi ?? 0,
                    item.total_kapasitas ?? 0,
                    formatPersen(item.okupansi_persen),
                    item.rerata_kehadiran !== null ? formatPersen(item.rerata_kehadiran) : '—',
                    item.peserta_berisiko_ews ?? 0,
                  ])
                  : [['Belum ada data', 0, 0, 0, 0, 0, '0%', '—', 0]],
              }}
            >
              {!adaDataJenis ? (
                <EmptyState
                  icon="graduation"
                  title="Belum ada perbandingan jenis pelatihan"
                  text={
                    hasActiveFilter
                      ? 'Tidak ada kelas pelatihan pada filter saat ini untuk dibandingkan.'
                      : 'Perbandingan jenis pelatihan akan tampil setelah kelas tersedia.'
                  }
                />
              ) : (
                <ul className="meter-list monitoring-occupancy-list">
                  {distribusiJenis.map((item) => {
                    const labelJenis = JENIS_PELATIHAN[item.jenis_pelatihan] || item.jenis_pelatihan;
                    const okupansi = Math.min(100, Math.max(0, Number(item.okupansi_persen) || 0));
                    const kehadiranRendah = item.rerata_kehadiran !== null
                      && item.rerata_kehadiran < ringkasan.ambang_ews;

                    return (
                      <li key={item.jenis_pelatihan} className="monitoring-occupancy-item">
                        <div className="meter-list-head monitoring-occupancy-head">
                          <div className="monitoring-occupancy-title">
                            <span className="meter-list-name">{labelJenis}</span>
                            <span
                              className="badge badge-muted"
                              title="Total seluruh kelas pada jenis ini termasuk yang selesai atau dibatalkan"
                            >
                              {item.jumlah_kelas} kelas ({item.kelas_aktif} aktif)
                            </span>
                            {item.peserta_berisiko_ews > 0 && (
                              <span className="badge badge-danger">
                                <Icon name="alert" size={12} />
                                {item.peserta_berisiko_ews} EWS
                              </span>
                            )}
                          </div>
                          <strong>
                            {item.total_terisi}/{item.total_kapasitas} ({formatPersen(okupansi)})
                          </strong>
                        </div>

                        <MeterBar
                          value={okupansi}
                          max={100}
                          tone={item.peserta_berisiko_ews > 0 ? 'accent' : 'series'}
                          label={`Okupansi ${labelJenis}: ${formatPersen(okupansi)}`}
                        />

                        <div className="meter-list-sub monitoring-occupancy-sub">
                          <span>
                            Pendaftar: <strong>{item.total_pendaftar}</strong> ({item.peserta_terverifikasi} verif · {item.menunggu_pembayaran} tunggu)
                          </span>
                          <span className={kehadiranRendah ? 'text-warning' : ''}>
                            Kehadiran:{' '}
                            <strong>
                              {item.rerata_kehadiran !== null ? formatPersen(item.rerata_kehadiran) : '—'}
                            </strong>
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </ChartCard>
          </div>

          {/* Tabel Monitoring Detail Kelas (Read-Only, Tanpa PII & Tanpa Tombol Aksi Write) */}
          <section className="panel">
            <header className="panel-head" style={{ gap: 12, flexWrap: 'wrap' }}>
              <div className="panel-title-wrap">
                <span className="icon-tile"><Icon name="book" /></span>
                <div>
                  <h2 className="panel-title">Daftar Kelas Pelatihan</h2>
                  <p className="panel-sub">
                    Ringkasan operasional kelas, jadwal, peserta, pembayaran, kehadiran, EWS, evaluasi, dan kuesioner.
                  </p>
                </div>
              </div>
              <span className="badge badge-muted">{filteredKelasList.length} kelas</span>
            </header>

            {kelasList.length > 0 && (
              <div className="presensi-filter-bar" style={{ marginBottom: 16 }}>
                <div className="input-wrap" style={{ flex: '1 1 260px', maxWidth: 420 }}>
                  <Icon name="search" size={16} className="input-icon" />
                  <input
                    type="search"
                    className="input"
                    placeholder="Cari nama kelas, jenis, atau pengajar di tabel..."
                    value={tableSearch}
                    onChange={(e) => {
                      setTableSearch(e.target.value);
                      setCurrentPage(1);
                    }}
                    aria-label="Cari kelas di tabel monitoring pelatihan"
                  />
                </div>
                {tableSearch.trim() && (
                  <button
                    type="button"
                    className="btn btn-soft btn-sm"
                    onClick={() => {
                      setTableSearch('');
                      setCurrentPage(1);
                    }}
                  >
                    Reset pencarian
                  </button>
                )}
              </div>
            )}

            {filteredKelasList.length === 0 ? (
              <div className="monitoring-empty-wrap">
                <EmptyState
                  icon={tableSearch.trim() || hasActiveFilter ? 'search' : 'book'}
                  title={tableSearch.trim()
                    ? 'Kelas tidak ditemukan'
                    : hasActiveFilter
                      ? 'Tidak ada kelas yang cocok dengan filter'
                      : 'Belum ada kelas pelatihan'}
                  text={tableSearch.trim()
                    ? 'Coba ubah kata kunci pencarian di tabel.'
                    : hasActiveFilter
                      ? 'Coba ubah rentang tanggal, jenis, status, tipe kelas, atau pengajar.'
                      : 'Data kelas pelatihan yang terdaftar di sistem akan ditampilkan di sini.'}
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
                        <th style={{ width: '24%' }}>Kelas &amp; Pengajar</th>
                        <th style={{ width: '19%' }}>Status &amp; Jadwal</th>
                        <th style={{ width: '20%' }}>Peserta &amp; Pembayaran</th>
                        <th style={{ width: '18%' }}>Kehadiran &amp; EWS</th>
                        <th style={{ width: '19%' }}>Evaluasi &amp; Kuesioner</th>
                      </tr>
                    </thead>
                    <tbody>
                      {paginatedKelas.map((row) => {
                        const statusMeta = STATUS_KELAS[row.status] || { label: row.status, badge: 'badge-muted' };
                        const isKelasAktif = row.status === 'dibuka' || row.status === 'berjalan';
                        const jadwalKurang = isKelasAktif && !row.jadwal_lengkap;
                        const kehadiranRendah = row.rerata_kehadiran !== null
                          && row.rerata_kehadiran < ringkasan.ambang_ews;
                        const bayar = row.pembayaran || {};
                        const evalInfo = row.evaluasi || {};
                        const kuesInfo = row.kuesioner || {};

                        return (
                          <tr key={row.id_kelas}>
                            {/* 1. Kelas, Jenis, Tipe & Pengajar */}
                            <td style={{ verticalAlign: 'middle' }}>
                              <p className="cell-title">{row.nama_kelas}</p>
                              <div className="monitoring-plt-inline-meta">
                                <span className="badge badge-muted">
                                  {JENIS_PELATIHAN[row.jenis_pelatihan] || row.jenis_pelatihan}
                                </span>
                                <span className="badge badge-muted">
                                  {TIPE_KELAS[row.tipe_kelas] || row.tipe_kelas}
                                </span>
                              </div>
                              <p className="cell-sub">
                                Mulai {formatTanggalLengkap(row.tanggal_mulai)} · {row.jumlah_materi ?? 0} materi
                              </p>
                              <p className="cell-sub" style={{ marginTop: 2 }}>
                                {row.belum_dijadwalkan || !row.pengajar?.length
                                  ? 'Pengajar: Belum dijadwalkan'
                                  : `Pengajar: ${row.pengajar.join(', ')}`}
                              </p>
                            </td>

                            {/* 2. Status & Jadwal */}
                            <td style={{ verticalAlign: 'middle' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
                                <span className={`badge ${statusMeta.badge}`}>{statusMeta.label}</span>
                                {jadwalKurang && <span className="badge badge-warning">Jadwal kurang</span>}
                              </div>
                              <div className="monitoring-okupansi-top">
                                <strong>{row.pertemuan_terjadwal}/{row.jumlah_pertemuan_target} sesi</strong>
                                <span className="cell-sub">{formatPersen(row.progres_plotting_persen)}</span>
                              </div>
                              <MeterBar
                                value={row.progres_plotting_persen ?? 0}
                                max={100}
                                tone={jadwalKurang ? 'accent' : 'series'}
                                label={`Progres plotting jadwal ${row.nama_kelas}`}
                              />
                              <p className="cell-sub" style={{ marginTop: 3 }}>
                                {row.pertemuan_terlaksana} terlaksana
                              </p>
                            </td>

                            {/* 3. Peserta & Pembayaran */}
                            <td style={{ verticalAlign: 'middle' }}>
                              <div className="monitoring-okupansi-top">
                                <strong>{row.total_pendaftar}/{row.kuota_maks} peserta</strong>
                                <span className="cell-sub">{formatPersen(row.okupansi_persen)}</span>
                              </div>
                              <MeterBar
                                value={row.okupansi_persen ?? 0}
                                max={100}
                                tone="series"
                                label={`Okupansi ${row.nama_kelas}`}
                              />
                              <p className="cell-sub" style={{ marginTop: 4 }}>
                                Lunas <strong>{bayar.lunas ?? 0}</strong> · Cicil <strong>{bayar.sebagian ?? 0}</strong> · Tunggu {bayar.menunggu ?? 0}
                              </p>
                              {(bayar.menunggu_persetujuan_angsuran ?? 0) > 0 && (
                                <span className="badge badge-warning monitoring-plt-subbadge">
                                  {bayar.menunggu_persetujuan_angsuran} cicilan pending
                                </span>
                              )}
                            </td>

                            {/* 4. Kehadiran & EWS */}
                            <td style={{ verticalAlign: 'middle' }}>
                              <div className="monitoring-okupansi-top">
                                <strong className={kehadiranRendah ? 'text-warning' : ''}>
                                  {row.rerata_kehadiran !== null ? formatPersen(row.rerata_kehadiran) : '—'}
                                </strong>
                                {row.status === 'dibatalkan' ? (
                                  <span className="badge badge-muted">—</span>
                                ) : row.peserta_berisiko_ews > 0 ? (
                                  <span className="badge badge-danger">
                                    <Icon name="alert" size={11} /> {row.peserta_berisiko_ews} EWS
                                  </span>
                                ) : row.sesi_presensi_valid > 0 && row.peserta_terverifikasi > 0 ? (
                                  <span className="badge badge-success">Aman</span>
                                ) : (
                                  <span className="badge badge-muted">Belum data</span>
                                )}
                              </div>
                              {row.rerata_kehadiran !== null && (
                                <MeterBar
                                  value={row.rerata_kehadiran}
                                  max={100}
                                  tone={kehadiranRendah ? 'accent' : 'series'}
                                  label={`Kehadiran ${row.nama_kelas}`}
                                />
                              )}
                              <p className="cell-sub" style={{ marginTop: 3 }}>
                                {row.sesi_presensi_valid > 0
                                  ? `${row.sesi_presensi_valid} sesi presensi`
                                  : 'Belum ada sesi'}
                              </p>
                            </td>

                            {/* 5. Evaluasi & Kuesioner */}
                            <td style={{ verticalAlign: 'middle' }}>
                              <div className="monitoring-okupansi-top">
                                <span className="cell-sub">Nilai</span>
                                <strong>
                                  {evalInfo.sudah_dinilai ?? 0}/{evalInfo.total_peserta ?? 0} ({formatPersen(evalInfo.persen_dinilai)})
                                </strong>
                              </div>
                              <MeterBar
                                value={evalInfo.persen_dinilai ?? 0}
                                max={100}
                                tone="series"
                                label={`Progres penilaian ${row.nama_kelas}`}
                              />
                              <p className="cell-sub" style={{ marginTop: 3 }}>
                                Pre {formatAngka(evalInfo.rerata_pretest)} → Akhir {formatAngka(evalInfo.rerata_akhir)}
                              </p>
                              <p className="cell-sub">
                                Kuesioner:{' '}
                                <strong>
                                  {kuesInfo.rerata_skor !== null && kuesInfo.rerata_skor !== undefined
                                    ? `${formatAngka(kuesInfo.rerata_skor, 2)}/5`
                                    : '—'}
                                </strong>{' '}
                                ({kuesInfo.total_respons ?? 0})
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
                    total={filteredKelasList.length}
                    page={safePage}
                    pageSize={pageSize}
                    onPageChange={setCurrentPage}
                    onPageSizeChange={(nextSize) => {
                      setPageSize(nextSize);
                      setCurrentPage(1);
                    }}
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

export default SuperAdminMonitoringPelatihanPage;
