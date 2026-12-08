import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import api from '../../services/api.js';
import { EmptyState, PageHeader, Panel, StatGrid } from '../../components/dashboard/Widgets.jsx';
import { ROLE_LABELS } from '../../config/roles.js';
import { formatRupiah } from '../../config/pelatihan.js';
import Icon from '../../components/ui/Icon.jsx';

const initialsOf = (name = '') =>
  name.split(' ').filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');

const formatLogTimeWib = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return `${new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Jakarta',
  }).format(date)} WIB`;
};

const formatLogLabel = (raw) => (raw
  ? String(raw).replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
  : '—');

const MONITORING_LINKS = [
  {
    to: '/dashboard/super-admin/monitoring-toefl',
    icon: 'award',
    title: 'Monitoring TOEFL',
    sub: 'Pantau sesi, peserta, & kelulusan TOEFL',
  },
  {
    to: '/dashboard/super-admin/monitoring-pelatihan',
    icon: 'book',
    title: 'Monitoring Pelatihan',
    sub: 'Pantau kelas aktif, presensi, & nilai',
  },
  {
    to: '/dashboard/super-admin/monitoring-terjemahan',
    icon: 'languages',
    title: 'Monitoring Penerjemahan',
    sub: 'Pantau pesanan, alokasi, & progres hasil',
  },
];

