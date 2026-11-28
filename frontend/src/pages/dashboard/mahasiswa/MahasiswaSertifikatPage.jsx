import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import QRCode from 'qrcode';
import { toast } from 'react-toastify';
import api from '../../../services/api.js';
import Icon from '../../../components/ui/Icon.jsx';
import Modal from '../../../components/ui/Modal.jsx';
import { EmptyState, PageHeader } from '../../../components/dashboard/Widgets.jsx';

const STATUS_BADGE = {
  aktif: { label: 'Aktif', badge: 'badge-success' },
  kedaluwarsa: { label: 'Kedaluwarsa', badge: 'badge-warning' },
  dicabut: { label: 'Dicabut', badge: 'badge-danger' },
};

const FILTER_LAYANAN = [
  { key: 'semua', label: 'Semua' },
  { key: 'TOEFL', label: 'TOEFL' },
  { key: 'Pelatihan', label: 'Pelatihan' },
];

const formatTanggalTerbit = (value) => {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  }).format(d);
};

const formatTanggalDate = (value, emptyFallback = '—') => {
  if (!value) return emptyFallback;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(d);
};

const buatUrlValidasiPublik = (detail) => {
  const kode = detail?.qr_validasi?.kode_verifikasi;
  if (kode && typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}/validasi-sertifikat/${encodeURIComponent(kode)}`;
  }
  return detail?.qr_validasi?.url || null;
};

function useCertificateQr(url) {
  const [dataUrl, setDataUrl] = useState(null);

  useEffect(() => {
    let cancelled = false;
    if (!url) {
      setDataUrl(null);
      return undefined;
    }
    QRCode.toDataURL(url, { width: 280, margin: 1, errorCorrectionLevel: 'M' })
      .then((res) => {
        if (!cancelled) setDataUrl(res);
      })
      .catch(() => {
        if (!cancelled) setDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [url]);

  return dataUrl;
}

function LembarSertifikat({ detail, qrDataUrl }) {
  const isExpired = Boolean(detail.is_expired || detail.status_efektif === 'kedaluwarsa');
  const layananJudul = detail.jenis_layanan === 'TOEFL'
    ? 'TES KEMAMPUAN BAHASA INGGRIS (TOEFL)'
    : detail.jenis_layanan === 'Pelatihan'
      ? 'PELATIHAN BAHASA'
      : 'LAYANAN BAHASA';

  return (
    <article className="sertifikat-lembar" aria-label={`Sertifikat ${detail.no_sertifikat}`}>
      <div className="sertifikat-bingkai">
        {isExpired && (
          <div className="sertifikat-expired-banner">
            <Icon name="history" size={14} />
            <span>
              STATUS KEDALUWARSA — Masa berlaku berakhir pada {formatTanggalDate(detail.berlaku_sampai)}
            </span>
          </div>
        )}

        <header className="sertifikat-kop">
          <div className="sertifikat-emblem" aria-hidden="true">u.</div>
          <div className="sertifikat-kop-teks">
            <span className="sertifikat-instansi">UNIVERSITAS DHARMA ANDALAS</span>
            <strong>UNIT PELAKSANA TEKNIS (UPT) BAHASA</strong>
          </div>
          <div className="sertifikat-nomor-box">
            <small>Nomor Sertifikat</small>
            <strong>{detail.no_sertifikat}</strong>
          </div>
        </header>

        <div className="sertifikat-isi">
          <p className="sertifikat-label-jenis">{layananJudul}</p>
          <h2 className="sertifikat-judul">SERTIFIKAT</h2>

          <p className="sertifikat-pengantar">Diberikan kepada:</p>
          <h3 className="sertifikat-nama">{detail.nama_pemilik || '—'}</h3>
          {(detail.nim || detail.program_studi) && (
            <p className="sertifikat-identitas">
              {[detail.nim ? `NIM ${detail.nim}` : null, detail.program_studi].filter(Boolean).join(' · ')}
            </p>
          )}

          <p className="sertifikat-pengantar" style={{ marginTop: 10 }}>
            {detail.jenis_layanan === 'TOEFL'
              ? 'Telah mengikuti ujian pada program:'
              : 'Telah menyelesaikan program pelatihan:'}
          </p>
          <p className="sertifikat-program">{detail.program || detail.jenis_layanan}</p>
          {detail.tanggal_kegiatan && (
            <p className="sertifikat-tanggal-kegiatan">
              Tanggal pelaksanaan: {formatTanggalDate(detail.tanggal_kegiatan)}
            </p>
          )}

          <div className="sertifikat-hasil-box">
            <span>Hasil / Pencapaian</span>
            <strong>{detail.hasil_ringkas || '—'}</strong>
          </div>
        </div>

        <footer className="sertifikat-kaki">
          <div className="sertifikat-qr-blok">
            <div className="sertifikat-qr-frame">
              {qrDataUrl ? (
                <img src={qrDataUrl} alt="QR Code Validasi Sertifikat" />
              ) : (
                <span className="sertifikat-qr-placeholder">QR</span>
              )}
            </div>
            <div className="sertifikat-qr-ket">
              <strong>Validasi Keaslian</strong>
              <span>Pindai QR untuk memeriksa keaslian sertifikat pada portal resmi UPT Bahasa UNIDHA.</span>
            </div>
          </div>

          <div className="sertifikat-meta-blok">
            <div>
              <small>Tanggal Terbit</small>
              <strong>{formatTanggalTerbit(detail.tanggal_terbit)}</strong>
            </div>
            <div>
              <small>Masa Berlaku</small>
              <strong className={isExpired ? 'is-expired' : ''}>
                {formatTanggalDate(detail.berlaku_sampai, 'Berlaku selamanya')}
              </strong>
            </div>
            <div>
              <small>Status</small>
              <strong className={isExpired ? 'is-expired' : ''}>
                {isExpired ? 'Kedaluwarsa' : 'Aktif'}
              </strong>
            </div>
          </div>

          <div className="sertifikat-ttd-blok">
            <p className="sertifikat-ttd-kota">Padang, {formatTanggalTerbit(detail.tanggal_terbit)}</p>
            <p className="sertifikat-ttd-jabatan">Kepala UPT Bahasa</p>
            <div className="sertifikat-ttd-ruang" aria-hidden="true" />
            <p className="sertifikat-ttd-unit">UPT Bahasa Universitas Dharma Andalas</p>
          </div>
        </footer>
      </div>
    </article>
  );
}

export default function MahasiswaSertifikatPage() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [filterLayanan, setFilterLayanan] = useState('semua');

  // Preview & Print state
  const [loadingDetailId, setLoadingDetailId] = useState(null);
  const [previewDetail, setPreviewDetail] = useState(null);

  const loadDaftar = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await api.get('/sertifikat/saya');
      setItems(Array.isArray(res.data?.data) ? res.data.data : []);
    } catch (err) {
      const msg = err.response?.data?.message || 'Gagal memuat daftar sertifikat Anda.';
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDaftar();
  }, [loadDaftar]);

  const qrValidationUrl = useMemo(() => buatUrlValidasiPublik(previewDetail), [previewDetail]);
  const qrDataUrl = useCertificateQr(qrValidationUrl);

  const bukaPreview = async (item) => {
    if (!item?.bisa_dicetak || item.status_efektif === 'dicabut') {
      toast.error(item?.alasan_tidak_bisa_cetak || 'Sertifikat yang telah dicabut tidak dapat dicetak.');
      return;
    }
    if (loadingDetailId !== null) return;

    setLoadingDetailId(item.id_sertifikat);
    try {
      const res = await api.get(`/sertifikat/saya/${item.id_sertifikat}`);
      const detail = res.data?.data;
      if (!detail || !detail.bisa_dicetak || detail.status_efektif === 'dicabut') {
        toast.error('Sertifikat ini tidak dapat dicetak.');
        return;
      }
      setPreviewDetail(detail);
    } catch (err) {
      const msg = err.response?.data?.message || 'Gagal memuat pratinjau sertifikat.';
      toast.error(msg);
      if (err.response?.status === 403 && err.response?.data?.status === 'dicabut') {
        loadDaftar();
      }
    } finally {
      setLoadingDetailId(null);
    }
  };

  const handlePrint = () => {
    if (!previewDetail || !previewDetail.bisa_dicetak || previewDetail.status_efektif === 'dicabut') {
      return;
    }

    const cleanup = () => {
      document.body.classList.remove('mencetak-sertifikat');
      window.removeEventListener('afterprint', cleanup);
    };

    document.body.classList.add('mencetak-sertifikat');
    window.addEventListener('afterprint', cleanup);

    window.setTimeout(() => {
      window.print();
    }, 80);

    // Fallback cleanup jika browser tidak memicu afterprint
    window.setTimeout(cleanup, 1500);
  };

  // Pastikan kelas print selalu dibersihkan saat unmount
  useEffect(() => () => {
    document.body.classList.remove('mencetak-sertifikat');
  }, []);

  const ringkasan = useMemo(() => ({
    total: items.length,
    aktif: items.filter((i) => i.status_efektif === 'aktif').length,
    kedaluwarsa: items.filter((i) => i.status_efektif === 'kedaluwarsa').length,
    dicabut: items.filter((i) => i.status_efektif === 'dicabut').length,
  }), [items]);

  const tampil = useMemo(
    () => items.filter((item) => filterLayanan === 'semua' || item.jenis_layanan === filterLayanan),
    [items, filterLayanan],
  );

  const validasiPath = previewDetail?.qr_validasi?.kode_verifikasi
    ? `/validasi-sertifikat/${encodeURIComponent(previewDetail.qr_validasi.kode_verifikasi)}`
    : null;

  return (
    <>
      <PageHeader
        eyebrow="Portal Peserta / Sertifikat"
        title="Sertifikat Saya"
        subtitle="Lihat daftar sertifikat resmi TOEFL maupun Pelatihan Bahasa Anda, pratinjau dokumen, dan cetak atau simpan sebagai PDF."
        action={
          <button
            type="button"
            className="btn btn-soft btn-sm"
            onClick={loadDaftar}
            disabled={loading || loadingDetailId !== null}
          >
            <Icon name="refresh" size={15} /> Muat ulang
          </button>
        }
      />

      {!loading && !errorMsg && items.length > 0 && (
        <div
          className="summary-row"
          style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 12, marginBottom: 18 }}
        >
          <div className="summary-item"><strong>{ringkasan.total}</strong><span>Total sertifikat</span></div>
          <div className="summary-item"><strong>{ringkasan.aktif}</strong><span>Aktif</span></div>
          <div className="summary-item"><strong>{ringkasan.kedaluwarsa}</strong><span>Kedaluwarsa</span></div>
          <div className="summary-item"><strong>{ringkasan.dicabut}</strong><span>Dicabut</span></div>
        </div>
      )}

      <section className="panel" style={{ padding: '20px' }}>
        <header className="panel-head" style={{ marginBottom: 14, alignItems: 'center', flexWrap: 'wrap' }}>
          <div>
            <h2 className="panel-title">Daftar Sertifikat Terbit</h2>
            <p className="panel-sub">
              {loading
                ? 'Memuat daftar sertifikat...'
                : `${tampil.length} sertifikat ditampilkan · dilengkapi QR Code validasi resmi`}
            </p>
          </div>

          {!loading && !errorMsg && items.length > 0 && (
            <div className="preset-group" role="tablist" aria-label="Filter jenis layanan">
              {FILTER_LAYANAN.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={filterLayanan === tab.key}
                  className={`preset-btn${filterLayanan === tab.key ? ' active' : ''}`}
                  onClick={() => setFilterLayanan(tab.key)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}
        </header>

        <div className="panel-body">
          {loading ? (
            <p className="table-message">Memuat daftar sertifikat Anda...</p>
          ) : errorMsg ? (
            <div className="table-message" role="alert">
              <p>{errorMsg}</p>
              <button type="button" className="btn btn-soft btn-sm" onClick={loadDaftar}>
                <Icon name="refresh" size={15} /> Coba lagi
              </button>
            </div>
          ) : items.length === 0 ? (
            <EmptyState
              icon="award"
              title="Belum ada sertifikat diterbitkan"
              text="Sertifikat digital Anda akan tampil di sini setelah diterbitkan oleh UPT Bahasa UNIDHA untuk tes TOEFL atau kelas pelatihan yang Anda ikuti."
              action={
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'center' }}>
                  <Link to="/dashboard/mahasiswa/toefl" className="btn btn-primary btn-sm" style={{ textDecoration: 'none' }}>
                    <Icon name="graduation" size={15} /> Tes TOEFL
                  </Link>
                  <Link to="/dashboard/mahasiswa/pelatihan" className="btn btn-outline btn-sm" style={{ textDecoration: 'none' }}>
                    <Icon name="book" size={15} /> Kelas Pelatihan
                  </Link>
                </div>
              }
            />
          ) : tampil.length === 0 ? (
            <EmptyState
              icon="award"
              title={`Belum ada sertifikat ${filterLayanan}`}
              text="Pilih filter lain untuk melihat seluruh sertifikat Anda."
            />
          ) : (
            <>
              {ringkasan.dicabut > 0 && (
                <div className="alert alert-danger" role="note" style={{ marginBottom: 14 }}>
                  <Icon name="alert" size={18} />
                  <span>
                    Sertifikat berstatus <strong>Dicabut</strong> tidak dapat dicetak kembali. Silakan hubungi UPT Bahasa UNIDHA apabila membutuhkan klarifikasi.
                  </span>
                </div>
              )}

              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Nomor Sertifikat</th>
                      <th>Program &amp; Layanan</th>
                      <th>Hasil / Skor</th>
                      <th className="nowrap">Tanggal Terbit</th>
                      <th className="nowrap">Masa Berlaku</th>
                      <th>Status</th>
                      <th className="nowrap">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tampil.map((item) => {
                      const statusMeta = STATUS_BADGE[item.status_efektif] || {
                        label: item.status_efektif || 'Aktif',
                        badge: 'badge-muted',
                      };
                      const isRevoked = item.status_efektif === 'dicabut' || !item.bisa_dicetak;
                      const isExpired = item.status_efektif === 'kedaluwarsa' || item.is_expired;
                      const isBusy = loadingDetailId === item.id_sertifikat;

                      return (
                        <tr key={item.id_sertifikat} className={isRevoked ? 'is-muted' : ''}>
                          <td className="nowrap">
                            <p className="cell-title" style={{ fontFamily: 'monospace', fontSize: '0.88rem' }}>
                              {item.no_sertifikat}
                            </p>
                          </td>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <span
                                className={`badge ${item.jenis_layanan === 'TOEFL' ? 'badge-accent' : 'badge-muted'}`}
                                style={{ fontSize: '0.7rem' }}
                              >
                                {item.jenis_layanan}
                              </span>
                              <span className="cell-title">{item.program || '—'}</span>
                            </div>
                            {item.tanggal_kegiatan && (
                              <p className="cell-sub" style={{ marginTop: 2 }}>
                                Pelaksanaan: {formatTanggalDate(item.tanggal_kegiatan)}
                              </p>
                            )}
                          </td>
                          <td>
                            <p className="cell-title">{item.hasil_ringkas || '—'}</p>
                          </td>
                          <td className="nowrap cell-sub">
                            {formatTanggalTerbit(item.tanggal_terbit)}
                          </td>
                          <td className="nowrap">
                            <span className="cell-sub" style={isExpired ? { color: '#b45309', fontWeight: 600 } : undefined}>
                              {formatTanggalDate(item.berlaku_sampai, 'Berlaku selamanya')}
                            </span>
                          </td>
                          <td className="nowrap">
                            <span className={`badge ${statusMeta.badge}`}>{statusMeta.label}</span>
                          </td>
                          <td className="nowrap">
                            {isRevoked ? (
                              <span
                                className="cell-sub"
                                title={item.alasan_tidak_bisa_cetak || 'Sertifikat telah dicabut'}
                                style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--danger)' }}
                              >
                                <Icon name="lock" size={14} /> Dicabut · Tidak dapat dicetak
                              </span>
                            ) : (
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => bukaPreview(item)}
                                disabled={loadingDetailId !== null}
                              >
                                <Icon name="eye" size={14} />
                                {isBusy ? 'Memuat...' : 'Preview & Cetak'}
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </section>

      {/* Modal Preview & Cetak Sertifikat */}
      {previewDetail && (
        <Modal
          title="Pratinjau & Cetak Sertifikat"
          subtitle={`${previewDetail.no_sertifikat} · ${previewDetail.program || previewDetail.jenis_layanan}`}
          size="lg"
          onClose={() => setPreviewDetail(null)}
          footer={
            <>
              {validasiPath && (
                <a
                  href={validasiPath}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-soft btn-sm"
                  style={{ marginRight: 'auto', textDecoration: 'none' }}
                >
                  <Icon name="shield" size={15} /> Cek Validasi Publik
                </a>
              )}
              <button type="button" className="btn btn-outline" onClick={() => setPreviewDetail(null)}>
                Tutup
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handlePrint}
                disabled={!previewDetail.bisa_dicetak || previewDetail.status_efektif === 'dicabut'}
              >
                <Icon name="download" size={16} /> Cetak / Simpan PDF
              </button>
            </>
          }
        >
          {(previewDetail.is_expired || previewDetail.status_efektif === 'kedaluwarsa') && (
            <div
              role="alert"
              style={{
                marginBottom: 14,
                padding: '10px 14px',
                borderRadius: 8,
                background: '#fffbeb',
                border: '1px solid #fde68a',
                color: '#92400e',
                fontSize: '0.84rem',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <Icon name="history" size={18} style={{ flexShrink: 0 }} />
              <span>
                <strong>Sertifikat ini telah kedaluwarsa</strong> (berlaku sampai{' '}
                {formatTanggalDate(previewDetail.berlaku_sampai)}). Anda tetap dapat mencetaknya sebagai arsip dengan penanda status kedaluwarsa.
              </span>
            </div>
          )}

          <div className="sertifikat-preview-scroll">
            <LembarSertifikat detail={previewDetail} qrDataUrl={qrDataUrl} />
          </div>

          <p className="field-hint" style={{ marginTop: 10 }}>
            Pilih orientasi <strong>Landscape</strong> dan ukuran kertas <strong>A4</strong> pada dialog cetak browser (atau pilih <em>Save as PDF</em>) untuk hasil terbaik.
          </p>
        </Modal>
      )}

      {/* Area khusus cetak (tersembunyi di layar, tampil penuh A4 landscape saat window.print) */}
      {previewDetail && previewDetail.bisa_dicetak && previewDetail.status_efektif !== 'dicabut' && (
        <div className="sertifikat-print-area" aria-hidden="true">
          <LembarSertifikat detail={previewDetail} qrDataUrl={qrDataUrl} />
        </div>
      )}
    </>
  );
}
