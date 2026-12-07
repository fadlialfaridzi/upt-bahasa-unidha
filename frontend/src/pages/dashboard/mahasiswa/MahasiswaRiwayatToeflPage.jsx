import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'react-toastify';
import api from '../../../services/api.js';
import Icon from '../../../components/ui/Icon.jsx';
import Pagination from '../../../components/ui/Pagination.jsx';
import { EmptyState, PageHeader, Panel, StatGrid } from '../../../components/dashboard/Widgets.jsx';

const STATUS_KEHADIRAN = {
  hadir: { label: 'Hadir', badge: 'badge-success' },
  alpha: { label: 'Alpha', badge: 'badge-danger' },
};

const formatTanggal = (value) => {
  if (!value) return 'Tanggal tidak tersedia';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Tanggal tidak tersedia';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
};

const formatSkor = (value) => {
  if (value == null || !Number.isFinite(Number(value))) return 'Belum tersedia';
  return Number(value).toLocaleString('id-ID', { maximumFractionDigits: 2 });
};

export default function MahasiswaRiwayatToeflPage() {
  const [pendaftaran, setPendaftaran] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);

  const loadRiwayat = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      setLoading(true);
      setErrorMsg('');
    }
    try {
      const response = await api.get('/toefl/my-pendaftaran');
      setPendaftaran(Array.isArray(response.data?.data) ? response.data.data : []);
      setErrorMsg('');
    } catch (error) {
      if (!silent) {
        const message = error.response?.data?.message || 'Gagal memuat riwayat TOEFL Anda.';
        setErrorMsg(message);
        toast.error(message);
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRiwayat();
  }, [loadRiwayat]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') loadRiwayat({ silent: true });
    };
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') loadRiwayat({ silent: true });
    }, 30000);

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [loadRiwayat]);

  const riwayat = useMemo(
    () => pendaftaran.filter((item) => (
      item.status !== 'dibatalkan'
      && item.sesi?.status !== 'dibatalkan'
      && (item.sesi?.status === 'selesai' || item.skor_toefl != null)
    )),
    [pendaftaran],
  );

  const totalPages = Math.max(1, Math.ceil(riwayat.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedRiwayat = useMemo(
    () => riwayat.slice((safePage - 1) * pageSize, safePage * pageSize),
    [riwayat, safePage, pageSize],
  );

  const jumlahHadir = riwayat.filter((item) => item.status_kehadiran === 'hadir').length;
  const jumlahSertifikat = riwayat.filter((item) => item.id_sertifikat != null).length;

  return (
    <div style={{ paddingBottom: 72 }}>
      <PageHeader
        eyebrow="TOEFL / Peserta"
        title="Riwayat TOEFL"
        subtitle="Lihat sesi yang telah selesai atau hasil yang sudah dinilai, status kehadiran, skor, dan sertifikat TOEFL Anda."
        action={
          <div className="toefl-history-actions">
            <Link to="/dashboard/mahasiswa/toefl" className="btn btn-primary btn-sm">
              <Icon name="graduation" size={16} /> Tes TOEFL
            </Link>
          </div>
        }
      />

      <StatGrid
        className="toefl-history-stats"
        items={[
          {
            label: 'Riwayat tersedia',
            icon: 'history',
            value: loading ? '...' : riwayat.length,
            hint: 'Sesi selesai atau nilai sudah disimpan',
          },
          {
            label: 'Hadir ujian',
            icon: 'checkCircle',
            value: loading ? '...' : jumlahHadir,
            hint: 'Kehadiran tercatat',
          },
          {
            label: 'Sertifikat terbit',
            icon: 'award',
            value: loading ? '...' : jumlahSertifikat,
            hint: 'Sertifikat dapat dilihat',
          },
        ]}
      />

      <Panel
        title="Riwayat hasil TOEFL"
        subtitle="Data diperbarui secara otomatis."
        icon="history"
      >
        {loading ? (
          <p className="table-message">Memuat riwayat TOEFL...</p>
        ) : errorMsg ? (
          <div className="table-message" role="alert">
            <p>{errorMsg}</p>
            <button type="button" className="btn btn-soft btn-sm" onClick={() => loadRiwayat()}>
              <Icon name="refresh" size={15} /> Coba lagi
            </button>
          </div>
        ) : riwayat.length === 0 ? (
          <div className="toefl-history-empty">
            <EmptyState
              icon="history"
              title="Belum ada riwayat TOEFL"
              text="Riwayat akan tampil setelah sesi selesai atau nilai TOEFL disimpan oleh UPT."
            />
            <Link to="/dashboard/mahasiswa/toefl" className="btn btn-outline btn-sm">
              Lihat sesi TOEFL
            </Link>
          </div>
        ) : (
          <>
            <div className="table-wrap table-wrap-flush-x">
              <table className="table">
                <thead>
                  <tr>
                    <th>Sesi Ujian</th>
                    <th>Kehadiran</th>
                    <th style={{ textAlign: 'right' }}>Listening</th>
                    <th style={{ textAlign: 'right' }}>Structure</th>
                    <th style={{ textAlign: 'right' }}>Reading</th>
                    <th style={{ textAlign: 'right' }}>Final Score</th>
                    <th>Sertifikat</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedRiwayat.map((item) => {
                    const kehadiran = item.status_kehadiran === 'hadir'
                      ? STATUS_KEHADIRAN.hadir
                      : STATUS_KEHADIRAN.alpha;
                    const skorTersedia = item.skor_toefl != null && Number.isFinite(Number(item.skor_toefl));

                    return (
                      <tr key={item.id_pendaftaran}>
                        <td>
                          <p className="cell-title">{item.sesi?.nama_sesi || 'Sesi TOEFL'}</p>
                          <p className="cell-sub">
                            {formatTanggal(item.sesi?.tanggal)} · {item.sesi?.status === 'selesai' ? 'Sesi selesai' : 'Nilai tersedia'}
                          </p>
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <span className={`badge ${kehadiran.badge}`}>{kehadiran.label}</span>
                        </td>
                        <td style={{ whiteSpace: 'nowrap', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                          {item.nilai_listening != null ? (
                            <>
                              <strong>{formatSkor(item.nilai_listening)}</strong>
                              {item.raw_listening != null && <p className="cell-sub">Benar {item.raw_listening}/50</p>}
                            </>
                          ) : (
                            <span className="cell-sub">—</span>
                          )}
                        </td>
                        <td style={{ whiteSpace: 'nowrap', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                          {item.nilai_structure != null ? (
                            <>
                              <strong>{formatSkor(item.nilai_structure)}</strong>
                              {item.raw_structure != null && <p className="cell-sub">Benar {item.raw_structure}/40</p>}
                            </>
                          ) : (
                            <span className="cell-sub">—</span>
                          )}
                        </td>
                        <td style={{ whiteSpace: 'nowrap', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                          {item.nilai_reading != null ? (
                            <>
                              <strong>{formatSkor(item.nilai_reading)}</strong>
                              {item.raw_reading != null && <p className="cell-sub">Benar {item.raw_reading}/50</p>}
                            </>
                          ) : (
                            <span className="cell-sub">—</span>
                          )}
                        </td>
                        <td style={{ whiteSpace: 'nowrap', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                          {skorTersedia ? (
                            <strong style={{ fontSize: '1.08rem', color: 'var(--brand-700)' }}>
                              {formatSkor(item.skor_toefl)}
                            </strong>
                          ) : (
                            <span className="cell-sub">Belum dinilai</span>
                          )}
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          {item.id_sertifikat != null ? (
                            <Link
                              to={`/dashboard/mahasiswa/sertifikat?pendaftaran=${encodeURIComponent(item.id_pendaftaran)}`}
                              className="btn btn-outline btn-sm"
                            >
                              <Icon name="award" size={15} /> Lihat sertifikat
                            </Link>
                          ) : (
                            <span className="cell-sub">Belum diterbitkan</span>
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
                total={riwayat.length}
                page={safePage}
                pageSize={pageSize}
                onPageChange={setPage}
                onPageSizeChange={setPageSize}
              />
            </div>
          </>
        )}
      </Panel>
    </div>
  );
}
