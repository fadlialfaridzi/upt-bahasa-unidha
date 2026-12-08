import { useCallback, useEffect, useMemo, useState } from 'react';
import api from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { EmptyState, PageHeader, StatGrid } from '../../components/dashboard/Widgets.jsx';
import { ROLE_LABELS } from '../../config/roles.js';
import Icon from '../../components/ui/Icon.jsx';
import Modal from '../../components/ui/Modal.jsx';
import Pagination from '../../components/ui/Pagination.jsx';
import { getFotoProfilUrl } from '../../utils/profil.js';
import { unduhExcel, unduhPdf } from '../../utils/exportLaporan.js';
import { toast } from 'react-toastify';

const inisialNama = (nama = '') => nama.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() || '').join('') || '?';

const formatWibDateTime = (value, { withSeconds = false } = {}) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  const formatted = new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    ...(withSeconds ? { second: '2-digit' } : {}),
    hour12: false,
    timeZone: 'Asia/Jakarta',
  }).format(date);
  return `${formatted} WIB`;
};

const formatLabel = (raw) => {
  if (!raw) return '—';
  return String(raw)
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
};

const aksiBadgeClass = (aksi = '') => {
  const lower = aksi.toLowerCase();
  if (
    lower.includes('gagal')
    || lower.includes('dibatasi')
    || lower.includes('hapus')
    || lower.includes('tolak')
    || lower.includes('cabut')
    || lower.includes('batal')
  ) {
    return 'badge-danger';
  }
  if (
    lower.includes('berhasil')
    || lower.includes('setuju')
    || lower.includes('verifikasi')
    || lower.includes('terbit')
    || lower.includes('rilis')
  ) {
    return 'badge-success';
  }
  if (lower.includes('ubah') || lower.includes('revisi') || lower.includes('reset')) {
    return 'badge-warning';
  }
  return 'badge-accent';
};

const isPlainObject = (val) => val !== null && typeof val === 'object' && !Array.isArray(val);

const formatPrimitivePreview = (val) => {
  if (val === null || val === undefined) return '—';
  if (typeof val === 'boolean') return val ? 'Ya' : 'Tidak';
  if (typeof val === 'object') {
    const json = JSON.stringify(val);
    return json.length > 48 ? `${json.slice(0, 48)}…` : json;
  }
  const str = String(val);
  return str.length > 48 ? `${str.slice(0, 48)}…` : str;
};

const summarizeDetail = (item) => {
  if (Array.isArray(item?.detail_ringkas) && item.detail_ringkas.length > 0) {
    const validRows = item.detail_ringkas.filter((row) => row.value !== 'Tidak ada');
    const source = validRows.length > 0 ? validRows : item.detail_ringkas;
    const preview = source
      .slice(0, 3)
      .map((row) => `${row.label}: ${formatPrimitivePreview(row.value)}`)
      .join(' · ');
    const suffix = source.length > 3 ? ` (+${source.length - 3} lainnya)` : '';
    const full = `${preview}${suffix}`;
    return full.length > 120 ? `${full.slice(0, 120)}…` : full;
  }
  if (!item?.detail) return '—';
  if (isPlainObject(item.detail_parsed)) {
    const entries = Object.entries(item.detail_parsed);
    if (entries.length === 0) return '—';
    const preview = entries
      .slice(0, 3)
      .map(([k, v]) => `${formatLabel(k)}: ${formatPrimitivePreview(v)}`)
      .join(' · ');
    const suffix = entries.length > 3 ? ` (+${entries.length - 3} lainnya)` : '';
    const full = `${preview}${suffix}`;
    return full.length > 110 ? `${full.slice(0, 110)}…` : full;
  }
  const text = String(item.detail).trim();
  return text.length > 110 ? `${text.slice(0, 110)}…` : text;
};

