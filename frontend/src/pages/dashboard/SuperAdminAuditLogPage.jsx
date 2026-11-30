import { useCallback, useEffect, useMemo, useState } from 'react';
import api from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { EmptyState, PageHeader, StatGrid } from '../../components/dashboard/Widgets.jsx';
import { ROLE_LABELS } from '../../config/roles.js';
import Icon from '../../components/ui/Icon.jsx';
import Modal from '../../components/ui/Modal.jsx';
import Pagination from '../../components/ui/Pagination.jsx';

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
  if (lower.includes('hapus') || lower.includes('tolak') || lower.includes('cabut') || lower.includes('batal')) {
    return 'badge-danger';
  }
  if (lower.includes('setuju') || lower.includes('verifikasi') || lower.includes('terbit') || lower.includes('rilis')) {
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

  const loadLogs = useCallback(async () => {
    if (!isSuperAdmin) return;
    if (dateRangeInvalid) {
      setLoading(false);
      setErrorMessage('');
      return;
    }

    setLoading(true);
    setErrorMessage('');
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
    } catch (err) {
      setErrorMessage(err.response?.data?.message || 'Gagal memuat data audit log.');
    } finally {
      setLoading(false);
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
    <>
      <PageHeader
        eyebrow="Dashboard / Super Admin / Audit Log"
        title="Audit Log Aktivitas Sistem"
        subtitle="Pantau jejak seluruh perubahan data dan aksi penting pengguna secara read-only untuk transparansi dan akuntabilitas."
        action={(
          <button type="button" className="btn btn-soft btn-sm" onClick={loadLogs} disabled={loading || dateRangeInvalid}>
            <Icon name="refresh" size={16} />
            {loading ? 'Memuat...' : 'Muat ulang'}
          </button>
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
          <div className="toolbar" style={{ flexWrap: 'wrap', gap: 10 }}>
            <div className="input-wrap toolbar-search" style={{ minWidth: 240, flex: '1 1 260px' }}>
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
              style={{ minWidth: 165 }}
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
              style={{ minWidth: 165 }}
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
              style={{ minWidth: 155 }}
            >
              <option value="">Semua role</option>
              {filterOptions.role.map((opt) => (
                <option key={opt} value={opt}>{ROLE_LABELS[opt] || formatLabel(opt)}</option>
              ))}
            </select>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <input
                type="date"
                className="input input-plain"
                aria-label="Tanggal mulai"
                title="Tanggal mulai (WIB)"
                value={tanggalMulai}
                onChange={(e) => setTanggalMulai(e.target.value)}
                style={{ width: 'auto', minWidth: 145 }}
              />
              <span style={{ color: 'var(--muted)', fontSize: '0.82rem' }}>s.d.</span>
              <input
                type="date"
                className="input input-plain"
                aria-label="Tanggal selesai"
                title="Tanggal selesai (WIB)"
                value={tanggalSelesai}
                onChange={(e) => setTanggalSelesai(e.target.value)}
                style={{ width: 'auto', minWidth: 145 }}
              />
            </div>

            {hasActiveFilters && (
              <button type="button" className="btn btn-outline btn-sm" onClick={handleResetFilters}>
                <Icon name="x" size={14} />
                Reset filter
              </button>
            )}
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
              <button type="button" className="btn btn-soft btn-sm" onClick={loadLogs}>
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
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Waktu (WIB)</th>
                      <th>Pelaku</th>
                      <th>Role</th>
                      <th>Aksi</th>
                      <th>Entitas</th>
                      <th>Ringkasan Detail</th>
                      <th className="actions">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {logs.map((item) => {
                      const roleUtama = item.pelaku?.role;
                      const roleEkstra = item.pelaku?.role_ekstra;
                      const ringkasanDetail = summarizeDetail(item);

                      return (
                        <tr key={item.id_log}>
                          <td className="nowrap">
                            <p>{formatWibDateTime(item.waktu)}</p>
                            <p className="cell-sub">Log #{item.id_log}</p>
                          </td>
                          <td>
                            <p className="cell-title">{item.pelaku?.nama_lengkap || '—'}</p>
                            {item.pelaku?.email && <p className="cell-sub">{item.pelaku.email}</p>}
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

              <Pagination
                total={pagination.total}
                page={pagination.page}
                pageSize={pageSize}
                onPageChange={setPage}
                onPageSizeChange={setPageSize}
                options={[10, 20, 50]}
              />
            </>
          )}
        </div>
      </section>

      {detailTarget && (
        <Modal
          title="Detail Catatan Audit Log"
          subtitle={`Log #${detailTarget.id_log} · ${formatWibDateTime(detailTarget.waktu, { withSeconds: true })}`}
          onClose={() => setDetailTarget(null)}
          size="md"
          footer={(
            <button type="button" className="btn btn-outline" onClick={() => setDetailTarget(null)}>
              Tutup
            </button>
          )}
        >
          <dl className="summary-rows">
            <div>
              <dt>Waktu (WIB)</dt>
              <dd>{formatWibDateTime(detailTarget.waktu, { withSeconds: true })}</dd>
            </div>
            <div>
              <dt>Pelaku</dt>
              <dd>
                {detailTarget.pelaku?.nama_lengkap || '—'}
                {detailTarget.pelaku?.email ? ` (${detailTarget.pelaku.email})` : ''}
              </dd>
            </div>
            <div>
              <dt>Role Pelaku</dt>
              <dd>
                <span className="badge badge-muted">
                  {ROLE_LABELS[detailTarget.pelaku?.role] || formatLabel(detailTarget.pelaku?.role)}
                </span>
                {detailTarget.pelaku?.role_ekstra && (
                  <>
                    {' '}
                    <span className="badge badge-warning">
                      +{ROLE_LABELS[detailTarget.pelaku.role_ekstra] || formatLabel(detailTarget.pelaku.role_ekstra)}
                    </span>
                  </>
                )}
              </dd>
            </div>
            <div>
              <dt>Aksi</dt>
              <dd>
                <span className={`badge ${aksiBadgeClass(detailTarget.aksi)}`}>
                  {formatLabel(detailTarget.aksi)}
                </span>
                <span className="cell-sub" style={{ marginLeft: 8 }}>({detailTarget.aksi})</span>
              </dd>
            </div>
            <div>
              <dt>Entitas</dt>
              <dd>
                {formatLabel(detailTarget.entitas)}
                {detailTarget.id_entitas ? ` (ID #${detailTarget.id_entitas})` : ''}
              </dd>
            </div>
            <div>
              <dt>Alamat IP</dt>
              <dd><code>{detailTarget.alamat_ip || '—'}</code></dd>
            </div>
          </dl>

          <div className="field" style={{ marginTop: 14 }}>
            <span className="field-label">Detail perubahan / informasi tambahan</span>
            {!detailTarget.detail ? (
              <p className="field-hint" style={{ margin: 0 }}>Tidak ada detail tambahan pada log ini.</p>
            ) : isPlainObject(detailTarget.detail_parsed) ? (
              <div
                style={{
                  display: 'grid',
                  gap: 10,
                  padding: '12px 14px',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--line)',
                  background: '#fbfcfb',
                  maxHeight: 320,
                  overflowY: 'auto',
                }}
              >
                {Object.entries(detailTarget.detail_parsed).map(([k, v]) => (
                  <div key={k} style={{ display: 'grid', gap: 3 }}>
                    <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--muted)' }}>
                      {formatLabel(k)}
                    </span>
                    <div style={{ fontSize: '0.86rem', color: 'var(--ink)' }}>
                      <DetailValue value={v} />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: 'var(--radius-sm)',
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
        </Modal>
      )}
    </>
  );
}

export default SuperAdminAuditLogPage;
