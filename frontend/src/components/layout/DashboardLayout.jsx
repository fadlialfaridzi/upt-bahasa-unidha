import { useEffect, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import { useAuth } from '../../context/AuthContext.jsx';
import { DASHBOARDS, ROLE_LABELS, dashboardKeyFor } from '../../config/roles.js';
import { getFotoProfilUrl } from '../../utils/profil.js';
import { resolveNotificationIcon, resolveNotificationTarget } from '../../utils/notificationRoute.js';
import Icon from '../ui/Icon.jsx';
import BrandLogo from '../ui/BrandLogo.jsx';
import ChatbotWidget from '../dashboard/ChatbotWidget.jsx';
import Footer from './Footer.jsx';
import api from '../../services/api.js';
import './DashboardLayout.css';

const initialsOf = (name = '') =>
  name.split(' ').filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');

// Role yang boleh switch (harus punya role_ekstra)
const SWITCH_LABEL = {
  pengajar: 'Beralih ke Admin UPT',
  staf_upt: 'Beralih ke Dosen',
};

function DashboardLayout() {
  const { user, logout, switchRole } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem('upt_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });
  const [openGroups, setOpenGroups] = useState({});
  const [switching, setSwitching] = useState(false);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('upt_sidebar_collapsed', next ? '1' : '0');
      } catch {
        // abaikan jika storage tidak tersedia
      }
      return next;
    });
  };
  const [notifications, setNotifications] = useState([]);
  const [notificationOpen, setNotificationOpen] = useState(false);

  useEffect(() => {
    if (!user) {
      setNotifications([]);
      return undefined;
    }

    let active = true;
    const loadNotifications = async () => {
      try {
        const res = await api.get('/notifikasi');
        if (active) setNotifications(res.data.data || []);
      } catch (error) {
        if (active) console.error('Gagal memperbarui notifikasi:', error);
      }
    };

    loadNotifications();
    const interval = window.setInterval(loadNotifications, 30000);
    window.addEventListener('focus', loadNotifications);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener('focus', loadNotifications);
    };
  }, [user]);

  const unreadCount = notifications.filter((item) => !item.sudah_dibaca).length;

  const openNotification = async (item) => {
    if (!item) return;
    if (!item.sudah_dibaca && item.id_notifikasi != null) {
      await api.patch(`/notifikasi/${item.id_notifikasi}/baca`).catch(() => null);
      setNotifications((list) => list.map((row) =>
        row.id_notifikasi === item.id_notifikasi ? { ...row, sudah_dibaca: true } : row
      ));
    }
    setNotificationOpen(false);
    navigate(resolveNotificationTarget(item, user?.role));
  };

  const markAllRead = async () => {
    await api.patch('/notifikasi/baca-semua').catch(() => null);
    setNotifications((list) => list.map((item) => ({ ...item, sudah_dibaca: true })));
  };

  const config = DASHBOARDS[dashboardKeyFor(user.role)];

  const isMenuActive = (item) => {
    if (!item.path) return false;
    if (item.exact || item.path === config.path) return location.pathname === item.path;
    return location.pathname.startsWith(item.path);
  };

  // Buka otomatis dropdown kategori yang memuat halaman aktif saat ini
  useEffect(() => {
    const activeGroup = config.menu.find(
      (item) => item.children && item.children.some(isMenuActive)
    );
    if (activeGroup) {
      setOpenGroups((prev) => (prev[activeGroup.key] ? prev : { ...prev, [activeGroup.key]: true }));
    }
  }, [location.pathname, user.role]);

  const toggleGroup = (key) => {
    if (collapsed) {
      setCollapsed(false);
      try {
        localStorage.setItem('upt_sidebar_collapsed', '0');
      } catch {
        // abaikan
      }
      setOpenGroups((prev) => ({ ...prev, [key]: true }));
      return;
    }
    setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // Cari menu aktif berdasarkan path saat ini (termasuk sub-menu dalam dropdown)
  let currentGroupLabel = null;
  let currentMenuItem = null;
  for (const item of config.menu) {
    if (item.children) {
      const match = item.children.find(isMenuActive);
      if (match) {
        currentGroupLabel = item.label;
        currentMenuItem = match;
        break;
      }
    } else if (isMenuActive(item)) {
      currentMenuItem = item;
      break;
    }
  }

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  // Tampilkan tombol switch hanya jika punya role_ekstra dan bukan peserta (mahasiswa)
  const canSwitch = Boolean(user.role_ekstra && user.role !== 'peserta' && user.role_ekstra !== 'peserta');
  const switchLabel = `Beralih ke ${ROLE_LABELS[user.role_ekstra] ?? user.role_ekstra}`;

  const handleSwitchRole = async () => {
    if (!user.role_ekstra) return;
    setSwitching(true);
    try {
      const updated = await switchRole(user.role_ekstra);
      toast.success(`Berhasil beralih ke ${ROLE_LABELS[updated.role] ?? updated.role}`);
      // Redirect ke dashboard yang sesuai role baru
      navigate(dashboardKeyFor(updated.role) === 'superadmin'
        ? '/dashboard/super-admin'
        : `/dashboard/${dashboardKeyFor(updated.role)}`,
        { replace: true }
      );
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal beralih role.');
    } finally {
      setSwitching(false);
    }
  };

  return (
    <div className={`dash-shell ${collapsed ? 'is-collapsed' : ''}`}>
      <aside className={`sidebar ${open ? 'open' : ''}`} aria-label="Menu dashboard">
        <div className="sidebar-brand">
          <Link to="/" className="brand">
            <BrandLogo size={36} />
            <span className="brand-text">
              <strong>UPT Bahasa</strong>
              <small>Portal layanan</small>
            </span>
          </Link>
          <button
            type="button"
            className="icon-btn sidebar-collapse-btn"
            onClick={toggleCollapsed}
            aria-label={collapsed ? 'Perluas sidebar' : 'Perkecil sidebar'}
            title={collapsed ? 'Perluas sidebar' : 'Perkecil sidebar'}
          >
            <Icon name="menu" size={17} />
          </button>
          <button type="button" className="icon-btn sidebar-close" onClick={() => setOpen(false)} aria-label="Tutup menu">
            <Icon name="x" />
          </button>
        </div>

        <p className="side-label">Menu {config.label}</p>
        <nav className="side-nav">
          {config.menu.map((item) => {
            if (item.children) {
              const hasActiveChild = item.children.some(isMenuActive);
              const isExpanded = Boolean(openGroups[item.key]);
              return (
                <div key={item.key} className={`side-group ${isExpanded ? 'is-open' : ''}`}>
                  <button
                    type="button"
                    className={`side-link side-group-btn ${hasActiveChild ? 'has-active' : ''}`}
                    onClick={() => toggleGroup(item.key)}
                    aria-expanded={isExpanded}
                    title={collapsed ? item.label : undefined}
                  >
                    <Icon name={item.icon} />
                    <span>{item.label}</span>
                    <Icon name="chevronDown" size={15} className="side-chevron" />
                  </button>
                  {isExpanded && (
                    <div className="side-subnav">
                      {item.children.map((child) => {
                        const active = isMenuActive(child);
                        return (
                          <Link
                            key={child.label}
                            to={child.path}
                            className={`side-sublink ${active ? 'active' : ''}`}
                            onClick={() => setOpen(false)}
                            aria-current={active ? 'page' : undefined}
                          >
                            <span>{child.label}</span>
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            }

            if (item.path) {
              const active = isMenuActive(item);

              return (
                <Link
                  key={item.label}
                  to={item.path}
                  className={`side-link ${item.highlight ? 'side-link-highlight ' : ''}${active ? 'active' : ''}`}
                  onClick={() => setOpen(false)}
                  aria-current={active ? 'page' : undefined}
                  title={collapsed ? item.label : undefined}
                >
                  <Icon name={item.icon} />
                  <span>{item.label}</span>
                </Link>
              );
            }

            return (
              <button
                key={item.label}
                type="button"
                className="side-link"
                disabled
                title="Segera hadir"
              >
                <Icon name={item.icon} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="sidebar-foot">
          <strong>Tahun akademik 2026/2027</strong>
          Portal layanan UPT Bahasa
        </div>
      </aside>

      {open && <div className="backdrop" onClick={() => setOpen(false)} aria-hidden="true" />}

      <div className="dash-main">
        <header className="topbar">
          <div className="topbar-left">
            <button type="button" className="icon-btn menu-btn" onClick={() => setOpen(true)} aria-label="Buka menu">
              <Icon name="menu" />
            </button>
            <p className="crumb">
              Portal UPT<span>/</span>{config.label}
              {currentGroupLabel && (
                <>
                  <span>/</span>{currentGroupLabel}
                </>
              )}
              <span>/</span>
              <strong>{currentMenuItem?.label || 'Ringkasan'}</strong>
            </p>
          </div>

          <div className="topbar-right">
            {/* Switch Role di topbar (mobile-friendly) */}
            {canSwitch && (
              <button
                type="button"
                className="btn btn-soft btn-sm"
                onClick={handleSwitchRole}
                disabled={switching}
                title={switchLabel}
                style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
              >
                <Icon name="switch" size={16} />
                <span className="btn-label">{switching ? 'Beralih...' : switchLabel}</span>
              </button>
            )}

            <div className="notification-menu">
              <button type="button" className="icon-btn notification-trigger" aria-label="Notifikasi" onClick={() => setNotificationOpen((open) => !open)}>
                <Icon name="bell" />
                {unreadCount > 0 && <span className="notification-count">{unreadCount > 9 ? '9+' : unreadCount}</span>}
              </button>
              {notificationOpen && (
                <div className="notification-popover">
                  <header>
                    <strong>Notifikasi</strong>
                    {unreadCount > 0 && <button type="button" onClick={markAllRead}>Tandai dibaca</button>}
                  </header>
                  <div className="notification-list">
                    {notifications.length === 0 ? (
                      <p>Belum ada notifikasi.</p>
                    ) : notifications.slice(0, 8).map((item) => (
                      <button type="button" key={item.id_notifikasi} className={!item.sudah_dibaca ? 'unread' : ''} onClick={() => openNotification(item)}>
                        <span className="notification-icon"><Icon name={resolveNotificationIcon(item)} size={16} /></span>
                        <span><strong>{item.judul}</strong><small>{item.pesan}</small></span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {user.role === 'peserta' ? (
              <Link to="/dashboard/mahasiswa/akun" className="user-chip" style={{ textDecoration: 'none', color: 'inherit' }} title="Buka Info Akun">
                <span className="avatar" aria-hidden="true" style={{ overflow: 'hidden' }}>
                  {user.foto_profil ? (
                    <img src={getFotoProfilUrl(user.foto_profil)} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : (
                    initialsOf(user.nama_lengkap)
                  )}
                </span>
                <span className="user-meta">
                  <strong>{user.nama_lengkap}</strong>
                  <small>{ROLE_LABELS[user.role] ?? user.role}</small>
                </span>
              </Link>
            ) : (
              <div className="user-chip">
                <span className="avatar" aria-hidden="true" style={{ overflow: 'hidden' }}>
                  {user.foto_profil ? (
                    <img src={getFotoProfilUrl(user.foto_profil)} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : (
                    initialsOf(user.nama_lengkap)
                  )}
                </span>
                <span className="user-meta">
                  <strong>{user.nama_lengkap}</strong>
                  <small>
                    {ROLE_LABELS[user.role] ?? user.role}
                    {user.role_ekstra && (
                      <span style={{ color: '#94a3b8' }}> · juga {ROLE_LABELS[user.role_ekstra] ?? user.role_ekstra}</span>
                    )}
                  </small>
                </span>
              </div>
            )}

            <button type="button" className="btn btn-soft btn-sm" onClick={handleLogout} aria-label="Keluar">
              <Icon name="logout" size={16} />
              <span className="btn-label">Keluar</span>
            </button>
          </div>
        </header>

        <main className="dash-content">
          <Outlet />
        </main>
        <Footer />
      </div>
      <ChatbotWidget user={user} />
    </div>
  );
}

export default DashboardLayout;