function SuperAdminDashboard() {
  const [stats, setStats] = useState({ total: 0, active: 0, inactive: 0, byRole: {} });
  const [recentUsers, setRecentUsers] = useState([]);
  const [pendingOverrides, setPendingOverrides] = useState([]);
  const [recentAuditLogs, setRecentAuditLogs] = useState([]);
  const [auditSummary, setAuditSummary] = useState({ aktivitas_hari_ini: null, total_log: 0 });
  const [paramToefl, setParamToefl] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.allSettled([
      api.get('/admin/users'),
      api.get('/toefl/override', { params: { status: 'diajukan' } }),
      api.get('/admin/audit-logs', { params: { limit: 4 } }),
      api.get('/toefl/tarif'),
    ])
      .then(([usersRes, overrideRes, auditRes, paramRes]) => {
        if (usersRes.status === 'fulfilled') {
          if (usersRes.value.data?.stats) setStats(usersRes.value.data.stats);
          if (usersRes.value.data?.data) setRecentUsers(usersRes.value.data.data.slice(0, 4));
        }

        if (overrideRes.status === 'fulfilled') {
          const rows = Array.isArray(overrideRes.value.data?.data) ? overrideRes.value.data.data : [];
          setPendingOverrides(rows);
        }

        if (auditRes.status === 'fulfilled') {
          const rows = Array.isArray(auditRes.value.data?.data) ? auditRes.value.data.data : [];
          setRecentAuditLogs(rows);
          if (auditRes.value.data?.ringkasan) {
            setAuditSummary(auditRes.value.data.ringkasan);
          }
        }

        if (paramRes.status === 'fulfilled' && paramRes.value.data?.data) {
          setParamToefl(paramRes.value.data.data);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <div style={{ paddingBottom: 72 }}>
      <PageHeader
        eyebrow="Dashboard / Kepala UPT Bahasa"
        title="Kendali sistem dalam satu layar."
        subtitle="Pantau seluruh layanan UPT Bahasa, kelola akun & parameter sistem, dan tinjau jejak aktivitas pengguna."
      />

      {!loading && pendingOverrides.length > 0 && (
        <div
          className="notice notice-warning"
          role="status"
          style={{ justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 18 }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Icon name="shield" size={18} />
            <p style={{ margin: 0 }}>
              <strong>{pendingOverrides.length} permohonan override kuota TOEFL</strong> menunggu keputusan Kepala UPT Bahasa.
            </p>
          </div>
          <Link to="/dashboard/super-admin/override-toefl" className="btn btn-primary btn-sm" style={{ textDecoration: 'none' }}>
            Tinjau Override TOEFL
          </Link>
        </div>
      )}

      <StatGrid
        items={[
          {
            label: 'Total pengguna',
            value: stats.total,
            icon: 'users',
            hint: `${stats.active} aktif · ${stats.inactive} nonaktif`,
          },
          {
            label: 'Override TOEFL menunggu',
            value: pendingOverrides.length,
            icon: 'shield',
            hint: pendingOverrides.length > 0 ? 'Perlu keputusan Kepala UPT' : 'Tidak ada antrean',
          },
          {
            label: 'Aktivitas hari ini',
            value: loading ? '...' : (auditSummary.aktivitas_hari_ini ?? '—'),
            icon: 'history',
            hint: auditSummary.total_log > 0 ? `Dari ${auditSummary.total_log} total log (WIB)` : 'Dari audit log (WIB)',
          },
          {
            label: 'Akun nonaktif',
            value: stats.inactive,
            icon: 'user',
            hint: stats.inactive > 0 ? 'Perlu ditinjau' : 'Semua akun aktif',
          },
        ]}
      />

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
          gap: 14,
          marginBottom: 20,
        }}
      >
        {MONITORING_LINKS.map((item) => (
          <Link
            key={item.to}
            to={item.to}
            className="panel"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              padding: '14px 16px',
              textDecoration: 'none',
              margin: 0,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
              <span
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 10,
                  background: 'var(--bg)',
                  color: 'var(--brand-800)',
                  display: 'grid',
                  placeItems: 'center',
                  flexShrink: 0,
                }}
              >
                <Icon name={item.icon} size={18} />
              </span>
              <div style={{ minWidth: 0 }}>
                <strong style={{ display: 'block', fontSize: '0.9rem', color: 'var(--ink)' }}>{item.title}</strong>
                <span style={{ display: 'block', fontSize: '0.76rem', color: 'var(--muted)', marginTop: 2 }}>{item.sub}</span>
              </div>
            </div>
            <Icon name="arrowRight" size={16} style={{ color: 'var(--muted)', flexShrink: 0 }} />
          </Link>
        ))}
      </div>

      <div className="dash-grid cols-2" style={{ alignItems: 'stretch' }}>
        <Panel
          title="Override kuota TOEFL"
          subtitle="Permohonan pengecualian kuota minimum yang menunggu putusan"
          icon="shield"
          footer={(
            <Link to="/dashboard/super-admin/override-toefl" className="btn btn-soft btn-block" style={{ textDecoration: 'none' }}>
              <Icon name="shield" size={16} />
              {pendingOverrides.length > 0 ? `Tinjau override (${pendingOverrides.length})` : 'Buka halaman override TOEFL'}
            </Link>
          )}
        >
          {loading ? (
            <p style={{ padding: 16, color: 'var(--muted)', textAlign: 'center' }}>Memuat pengajuan override...</p>
          ) : pendingOverrides.length === 0 ? (
            <EmptyState icon="shield" text="Tidak ada permohonan override TOEFL yang menunggu keputusan." />
          ) : (
            <div style={{ display: 'grid', gap: 10 }}>
              {pendingOverrides.slice(0, 3).map((item) => (
                <div
                  key={item.id_override}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    padding: '10px 12px',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg)',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <strong style={{ fontSize: '0.86rem', display: 'block', color: 'var(--ink)' }}>
                      {item.sesi?.nama_sesi || 'Sesi TOEFL'}
                    </strong>
                    <small style={{ color: 'var(--muted)', fontSize: '0.75rem' }}>
                      {item.pengaju?.nama_lengkap || 'Staf UPT'} · {item.jumlah_terverifikasi ?? 0}/{item.kuota_min ?? item.sesi?.kuota_min ?? 0} peserta
                    </small>
                  </div>
                  <span className="badge badge-warning" style={{ fontSize: '0.72rem', flexShrink: 0 }}>
                    Diajukan
                  </span>
                </div>
              ))}
            </div>
          )}
        </Panel>

        <Panel
          title="Parameter sistem"
          subtitle="Konfigurasi tarif dan kuota default layanan TOEFL"
          icon="sliders"
          footer={(
            <Link to="/dashboard/super-admin/parameter" className="btn btn-soft btn-block" style={{ textDecoration: 'none' }}>
              <Icon name="sliders" size={16} /> Ubah parameter
            </Link>
          )}
        >
          {loading ? (
            <p style={{ padding: 16, color: 'var(--muted)', textAlign: 'center' }}>Memuat parameter sistem...</p>
          ) : !paramToefl ? (
            <EmptyState icon="sliders" text="Parameter sistem belum tersedia." />
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
              <div style={{ padding: '12px 14px', borderRadius: 'var(--radius-sm)', background: 'var(--bg)' }}>
                <span style={{ display: 'block', fontSize: '0.74rem', color: 'var(--muted)' }}>Tarif TOEFL Civitas</span>
                <strong style={{ display: 'block', fontSize: '1.02rem', color: 'var(--ink)', marginTop: 4 }}>
                  {formatRupiah(paramToefl.civitas)}
                </strong>
              </div>
              <div style={{ padding: '12px 14px', borderRadius: 'var(--radius-sm)', background: 'var(--bg)' }}>
                <span style={{ display: 'block', fontSize: '0.74rem', color: 'var(--muted)' }}>Tarif TOEFL Umum</span>
                <strong style={{ display: 'block', fontSize: '1.02rem', color: 'var(--ink)', marginTop: 4 }}>
                  {formatRupiah(paramToefl.umum)}
                </strong>
              </div>
              <div style={{ padding: '12px 14px', borderRadius: 'var(--radius-sm)', background: 'var(--bg)' }}>
                <span style={{ display: 'block', fontSize: '0.74rem', color: 'var(--muted)' }}>Kuota Minimum Sesi</span>
                <strong style={{ display: 'block', fontSize: '1.02rem', color: 'var(--ink)', marginTop: 4 }}>
                  {paramToefl.kuota_min ?? '—'} peserta
                </strong>
              </div>
              <div style={{ padding: '12px 14px', borderRadius: 'var(--radius-sm)', background: 'var(--bg)' }}>
                <span style={{ display: 'block', fontSize: '0.74rem', color: 'var(--muted)' }}>Kuota Maksimum Sesi</span>
                <strong style={{ display: 'block', fontSize: '1.02rem', color: 'var(--ink)', marginTop: 4 }}>
                  {paramToefl.kuota_maks ?? '—'} peserta
                </strong>
              </div>
            </div>
          )}
        </Panel>
      </div>

      <div className="dash-grid cols-2" style={{ alignItems: 'stretch' }}>
        <Panel
          title="Akun & role"
          subtitle="Pengguna terbaru dan hak aksesnya"
          icon="users"
          footer={(
            <Link to="/dashboard/super-admin/users" className="btn btn-soft btn-block" style={{ textDecoration: 'none' }}>
              <Icon name="users" size={16} /> Kelola akun
            </Link>
          )}
        >
          {loading ? (
            <p style={{ padding: 16, color: 'var(--muted)', textAlign: 'center' }}>Memuat data akun...</p>
          ) : recentUsers.length === 0 ? (
            <EmptyState icon="users" text="Daftar akun beserta role-nya akan tampil di sini." />
          ) : (
            <div style={{ display: 'grid', gap: 10 }}>
              {recentUsers.map((u) => (
                <div
                  key={u.id_pengguna}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '10px 12px',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                    <span
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: '50%',
                        background: 'var(--brand-800)',
                        color: '#fff',
                        display: 'grid',
                        placeItems: 'center',
                        fontSize: '0.78rem',
                        fontWeight: 700,
                        flexShrink: 0,
                      }}
                    >
                      {initialsOf(u.nama_lengkap)}
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <strong style={{ fontSize: '0.88rem', display: 'block', color: 'var(--ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {u.nama_lengkap}
                      </strong>
                      <small style={{ color: 'var(--muted)', fontSize: '0.75rem', display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {u.email}
                      </small>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                    <span className="badge badge-muted" style={{ fontSize: '0.72rem' }}>
                      {ROLE_LABELS[u.role] || u.role}
                    </span>
                    {u.role_ekstra && (
                      <span className="badge badge-warning" style={{ fontSize: '0.72rem' }} title="Role Ekstra">
                        +{ROLE_LABELS[u.role_ekstra] || u.role_ekstra}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>

        <Panel
          title="Audit log terbaru"
          subtitle="Jejak aksi seluruh pengguna (read-only)"
          icon="history"
          footer={(
            <Link to="/dashboard/super-admin/audit-log" className="btn btn-soft btn-block" style={{ textDecoration: 'none' }}>
              <Icon name="history" size={16} /> Lihat semua audit log
            </Link>
          )}
        >
          {loading ? (
            <p style={{ padding: 16, color: 'var(--muted)', textAlign: 'center' }}>Memuat audit log terbaru...</p>
          ) : recentAuditLogs.length === 0 ? (
            <EmptyState icon="history" title="Belum ada aktivitas" text="Setiap aksi penting pengguna akan tercatat di sini." />
          ) : (
            <div style={{ display: 'grid', gap: 10 }}>
              {recentAuditLogs.map((log) => (
                <div
                  key={log.id_log}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '10px 12px',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg)',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <strong style={{ fontSize: '0.86rem', display: 'block', color: 'var(--ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {log.pelaku?.nama_lengkap || 'Pengguna'} · {formatLogLabel(log.aksi)}
                    </strong>
                    <small style={{ color: 'var(--muted)', fontSize: '0.75rem' }}>
                      {formatLogLabel(log.entitas)} · {formatLogTimeWib(log.waktu)}
                    </small>
                  </div>
                  <span className="badge badge-muted" style={{ fontSize: '0.7rem', flexShrink: 0 }}>
                    {ROLE_LABELS[log.pelaku?.role] || formatLogLabel(log.pelaku?.role)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}

export default SuperAdminDashboard;