function DetailValue({ value }) {
  if (value === null || value === undefined || value === '') return <span>—</span>;
  if (typeof value === 'boolean') return <span>{value ? 'Ya' : 'Tidak'}</span>;
  if (typeof value === 'object') {
    return (
      <pre
        style={{
          margin: 0,
          padding: '8px 10px',
          borderRadius: 'var(--radius-sm)',
          background: 'var(--bg)',
          border: '1px solid var(--line)',
          fontSize: '0.78rem',
          lineHeight: 1.45,
          maxHeight: 200,
          overflow: 'auto',
          whiteSpace: 'pre-wrap',
          wordBreak: 'break-word',
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        }}
      >
        {JSON.stringify(value, null, 2)}
      </pre>
    );
  }
  return <span style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{String(value)}</span>;
}

function SuperAdminAuditLogPage() {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === 'super_admin';

  const [logs, setLogs] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, total_pages: 1 });
  const [ringkasan, setRingkasan] = useState({
    total_log: 0,
    aktivitas_hari_ini: 0,
    pelaku_aktif_hari_ini: 0,
    jenis_aksi_unik: 0,
  });
  const [filterOptions, setFilterOptions] = useState({ aksi: [], entitas: [], role: [] });

  // Filter & Pencarian
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [aksiFilter, setAksiFilter] = useState('');
  const [entitasFilter, setEntitasFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [tanggalMulai, setTanggalMulai] = useState('');
  const [tanggalSelesai, setTanggalSelesai] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [detailTarget, setDetailTarget] = useState(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  // Reset ke halaman 1 setiap kali kriteria filter berubah
  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, aksiFilter, entitasFilter, roleFilter, tanggalMulai, tanggalSelesai]);

  const dateRangeInvalid = Boolean(tanggalMulai && tanggalSelesai && tanggalMulai > tanggalSelesai);

  const hasActiveFilters = useMemo(
    () => Boolean(search.trim() || aksiFilter || entitasFilter || roleFilter || tanggalMulai || tanggalSelesai),
    [search, aksiFilter, entitasFilter, roleFilter, tanggalMulai, tanggalSelesai],
  );

  const loadLogs = useCallback(async ({ silent = false } = {}) => {
    if (!isSuperAdmin) return;
    if (dateRangeInvalid) {
      if (!silent) {
        setLoading(false);
        setErrorMessage('');
      }
      return;
    }

    if (!silent) {
      setLoading(true);
      setErrorMessage('');
    }
    try {
      const params = { page, limit: pageSize };
      if (debouncedSearch) params.q = debouncedSearch;
      if (aksiFilter) params.aksi = aksiFilter;
      if (entitasFilter) params.entitas = entitasFilter;
      if (roleFilter) params.role = roleFilter;
      if (tanggalMulai) params.tanggal_mulai = tanggalMulai;
      if (tanggalSelesai) params.tanggal_selesai = tanggalSelesai;

      const res = await api.get('/admin/audit-logs', { params });
      setLogs(Array.isArray(res.data?.data) ? res.data.data : []);
      if (res.data?.pagination) setPagination(res.data.pagination);
      if (res.data?.ringkasan) setRingkasan(res.data.ringkasan);
      if (res.data?.filter_options) setFilterOptions(res.data.filter_options);
      setErrorMessage('');
    } catch (err) {
      if (!silent) setErrorMessage(err.response?.data?.message || 'Gagal memuat data audit log.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [
    isSuperAdmin,
    dateRangeInvalid,
    page,
    pageSize,
    debouncedSearch,
    aksiFilter,
    entitasFilter,
    roleFilter,
    tanggalMulai,
    tanggalSelesai,
  ]);

  useEffect(() => {
    loadLogs();
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') loadLogs({ silent: true });
    }, 30000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') loadLogs({ silent: true });
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [loadLogs]);

  const handleResetFilters = () => {
    setSearch('');
    setDebouncedSearch('');
    setAksiFilter('');
    setEntitasFilter('');
    setRoleFilter('');
    setTanggalMulai('');
    setTanggalSelesai('');
    setPage(1);
  };

  const fetchFilteredExportData = async () => {
    const params = { page: 1, limit: 5000, export: '1' };
    if (debouncedSearch) params.q = debouncedSearch;
    if (aksiFilter) params.aksi = aksiFilter;
    if (entitasFilter) params.entitas = entitasFilter;
    if (roleFilter) params.role = roleFilter;
    if (tanggalMulai) params.tanggal_mulai = tanggalMulai;
    if (tanggalSelesai) params.tanggal_selesai = tanggalSelesai;
    const res = await api.get('/admin/audit-logs', { params });
    return Array.isArray(res.data?.data) ? res.data.data : [];
  };

  const handleDownloadExcel = async () => {
    if (dateRangeInvalid || exporting) return;
    setExporting(true);
    try {
      const rowsData = await fetchFilteredExportData();
      if (rowsData.length === 0) {
        toast.info('Tidak ada data log untuk diunduh pada filter saat ini.');
        return;
      }

      const headers = [
        'ID Log',
        'Waktu (WIB)',
        'Pelaku',
        'Email',
        'Role',
        'Aksi',
        'Entitas',
        'ID Entitas',
        'Alamat IP',
        'Rincian Aktivitas',
      ];
      const rows = rowsData.map((item) => {
        const roleText = [
          ROLE_LABELS[item.pelaku?.role] || formatLabel(item.pelaku?.role),
          item.pelaku?.role_ekstra ? `+${ROLE_LABELS[item.pelaku.role_ekstra] || formatLabel(item.pelaku.role_ekstra)}` : '',
        ].filter(Boolean).join(' ');
        return [
          item.id_log,
          formatWibDateTime(item.waktu, { withSeconds: true }),
          item.pelaku?.nama_lengkap || 'Tidak terautentikasi',
          item.email_aktor || item.pelaku?.email || '-',
          roleText || '-',
          formatLabel(item.aksi),
          formatLabel(item.entitas),
          item.id_entitas || '-',
          item.alamat_ip || '-',
          summarizeDetail(item),
        ];
      });

      const today = new Date().toISOString().slice(0, 10);
      const periodeText = tanggalMulai || tanggalSelesai
        ? `${tanggalMulai || 'Awal'} s.d. ${tanggalSelesai || 'Sekarang'}`
        : 'Semua waktu';
      unduhExcel({
        filename: `audit-log-upt-bahasa-${today}.xlsx`,
        sheetName: 'Audit Log',
        title: 'LAPORAN AUDIT LOG AKTIVITAS SISTEM — UPT BAHASA UNIDHA',
        subtitle: `Periode: ${periodeText} · Total: ${rowsData.length} log · Diunduh: ${formatWibDateTime(new Date())}`,
        headers,
        rows,
      });
      toast.success(`Berhasil mengunduh ${rowsData.length} catatan audit log ke Excel.`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal mengunduh laporan Excel audit log.');
    } finally {
      setExporting(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (dateRangeInvalid || exporting) return;
    setExporting(true);
    try {
      const rowsData = await fetchFilteredExportData();
      if (rowsData.length === 0) {
        toast.info('Tidak ada data log untuk diunduh pada filter saat ini.');
        return;
      }

      const today = new Date().toISOString().slice(0, 10);
      const periodeText = tanggalMulai || tanggalSelesai
        ? `${tanggalMulai || 'Awal'} s.d. ${tanggalSelesai || 'Sekarang'}`
        : 'Semua waktu';
      const filterText = [
        aksiFilter ? `Aksi: ${formatLabel(aksiFilter)}` : null,
        entitasFilter ? `Entitas: ${formatLabel(entitasFilter)}` : null,
        roleFilter ? `Role: ${ROLE_LABELS[roleFilter] || formatLabel(roleFilter)}` : null,
        debouncedSearch ? `Cari: "${debouncedSearch}"` : null,
      ].filter(Boolean).join(' · ') || 'Semua aktivitas';

      await unduhPdf({
        filename: `audit-log-upt-bahasa-${today}.pdf`,
        title: 'Laporan Audit Log Aktivitas Sistem',
        landscape: true,
        metaLeft: [
          ['Periode', periodeText],
          ['Filter aktif', filterText],
        ],
        metaRight: [
          ['Total catatan', `${rowsData.length} log`],
          ['Diunduh', formatWibDateTime(new Date(), { withSeconds: false })],
        ],
        headers: ['No', 'Waktu (WIB)', 'Pelaku', 'Role', 'Aksi', 'Entitas', 'Alamat IP', 'Rincian Aktivitas'],
        columnStyles: {
          0: { cellWidth: 8, halign: 'center' },
          1: { cellWidth: 32 },
          2: { cellWidth: 40 },
          3: { cellWidth: 22 },
          4: { cellWidth: 30 },
          5: { cellWidth: 24 },
          6: { cellWidth: 25 },
          7: { cellWidth: 83 },
        },
        rows: rowsData.map((item, idx) => {
          const roleText = [
            ROLE_LABELS[item.pelaku?.role] || formatLabel(item.pelaku?.role),
            item.pelaku?.role_ekstra ? `+${ROLE_LABELS[item.pelaku.role_ekstra] || formatLabel(item.pelaku.role_ekstra)}` : '',
          ].filter(Boolean).join(' ');
          return [
            idx + 1,
            `${formatWibDateTime(item.waktu)}\nLog #${item.id_log}`,
            `${item.pelaku?.nama_lengkap || 'Tidak terautentikasi'}\n${item.email_aktor || item.pelaku?.email || ''}`.trim(),
            roleText || '-',
            formatLabel(item.aksi),
            `${formatLabel(item.entitas)}${item.id_entitas ? `\nID #${item.id_entitas}` : ''}`,
            item.alamat_ip || '-',
            summarizeDetail(item),
          ];
        }),
      });
      toast.success(`Berhasil mengunduh ${rowsData.length} catatan audit log ke PDF.`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal mengunduh laporan PDF audit log.');
    } finally {
      setExporting(false);
    }
  };

  if (!isSuperAdmin) {
    return (
      <EmptyState
        icon="shield"
        title="Akses terbatas"
        text="Halaman audit log hanya dapat diakses oleh Kepala UPT Bahasa (Super Admin)."
      />
    );
  }

  return (
    <div style={{ paddingBottom: 72 }}>
      <PageHeader
        eyebrow="Dashboard / Super Admin / Audit Log"
        title="Audit Log Aktivitas Sistem"
        subtitle="Pantau jejak seluruh perubahan data dan aksi penting pengguna secara read-only untuk transparansi dan akuntabilitas."
        action={(
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={handleDownloadExcel}
              disabled={loading || exporting || dateRangeInvalid || pagination.total === 0}
              title="Unduh catatan audit log sesuai filter aktif ke Microsoft Excel (.xlsx)"
            >
              <Icon name="download" size={16} />
              {exporting ? 'Menyiapkan...' : 'Unduh Excel'}
            </button>
            <button
              type="button"
              className="btn btn-soft btn-sm"
              onClick={handleDownloadPdf}
              disabled={loading || exporting || dateRangeInvalid || pagination.total === 0}
              title="Unduh laporan audit log sesuai filter aktif ke file PDF"
            >
              <Icon name="file" size={16} />
              {exporting ? 'Menyiapkan...' : 'Unduh PDF'}
            </button>
          </div>
        )}
      />

      <StatGrid
        items={[
          { label: 'Aktivitas hari ini', value: ringkasan.aktivitas_hari_ini, icon: 'history', hint: 'Tercatat hari ini (WIB)' },
          { label: 'Total log tercatat', value: ringkasan.total_log, icon: 'clipboard', hint: 'Seluruh riwayat sistem' },
          { label: 'Pelaku aktif hari ini', value: ringkasan.pelaku_aktif_hari_ini, icon: 'users', hint: 'Pengguna unik hari ini' },
          { label: 'Jenis aksi unik', value: ringkasan.jenis_aksi_unik, icon: 'shield', hint: 'Ragam aktivitas terekam' },
        ]}
      />

      <section className="panel">
        <header className="panel-head">
          <div className="panel-title-wrap">
            <span className="icon-tile"><Icon name="history" /></span>
            <div>
              <h2 className="panel-title">Daftar Jejak Aktivitas</h2>
              <p className="panel-sub">
                Seluruh catatan bersifat mutlak read-only dan tidak dapat diubah maupun dihapus.
              </p>
            </div>
          </div>
          <span className="badge badge-muted">{pagination.total} log cocok</span>
        </header>

        <div className="panel-body">
          <div style={{ display: 'grid', gap: 10, marginBottom: 18 }}>
            {/* Baris 1: Pencarian + 3 Filter Dropdown */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
              <div className="input-wrap" style={{ flex: '2 1 280px', minWidth: 240 }}>
                <Icon name="search" size={18} className="input-icon" />
                <input
                  type="text"
                  className="input"
                  placeholder="Cari pelaku, aksi, entitas, ID, IP, atau detail..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>

              <select
                className="input input-plain select"
                aria-label="Filter aksi"
                value={aksiFilter}
                onChange={(e) => setAksiFilter(e.target.value)}
                style={{ flex: '1 1 160px', minWidth: 155, width: 'auto' }}
              >
                <option value="">Semua aksi</option>
                {filterOptions.aksi.map((opt) => (
                  <option key={opt} value={opt}>{formatLabel(opt)}</option>
                ))}
              </select>

              <select
                className="input input-plain select"
                aria-label="Filter entitas"
                value={entitasFilter}
                onChange={(e) => setEntitasFilter(e.target.value)}
                style={{ flex: '1 1 160px', minWidth: 155, width: 'auto' }}
              >
                <option value="">Semua entitas</option>
                {filterOptions.entitas.map((opt) => (
                  <option key={opt} value={opt}>{formatLabel(opt)}</option>
                ))}
              </select>

              <select
                className="input input-plain select"
                aria-label="Filter role pelaku"
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                style={{ flex: '1 1 150px', minWidth: 145, width: 'auto' }}
              >
                <option value="">Semua role</option>
                {filterOptions.role.map((opt) => (
                  <option key={opt} value={opt}>{ROLE_LABELS[opt] || formatLabel(opt)}</option>
                ))}
              </select>
            </div>

            {/* Baris 2: Rentang Tanggal Horizontal + Reset */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.82rem', color: 'var(--muted)', fontWeight: 500 }}>Periode:</span>
                <input
                  type="date"
                  className="input input-plain"
                  aria-label="Tanggal mulai"
                  title="Tanggal mulai (WIB)"
                  value={tanggalMulai}
                  onChange={(e) => setTanggalMulai(e.target.value)}
                  style={{ width: 'auto', minWidth: 155 }}
                />
                <span style={{ color: 'var(--muted)', fontSize: '0.82rem' }}>s.d.</span>
                <input
                  type="date"
                  className="input input-plain"
                  aria-label="Tanggal selesai"
                  title="Tanggal selesai (WIB)"
                  value={tanggalSelesai}
                  onChange={(e) => setTanggalSelesai(e.target.value)}
                  style={{ width: 'auto', minWidth: 155 }}
                />
              </div>

              {hasActiveFilters && (
                <button type="button" className="btn btn-outline btn-sm" onClick={handleResetFilters}>
                  <Icon name="x" size={14} />
                  Reset filter
                </button>
              )}
            </div>
          </div>

          {dateRangeInvalid && (
            <div className="notice notice-warning" role="alert" style={{ marginTop: 12, marginBottom: 12 }}>
              <Icon name="alert" size={18} />
              <p>
                <strong>Rentang tanggal tidak valid.</strong> Tanggal mulai tidak boleh lebih besar dari tanggal selesai. Silakan sesuaikan rentang tanggal untuk memuat log.
              </p>
            </div>
          )}

          {dateRangeInvalid ? null : loading ? (
            <p className="table-message">Memuat jejak aktivitas audit log...</p>
          ) : errorMessage ? (
            <div className="table-message" role="alert">
              <p>{errorMessage}</p>
              <button type="button" className="btn btn-soft btn-sm" onClick={() => loadLogs()}>
                <Icon name="refresh" size={15} />
                Coba lagi
              </button>
            </div>
          ) : logs.length === 0 ? (
            <EmptyState
              icon="history"
              title="Log tidak ditemukan"
              text={
                hasActiveFilters
                  ? 'Tidak ada catatan audit log yang sesuai dengan filter atau kata kunci pencarian Anda.'
                  : 'Belum ada aktivitas sistem yang tercatat pada audit log.'
              }
            />
          ) : (
            <>
              <div className="table-wrap table-wrap-flush-x">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Waktu (WIB)</th>
                      <th>Pelaku</th>
                      <th>Role</th>
                      <th>Aksi</th>
                      <th>Entitas</th>
                      <th>Alamat IP</th>
                      <th>Ringkasan Detail</th>
                      <th className="actions">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {logs.map((item) => {
                      const roleUtama = item.pelaku?.role;
                      const roleEkstra = item.pelaku?.role_ekstra;
                      const ringkasanDetail = summarizeDetail(item);
                      const fotoUrl = getFotoProfilUrl(item.pelaku?.foto_profil);

                      return (
                        <tr key={item.id_log}>
                          <td className="nowrap">
                            <p>{formatWibDateTime(item.waktu)}</p>
                            <p className="cell-sub">Log #{item.id_log}</p>
                          </td>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                              {fotoUrl ? (
                                <img
                                  src={fotoUrl}
                                  alt={item.pelaku?.nama_lengkap || 'Pelaku'}
                                  style={{
                                    width: 34,
                                    height: 34,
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
                                    width: 34,
                                    height: 34,
                                    borderRadius: '50%',
                                    background: '#e9f2f0',
                                    color: 'var(--brand-800, #2e554e)',
                                    fontWeight: 700,
                                    fontSize: '0.76rem',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    flexShrink: 0,
                                  }}
                                >
                                  {inisialNama(item.pelaku?.nama_lengkap || item.email_aktor)}
                                </span>
                              )}
                              <div>
                                <p className="cell-title">{item.pelaku?.nama_lengkap || 'Tidak terautentikasi'}</p>
                                {(item.email_aktor || item.pelaku?.email) && (
                                  <p className="cell-sub">{item.email_aktor || item.pelaku.email}</p>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="nowrap">
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                              <span className="badge badge-muted">
                                {ROLE_LABELS[roleUtama] || formatLabel(roleUtama)}
                              </span>
                              {roleEkstra && (
                                <span className="badge badge-warning" title="Role tambahan">
                                  +{ROLE_LABELS[roleEkstra] || formatLabel(roleEkstra)}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="nowrap">
                            <span className={`badge ${aksiBadgeClass(item.aksi)}`}>
                              {formatLabel(item.aksi)}
                            </span>
                          </td>
                          <td className="nowrap">
                            <p className="cell-title">{formatLabel(item.entitas)}</p>
                            {item.id_entitas && <p className="cell-sub">ID #{item.id_entitas}</p>}
                          </td>
                          <td className="nowrap"><code>{item.alamat_ip || '—'}</code></td>
                          <td style={{ maxWidth: 280 }}>
                            <p
                              style={{
                                margin: 0,
                                fontSize: '0.84rem',
                                color: 'var(--ink-2)',
                                display: '-webkit-box',
                                WebkitLineClamp: 2,
                                WebkitBoxOrient: 'vertical',
                                overflow: 'hidden',
                                overflowWrap: 'anywhere',
                              }}
                              title={item.detail || ''}
                            >
                              {ringkasanDetail}
                            </p>
                          </td>
                          <td className="actions">
                            <button
                              type="button"
                              className="btn btn-soft btn-sm"
                              onClick={() => setDetailTarget(item)}
                            >
                              <Icon name="eye" size={15} />
                              Detail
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
                  total={pagination.total}
                  page={pagination.page}
                  pageSize={pageSize}
                  onPageChange={setPage}
                  onPageSizeChange={setPageSize}
                  options={[10, 20, 50]}
                />
              </div>
            </>
          )}
        </div>
      </section>

      {detailTarget && (() => {
        const fotoDetail = getFotoProfilUrl(detailTarget.pelaku?.foto_profil);
        return (
          <Modal
            title="Detail Catatan Audit Log"
            subtitle={`Log #${detailTarget.id_log} · ${formatWibDateTime(detailTarget.waktu, { withSeconds: true })}`}
            onClose={() => setDetailTarget(null)}
            size="lg"
            footer={(
              <button type="button" className="btn btn-outline" onClick={() => setDetailTarget(null)}>
                Tutup
              </button>
            )}
          >
            <div style={{ display: 'grid', gap: 16 }}>
              {/* Header Pelaku + Aksi */}
              <div style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 14,
                flexWrap: 'wrap',
                padding: '14px 16px',
                borderRadius: 12,
                background: '#f5f8f7',
                border: '1px solid #dfeae7',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  {fotoDetail ? (
                    <img
                      src={fotoDetail}
                      alt={detailTarget.pelaku?.nama_lengkap || 'Pelaku'}
                      style={{
                        width: 46,
                        height: 46,
                        borderRadius: '50%',
                        objectFit: 'cover',
                        border: '2px solid #fff',
                        boxShadow: '0 1px 4px rgba(0,0,0,0.08)',
                        flexShrink: 0,
                      }}
                    />
                  ) : (
                    <span
                      aria-hidden="true"
                      style={{
                        width: 46,
                        height: 46,
                        borderRadius: '50%',
                        background: '#dfeee9',
                        color: 'var(--brand-800, #2e554e)',
                        fontWeight: 700,
                        fontSize: '0.95rem',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      {inisialNama(detailTarget.pelaku?.nama_lengkap || detailTarget.email_aktor)}
                    </span>
                  )}
                  <div>
                    <strong style={{ display: 'block', fontSize: '0.96rem', color: 'var(--ink)' }}>
                      {detailTarget.pelaku?.nama_lengkap || 'Tidak terautentikasi'}
                    </strong>
                    {(detailTarget.email_aktor || detailTarget.pelaku?.email) && (
                      <span className="cell-sub" style={{ display: 'block' }}>{detailTarget.email_aktor || detailTarget.pelaku.email}</span>
                    )}
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                      <span className="badge badge-muted">
                        {ROLE_LABELS[detailTarget.pelaku?.role] || formatLabel(detailTarget.pelaku?.role)}
                      </span>
                      {detailTarget.pelaku?.role_ekstra && (
                        <span className="badge badge-warning">
                          +{ROLE_LABELS[detailTarget.pelaku.role_ekstra] || formatLabel(detailTarget.pelaku.role_ekstra)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <span className={`badge ${aksiBadgeClass(detailTarget.aksi)}`} style={{ fontSize: '0.82rem', padding: '5px 12px' }}>
                  {formatLabel(detailTarget.aksi)}
                </span>
              </div>

              {/* Metadata Formal 2 Kolom */}
              <dl style={{
                margin: 0,
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: 0,
                border: '1px solid var(--line)',
                borderRadius: 10,
                overflow: 'hidden',
                background: '#fff',
              }}>
                <div style={{ padding: '10px 14px', borderBottom: '1px solid var(--line)', borderRight: '1px solid var(--line)' }}>
                  <dt style={{ fontSize: '0.75rem', color: 'var(--muted)', marginBottom: 3 }}>Waktu (WIB)</dt>
                  <dd style={{ margin: 0, fontSize: '0.88rem', fontWeight: 600 }}>
                    {formatWibDateTime(detailTarget.waktu, { withSeconds: true })}
                  </dd>
                </div>
                <div style={{ padding: '10px 14px', borderBottom: '1px solid var(--line)' }}>
                  <dt style={{ fontSize: '0.75rem', color: 'var(--muted)', marginBottom: 3 }}>Entitas &amp; ID</dt>
                  <dd style={{ margin: 0, fontSize: '0.88rem', fontWeight: 600 }}>
                    {formatLabel(detailTarget.entitas)}
                    {detailTarget.id_entitas ? ` · ID #${detailTarget.id_entitas}` : ''}
                  </dd>
                </div>
                <div style={{ padding: '10px 14px', borderRight: '1px solid var(--line)' }}>
                  <dt style={{ fontSize: '0.75rem', color: 'var(--muted)', marginBottom: 3 }}>Kode Aksi</dt>
                  <dd style={{ margin: 0, fontSize: '0.84rem' }}>
                    <code>{detailTarget.aksi}</code>
                  </dd>
                </div>
                <div style={{ padding: '10px 14px' }}>
                  <dt style={{ fontSize: '0.75rem', color: 'var(--muted)', marginBottom: 3 }}>Alamat IP</dt>
                  <dd style={{ margin: 0, fontSize: '0.84rem' }}>
                    <code>{detailTarget.alamat_ip || '—'}</code>
                  </dd>
                </div>
              </dl>

              {/* Detail Perubahan Terstruktur (Bahasa Manusia) */}
              <div className="field">
                <span className="field-label">Rincian aktivitas</span>
                {!detailTarget.detail ? (
                  <p className="field-hint" style={{ margin: 0 }}>Tidak ada rincian tambahan pada log ini.</p>
                ) : Array.isArray(detailTarget.detail_ringkas) && detailTarget.detail_ringkas.length > 0 ? (
                  <div
                    style={{
                      borderRadius: 10,
                      border: '1px solid var(--line)',
                      background: '#fff',
                      maxHeight: 300,
                      overflowY: 'auto',
                    }}
                  >
                    {detailTarget.detail_ringkas.map((row, idx, arr) => (
                      <div
                        key={`${row.label}-${idx}`}
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'minmax(145px, 195px) minmax(0, 1fr)',
                          gap: 12,
                          alignItems: 'baseline',
                          padding: '10px 14px',
                          borderBottom: idx === arr.length - 1 ? 0 : '1px solid var(--line)',
                        }}
                      >
                        <span style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--muted)' }}>
                          {row.label}
                        </span>
                        <div style={{ fontSize: '0.88rem', color: row.value === 'Tidak ada' ? 'var(--muted)' : 'var(--ink)', fontWeight: row.value === 'Tidak ada' ? 400 : 500, wordBreak: 'break-word' }}>
                          {typeof row.value === 'object' && row.value !== null ? <DetailValue value={row.value} /> : row.value}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : isPlainObject(detailTarget.detail_parsed) ? (
                  <div
                    style={{
                      borderRadius: 10,
                      border: '1px solid var(--line)',
                      background: '#fff',
                      maxHeight: 300,
                      overflowY: 'auto',
                    }}
                  >
                    {Object.entries(detailTarget.detail_parsed).map(([k, v], idx, arr) => (
                      <div
                        key={k}
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'minmax(140px, 190px) minmax(0, 1fr)',
                          gap: 12,
                          alignItems: 'baseline',
                          padding: '10px 14px',
                          borderBottom: idx === arr.length - 1 ? 0 : '1px solid var(--line)',
                        }}
                      >
                        <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--muted)' }}>
                          {formatLabel(k)}
                        </span>
                        <div style={{ fontSize: '0.86rem', color: 'var(--ink)', wordBreak: 'break-word' }}>
                          <DetailValue value={v} />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div
                    style={{
                      padding: '12px 14px',
                      borderRadius: 10,
                      border: '1px solid var(--line)',
                      background: '#fbfcfb',
                      fontSize: '0.86rem',
                      color: 'var(--ink)',
                      maxHeight: 280,
                      overflow: 'auto',
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                    }}
                  >
                    {detailTarget.detail_parsed !== null
                      ? JSON.stringify(detailTarget.detail_parsed, null, 2)
                      : detailTarget.detail}
                  </div>
                )}
              </div>
            </div>
          </Modal>
        );
      })()}
    </div>
  );
}

export default SuperAdminAuditLogPage;
