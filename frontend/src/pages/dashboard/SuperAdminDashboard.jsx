import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import api from '../../services/api.js';
import { EmptyState, PageHeader, Panel, SoonButton, StatGrid } from '../../components/dashboard/Widgets.jsx';
import { ROLE_LABELS } from '../../config/roles.js';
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

function SuperAdminDashboard() {
  const [stats, setStats] = useState({ total: 0, active: 0, inactive: 0, byRole: {} });
  const [recentUsers, setRecentUsers] = useState([]);
  const [pendingOverrides, setPendingOverrides] = useState([]);
  const [recentAuditLogs, setRecentAuditLogs] = useState([]);
  const [auditSummary, setAuditSummary] = useState({ aktivitas_hari_ini: null, total_log: 0 });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.allSettled([
      api.get('/admin/users'),
      api.get('/toefl/override', { params: { status: 'diajukan' } }),
      api.get('/admin/audit-logs', { params: { limit: 5 } }),
    ])
      .then(([usersRes, overrideRes, auditRes]) => {
        if (usersRes.status === 'fulfilled') {
          if (usersRes.value.data?.stats) setStats(usersRes.value.data.stats);
          if (usersRes.value.data?.data) setRecentUsers(usersRes.value.data.data.slice(0, 4));
        } else {
          console.error('Gagal mengambil ringkasan pengguna:', usersRes.reason);
        }

        if (overrideRes.status === 'fulfilled') {
          const rows = Array.isArray(overrideRes.value.data?.data) ? overrideRes.value.data.data : [];
          setPendingOverrides(rows);
        } else {
          console.error('Gagal mengambil ringkasan override TOEFL:', overrideRes.reason);
        }

        if (auditRes.status === 'fulfilled') {
          const rows = Array.isArray(auditRes.value.data?.data) ? auditRes.value.data.data : [];
          setRecentAuditLogs(rows);
          if (auditRes.value.data?.ringkasan) {
            setAuditSummary(auditRes.value.data.ringkasan);
          }
        } else {
          console.error('Gagal mengambil ringkasan audit log:', auditRes.reason);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <>
      <PageHeader
        eyebrow="Dashboard / Super Admin"
        title="Kendali sistem dalam satu layar."
        subtitle="Kelola akun, hak akses, dan parameter sistem, serta pantau jejak aktivitas pengguna."
      />

      {!loading && pendingOverrides.length > 0 && (
        <div className="notice notice-warning" role="status" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Icon name="shield" size={18} />
            <p style={{ margin: 0 }}>
              <strong>{pendingOverrides.length} permohonan override kuota TOEFL</strong> menunggu keputusan Kepala UPT Bahasa.
            </p>
          </div>
          <Link to="/dashboard/super-admin/override-toefl" className="btn btn-primary btn-sm">
            Tinjau Override TOEFL
          </Link>
        </div>
      )}

      <StatGrid
        items={[
          { label: 'Total pengguna', value: stats.total, icon: 'users', hint: 'Seluruh role' },
          { label: 'Override TOEFL menunggu', value: pendingOverrides.length, icon: 'shield', hint: pendingOverrides.length > 0 ? 'Perlu keputusan Kepala UPT' : 'Tidak ada antrean' },
          {
            label: 'Aktivitas hari ini',
            value: loading ? '...' : (auditSummary.aktivitas_hari_ini ?? '—'),
            icon: 'history',
            hint: auditSummary.total_log > 0 ? `Dari ${auditSummary.total_log} total log (WIB)` : 'Dari audit log (WIB)',
          },
          { label: 'Akun nonaktif', value: stats.inactive, icon: 'user', hint: stats.inactive > 0 ? 'Perlu ditinjau' : 'Semua akun aktif' },
        ]}
      />

      <div className="dash-grid cols-2-1">
        <Panel
          title="Akun & role"
          subtitle="Pengguna terbaru dan hak aksesnya"
          icon="users"
          footer={
            <Link to="/dashboard/super-admin/users" className="btn btn-soft btn-block">
              <Icon name="users" size={18} />
              Kelola akun
            </Link>
          }
        >
          {loading ? (
            <p style={{ padding: '16px', color: 'var(--muted)', textAlign: 'center' }}>Memuat data akun...</p>
          ) : recentUsers.length === 0 ? (
            <EmptyState icon="users" text="Daftar akun beserta role-nya akan tampil di sini." />
          ) : (
            <div style={{ display: 'grid', gap: '10px' }}>
              {recentUsers.map((u) => (
                <div
                  key={u.id_pengguna}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '8px 10px',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <span
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: '50%',
                        background: 'var(--brand-800)',
                        color: '#fff',
                        display: 'grid',
                        placeItems: 'center',
                        fontSize: '0.78rem',
                        fontWeight: '700',
                      }}
                    >
                      {initialsOf(u.nama_lengkap)}
                    </span>
                    <div>
                      <strong style={{ fontSize: '0.88rem', display: 'block', color: 'var(--ink)' }}>{u.nama_lengkap}</strong>
                      <small style={{ color: 'var(--muted)', fontSize: '0.75rem' }}>{u.email}</small>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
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
          title="Override kuota TOEFL"
          subtitle="Permohonan pengecualian kuota minimum yang menunggu putusan"
          icon="shield"
          footer={
            <Link to="/dashboard/super-admin/override-toefl" className="btn btn-soft btn-block">
              <Icon name="shield" size={18} />
              {pendingOverrides.length > 0 ? `Tinjau override (${pendingOverrides.length})` : 'Buka halaman override TOEFL'}
            </Link>
          }
        >
          {loading ? (
            <p style={{ padding: '16px', color: 'var(--muted)', textAlign: 'center' }}>Memuat pengajuan override...</p>
          ) : pendingOverrides.length === 0 ? (
            <EmptyState icon="shield" text="Tidak ada permohonan override TOEFL yang menunggu keputusan." />
          ) : (
            <div style={{ display: 'grid', gap: '10px' }}>
              {pendingOverrides.slice(0, 3).map((item) => (
                <div
                  key={item.id_override}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                    padding: '8px 10px',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg)',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <strong style={{ fontSize: '0.86rem', display: 'block', color: 'var(--ink)' }}>
                      {item.sesi?.nama_sesi || `Sesi #${item.sesi?.id_sesi ?? '-'}`}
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
      </div>

      <div className="dash-grid cols-2">
        <Panel
          title="Parameter sistem"
          subtitle="Kuota, ambang EWS, batas bayar"
          icon="sliders"
          footer={<SoonButton icon="sliders">Ubah parameter</SoonButton>}
        >
          <EmptyState icon="sliders" text="Nilai dari tabel parameter_sistem akan tampil di sini." />
        </Panel>
        <Panel
          title="Audit log terbaru"
          subtitle="Jejak aksi seluruh pengguna (read-only)"
          icon="history"
          footer={(
            <Link to="/dashboard/super-admin/audit-log" className="btn btn-soft btn-block">
              <Icon name="history" size={18} />
              Lihat semua audit log
            </Link>
          )}
        >
          {loading ? (
            <p style={{ padding: '16px', color: 'var(--muted)', textAlign: 'center' }}>Memuat audit log terbaru...</p>
          ) : recentAuditLogs.length === 0 ? (
            <EmptyState icon="history" title="Belum ada aktivitas" text="Setiap aksi penting pengguna akan tercatat di sini." />
          ) : (
            <div style={{ display: 'grid', gap: '10px' }}>
              {recentAuditLogs.map((log) => (
                <div
                  key={log.id_log}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    padding: '8px 10px',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg)',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <strong style={{ fontSize: '0.86rem', display: 'block', color: 'var(--ink)' }}>
                      {log.pelaku?.nama_lengkap || 'Pengguna'} · {formatLogLabel(log.aksi)}
                    </strong>
                    <small style={{ color: 'var(--muted)', fontSize: '0.75rem' }}>
                      {formatLogLabel(log.entitas)}
                      {log.id_entitas ? ` #${log.id_entitas}` : ''} · {formatLogTimeWib(log.waktu)}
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

      <div className="dash-grid">
        <Panel title="Dokumen SOP" subtitle="Panduan operasional layanan" icon="file">
          <EmptyState icon="file" text="Dokumen SOP yang aktif akan tampil di sini." />
        </Panel>
      </div>
    </>
  );
}

export default SuperAdminDashboard;
