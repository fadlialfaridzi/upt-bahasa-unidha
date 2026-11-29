import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { toast } from 'react-toastify';
import api from '../../../services/api.js';
import Icon from '../../../components/ui/Icon.jsx';
import Modal from '../../../components/ui/Modal.jsx';
import { EmptyState, PageHeader } from '../../../components/dashboard/Widgets.jsx';

const STATUS_SESI = {
  terbuka: { label: 'Pendaftaran dibuka', badge: 'badge-muted' },
  menunggu_override: { label: 'Menunggu override', badge: 'badge-warning' },
  ujian_dibuka: { label: 'Ujian dibuka', badge: 'badge-accent' },
  dijadwalkan: { label: 'Terjadwal', badge: 'badge-accent' },
  selesai: { label: 'Selesai', badge: 'badge-success' },
  dibatalkan: { label: 'Dibatalkan', badge: 'badge-danger' },
};

const STATUS_PENDAFTARAN = {
  terverifikasi: { label: 'Terverifikasi', badge: 'badge-success' },
  menunggu_pembayaran: { label: 'Menunggu bayar', badge: 'badge-warning' },
  dibatalkan: { label: 'Dibatalkan', badge: 'badge-danger' },
};

const STATUS_KEHADIRAN = {
  hadir: { label: 'Hadir', badge: 'badge-success' },
  izin: { label: 'Izin', badge: 'badge-warning' },
  sakit: { label: 'Sakit', badge: 'badge-accent' },
  alpha: { label: 'Alpa', badge: 'badge-danger' },
  alpa: { label: 'Alpa', badge: 'badge-danger' },
};

const FILTER_TABS = [
  { key: 'semua', label: 'Semua' },
  { key: 'eligible', label: 'Eligible' },
  { key: 'sudah_terbit', label: 'Sudah terbit' },
  { key: 'belum_eligible', label: 'Belum eligible' },
];

const formatAngka = (val) => (val === null || val === undefined ? '—' : String(val).replace('.', ','));

const formatTanggal = (value) => {
  if (!value) return 'Belum ditentukan';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return 'Belum ditentukan';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(d);
};

const formatJam = (value) => {
  if (!value) return '-';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value).slice(0, 5);
  return d.toISOString().slice(11, 16);
};

const ekstrakNamaFilePdf = (headers, fallback) => {
  const disp = headers?.['content-disposition'] || headers?.['Content-Disposition'] || '';
  const match = disp.match(/filename="?([^";\n]+)"?/i);
  return match?.[1] ? match[1].trim() : fallback;
};

const bacaPesanErrorBlob = async (err, fallback) => {
  const data = err?.response?.data;
  if (data instanceof Blob) {
    try {
      const text = await data.text();
      const parsed = JSON.parse(text);
      if (parsed?.message) return parsed.message;
    } catch {
      // Abaikan jika bukan JSON
    }
  }
  return err?.response?.data?.message || fallback;
};

function AdminSertifikatSesiPage() {
  const { id } = useParams();
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [cari, setCari] = useState('');
  const [filterTab, setFilterTab] = useState('semua');
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [confirmTargets, setConfirmTargets] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [previewState, setPreviewState] = useState(null);
  const [downloadingId, setDownloadingId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await api.get(`/sertifikat/admin/toefl/sesi/${id}`);
      setDetail(res.data?.data ?? null);
      setSelectedIds(new Set());
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'Gagal memuat detail penerbitan sertifikat sesi TOEFL.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  // Bersihkan object URL PDF saat preview ditutup atau komponen unmount
  useEffect(() => {
    const activeUrl = previewState?.blobUrl;
    return () => {
      if (activeUrl) URL.revokeObjectURL(activeUrl);
    };
  }, [previewState?.blobUrl]);

  const tutupPreviewPdf = () => {
    setPreviewState(null);
  };

  const handleLihatPdf = async (peserta) => {
    if (!peserta?.sertifikat_terbit || !peserta?.id_sertifikat) return;
    setPreviewState({ peserta, loading: true, error: '', blobUrl: null });
    try {
      const res = await api.get(`/sertifikat/admin/${peserta.id_sertifikat}/pdf`, {
        responseType: 'blob',
      });
      const blob = new Blob([res.data], { type: 'application/pdf' });
      const blobUrl = URL.createObjectURL(blob);
      setPreviewState({ peserta, loading: false, error: '', blobUrl });
    } catch (err) {
      const msg = await bacaPesanErrorBlob(err, 'Gagal memuat preview PDF sertifikat.');
      setPreviewState({ peserta, loading: false, error: msg, blobUrl: null });
      toast.error(msg);
    }
  };

  const handleDownloadPdf = async (peserta) => {
    if (!peserta?.sertifikat_terbit || !peserta?.id_sertifikat || downloadingId === peserta.id_sertifikat) return;
    setDownloadingId(peserta.id_sertifikat);
    try {
      const res = await api.get(`/sertifikat/admin/${peserta.id_sertifikat}/pdf?download=1`, {
        responseType: 'blob',
      });
      const blob = new Blob([res.data], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const fallbackName = `Sertifikat-TOEFL-${String(peserta.no_sertifikat || peserta.id_sertifikat).replace(/[^a-zA-Z0-9]+/g, '-')}.pdf`;
      const filename = ekstrakNamaFilePdf(res.headers, fallbackName);

      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast.success(`File ${filename} berhasil diunduh`);
    } catch (err) {
      const msg = await bacaPesanErrorBlob(err, 'Gagal mengunduh file PDF sertifikat.');
      toast.error(msg);
    } finally {
      setDownloadingId(null);
    }
  };

  const semuaPeserta = useMemo(() => detail?.peserta || [], [detail]);
  const eligiblePeserta = useMemo(() => semuaPeserta.filter((p) => p.eligible), [semuaPeserta]);

  const pesertaTampil = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return semuaPeserta.filter((p) => {
      if (q) {
        const cocokNama = (p.nama_lengkap || '').toLowerCase().includes(q);
        const cocokNim = (p.nim || '').toLowerCase().includes(q);
        const cocokNo = (p.no_sertifikat || '').toLowerCase().includes(q);
        if (!cocokNama && !cocokNim && !cocokNo) return false;
      }
      if (filterTab === 'eligible') return p.eligible;
      if (filterTab === 'sudah_terbit') return p.sertifikat_terbit;
      if (filterTab === 'belum_eligible') return !p.sertifikat_terbit && !p.eligible;
      return true;
    });
  }, [semuaPeserta, cari, filterTab]);

  const eligibleTampil = useMemo(() => pesertaTampil.filter((p) => p.eligible), [pesertaTampil]);
  const semuaEligibleTampilTerpilih = eligibleTampil.length > 0
    && eligibleTampil.every((p) => selectedIds.has(p.id_pendaftaran));

  const togglePilih = (peserta) => {
    if (!peserta.eligible || submitting) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(peserta.id_pendaftaran)) next.delete(peserta.id_pendaftaran);
      else next.add(peserta.id_pendaftaran);
      return next;
    });
  };

  const togglePilihSemuaTampil = () => {
    if (submitting || eligibleTampil.length === 0) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (semuaEligibleTampilTerpilih) {
        for (const p of eligibleTampil) next.delete(p.id_pendaftaran);
      } else {
        for (const p of eligibleTampil) next.add(p.id_pendaftaran);
      }
      return next;
    });
  };

  const bukaKonfirmasiIndividual = (peserta) => {
    if (!peserta.eligible || submitting) return;
    setConfirmTargets({ mode: 'individual', list: [peserta] });
  };

  const bukaKonfirmasiTerpilih = () => {
    if (submitting || selectedIds.size === 0) return;
    const list = eligiblePeserta.filter((p) => selectedIds.has(p.id_pendaftaran));
    if (list.length === 0) return;
    setConfirmTargets({ mode: list.length > 1 ? 'bulk' : 'individual', list });
  };

  const bukaKonfirmasiSemuaEligible = () => {
    if (submitting || eligiblePeserta.length === 0) return;
    setConfirmTargets({ mode: eligiblePeserta.length > 1 ? 'bulk' : 'individual', list: eligiblePeserta });
  };

  const eksekusiTerbitkan = async () => {
    if (!confirmTargets || confirmTargets.list.length === 0 || submitting) return;
    const pendaftaran_ids = confirmTargets.list.map((p) => p.id_pendaftaran);

    setSubmitting(true);
    try {
      const res = await api.post(`/sertifikat/admin/toefl/sesi/${id}/terbitkan`, { pendaftaran_ids });
      toast.success(res.data?.message || 'Sertifikat TOEFL berhasil diterbitkan');
      setConfirmTargets(null);
      setSelectedIds(new Set());
      if (res.data?.data) {
        setDetail(res.data.data);
      } else {
        await load();
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menerbitkan sertifikat TOEFL');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading && !detail) {
    return (
      <>
        <Link to="/dashboard/admin/sertifikat" className="back-link dash-back">
          <Icon name="arrowLeft" size={16} /> Kembali ke Daftar Sertifikat TOEFL
        </Link>
        <PageHeader eyebrow="TOEFL / Sertifikasi" title="Penerbitan Sertifikat Sesi TOEFL" />
        <p className="table-message">Memuat detail sesi dan peserta...</p>
      </>
    );
  }

  if (errorMsg || !detail) {
    return (
      <>
        <Link to="/dashboard/admin/sertifikat" className="back-link dash-back">
          <Icon name="arrowLeft" size={16} /> Kembali ke Daftar Sertifikat TOEFL
        </Link>
        <PageHeader eyebrow="TOEFL / Sertifikasi" title="Penerbitan Sertifikat Sesi TOEFL" />
        <div className="table-message" role="alert">
          <p>{errorMsg || 'Data sesi TOEFL tidak ditemukan.'}</p>
          <button type="button" className="btn btn-soft btn-sm" onClick={load}>
            <Icon name="refresh" size={15} /> Coba lagi
          </button>
        </div>
      </>
    );
  }

  const { sesi, ringkasan } = detail;
  const sesiMeta = STATUS_SESI[sesi.status] || { label: sesi.status, badge: 'badge-muted' };

  return (
    <>
      <Link to="/dashboard/admin/sertifikat" className="back-link dash-back">
        <Icon name="arrowLeft" size={16} /> Kembali ke Daftar Sertifikat TOEFL
      </Link>

      <PageHeader
        eyebrow="TOEFL / Penerbitan Sertifikat"
        title={sesi.nama_sesi}
        subtitle={`${formatTanggal(sesi.tanggal)} · ${formatJam(sesi.jam_mulai)}–${formatJam(sesi.jam_selesai)} WIB · ${sesi.ruang || 'Ruang belum ditentukan'}`}
        action={
          <div className="action-group" style={{ flexWrap: 'wrap' }}>
            <span className={`badge ${sesiMeta.badge}`}>{sesiMeta.label}</span>
            <Link
              to={`/dashboard/admin/toefl/sesi/${sesi.id_sesi}/nilai`}
              className="btn btn-outline btn-sm"
              style={{ textDecoration: 'none' }}
            >
              <Icon name="clipboard" size={15} /> Kelola Nilai
            </Link>
            <button type="button" className="btn btn-soft btn-sm" onClick={load} disabled={loading || submitting}>
              <Icon name="refresh" size={15} /> Muat ulang
            </button>
          </div>
        }
      />

      {!sesi.siap_terbit && (
        <div className="alert alert-danger" role="alert" style={{ marginBottom: 16 }}>
          <Icon name="alert" size={18} />
          <span>
            Sesi TOEFL masih berstatus <strong>{sesiMeta.label}</strong>. Sertifikat hanya dapat diterbitkan setelah sesi berstatus <strong>Selesai</strong>.
          </span>
        </div>
      )}

      <div
        className="summary-row"
        style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 12, marginBottom: 16 }}
      >
        <div className="summary-item">
          <strong>{ringkasan.total_peserta}</strong>
          <span>Total peserta ({ringkasan.peserta_hadir} hadir)</span>
        </div>
        <div className="summary-item">
          <strong>{ringkasan.peserta_eligible}</strong>
          <span>Eligible (siap terbit)</span>
        </div>
        <div className="summary-item">
          <strong>{ringkasan.sudah_terbit}</strong>
          <span>Sertifikat sudah terbit</span>
        </div>
        <div className="summary-item">
          <strong>{ringkasan.belum_eligible}</strong>
          <span>Belum eligible</span>
        </div>
      </div>

      <section className="panel" style={{ padding: 20 }}>
        <header className="panel-head" style={{ marginBottom: 14, alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h2 className="panel-title">Daftar Peserta &amp; Kelayakan Sertifikat</h2>
            <p className="panel-sub">
              Syarat penerbitan: sesi <strong>Selesai</strong>, pendaftaran <strong>Terverifikasi</strong>, kehadiran <strong>Hadir</strong>, seluruh nilai Raw/Converted &amp; Final Score lengkap, serta belum memiliki sertifikat.
            </p>
          </div>

          <div className="action-group" style={{ flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={bukaKonfirmasiTerpilih}
              disabled={submitting || selectedIds.size === 0 || !sesi.siap_terbit}
            >
              <Icon name="check" size={15} /> Terbitkan Terpilih ({selectedIds.size})
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={bukaKonfirmasiSemuaEligible}
              disabled={submitting || eligiblePeserta.length === 0 || !sesi.siap_terbit}
            >
              <Icon name="award" size={15} /> Terbitkan Semua Eligible ({eligiblePeserta.length})
            </button>
          </div>
        </header>

        <div className="panel-body">
          <div className="toolbar" style={{ marginBottom: 12 }}>
            <div className="input-wrap toolbar-search">
              <Icon name="search" size={18} className="input-icon" />
              <input
                className="input"
                placeholder="Cari nama, NIM, atau nomor sertifikat..."
                value={cari}
                onChange={(e) => setCari(e.target.value)}
                aria-label="Cari peserta sertifikat TOEFL"
              />
            </div>

            <div className="preset-group" role="tablist" aria-label="Filter kelayakan peserta">
              {FILTER_TABS.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={filterTab === tab.key}
                  className={`preset-btn${filterTab === tab.key ? ' active' : ''}`}
                  onClick={() => setFilterTab(tab.key)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {semuaPeserta.length === 0 ? (
            <EmptyState
              icon="users"
              title="Belum ada peserta pada sesi ini"
              text="Peserta yang mendaftar pada sesi TOEFL ini akan tampil di sini."
            />
          ) : pesertaTampil.length === 0 ? (
            <EmptyState
              icon="search"
              title="Tidak ada peserta yang cocok"
              text="Ubah kata kunci pencarian atau pilih tab filter lain."
            />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th style={{ width: 38 }}>
                      <input
                        type="checkbox"
                        checked={semuaEligibleTampilTerpilih}
                        onChange={togglePilihSemuaTampil}
                        disabled={submitting || eligibleTampil.length === 0}
                        aria-label="Pilih semua peserta eligible yang tampil"
                      />
                    </th>
                    <th>Peserta</th>
                    <th>Pendaftaran</th>
                    <th>Kehadiran</th>
                    <th className="nowrap">Listening<div className="cell-sub" style={{ fontWeight: 400 }}>Raw / Konv</div></th>
                    <th className="nowrap">Structure<div className="cell-sub" style={{ fontWeight: 400 }}>Raw / Konv</div></th>
                    <th className="nowrap">Reading<div className="cell-sub" style={{ fontWeight: 400 }}>Raw / Konv</div></th>
                    <th className="nowrap">Final Score</th>
                    <th>Eligibility</th>
                    <th>Status Sertifikat</th>
                    <th className="nowrap">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {pesertaTampil.map((p) => {
                    const daftarMeta = STATUS_PENDAFTARAN[p.status_pendaftaran] || { label: p.status_pendaftaran, badge: 'badge-muted' };
                    const hadirMeta = p.status_kehadiran
                      ? (STATUS_KEHADIRAN[p.status_kehadiran] || { label: p.status_kehadiran, badge: 'badge-muted' })
                      : { label: 'Belum tercatat', badge: 'badge-muted' };
                    const terpilih = selectedIds.has(p.id_pendaftaran);

                    return (
                      <tr key={p.id_pendaftaran}>
                        <td>
                          <input
                            type="checkbox"
                            checked={terpilih}
                            onChange={() => togglePilih(p)}
                            disabled={!p.eligible || submitting}
                            aria-label={`Pilih ${p.nama_lengkap} untuk diterbitkan sertifikat`}
                          />
                        </td>

                        <td>
                          <p className="cell-title">{p.nama_lengkap || '—'}</p>
                          <p className="cell-sub">
                            {[p.nim || `ID #${p.id_pendaftaran}`, p.program_studi].filter(Boolean).join(' · ')}
                          </p>
                        </td>

                        <td className="nowrap">
                          <span className={`badge ${daftarMeta.badge}`}>{daftarMeta.label}</span>
                        </td>

                        <td className="nowrap">
                          <span className={`badge ${hadirMeta.badge}`}>{hadirMeta.label}</span>
                        </td>

                        <td className="nowrap" style={{ fontVariantNumeric: 'tabular-nums' }}>
                          <p><strong>{formatAngka(p.raw_listening)}</strong></p>
                          <p className="cell-sub">Konv: {formatAngka(p.nilai_listening)}</p>
                        </td>

                        <td className="nowrap" style={{ fontVariantNumeric: 'tabular-nums' }}>
                          <p><strong>{formatAngka(p.raw_structure)}</strong></p>
                          <p className="cell-sub">Konv: {formatAngka(p.nilai_structure)}</p>
                        </td>

                        <td className="nowrap" style={{ fontVariantNumeric: 'tabular-nums' }}>
                          <p><strong>{formatAngka(p.raw_reading)}</strong></p>
                          <p className="cell-sub">Konv: {formatAngka(p.nilai_reading)}</p>
                        </td>

                        <td className="nowrap" style={{ fontVariantNumeric: 'tabular-nums' }}>
                          <strong style={{ fontSize: '1.02rem', color: 'var(--brand-900)' }}>
                            {formatAngka(p.skor_toefl)}
                          </strong>
                        </td>

                        <td style={{ minWidth: 170 }}>
                          {p.sertifikat_terbit ? (
                            <span className="badge badge-muted">Sudah terbit</span>
                          ) : p.eligible ? (
                            <span className="badge badge-success">Eligible</span>
                          ) : (
                            <div>
                              <span className="badge badge-warning">Belum eligible</span>
                              {p.alasan_tidak_eligible && (
                                <p className="cell-sub" style={{ marginTop: 4, color: '#92400e', lineHeight: 1.35 }}>
                                  {p.alasan_tidak_eligible}
                                </p>
                              )}
                            </div>
                          )}
                        </td>

                        <td style={{ minWidth: 200 }}>
                          {p.sertifikat_terbit && p.sertifikat ? (
                            <div>
                              <span className={`badge ${p.sertifikat.status === 'aktif' ? 'badge-success' : 'badge-danger'}`}>
                                {p.sertifikat.status === 'aktif' ? 'Aktif' : 'Dicabut'}
                              </span>
                              <p className="cell-title" style={{ marginTop: 4, fontSize: '0.8rem', fontFamily: 'monospace' }}>
                                {p.sertifikat.no_sertifikat}
                              </p>
                              <p className="cell-sub">
                                Terbit: {formatTanggal(p.sertifikat.tanggal_terbit)} · s.d. {formatTanggal(p.sertifikat.berlaku_sampai)}
                              </p>
                            </div>
                          ) : (
                            <span className="cell-sub">Belum diterbitkan</span>
                          )}
                        </td>

                        <td className="nowrap">
                          {p.sertifikat_terbit && p.id_sertifikat ? (
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                className="btn btn-soft btn-sm"
                                onClick={() => handleLihatPdf(p)}
                                disabled={submitting}
                                title={`Lihat preview PDF sertifikat ${p.nama_lengkap}`}
                              >
                                <Icon name="eye" size={14} /> Lihat PDF
                              </button>
                              <button
                                type="button"
                                className="btn btn-outline btn-sm"
                                onClick={() => handleDownloadPdf(p)}
                                disabled={submitting || downloadingId === p.id_sertifikat}
                                title={`Unduh file PDF sertifikat ${p.nama_lengkap}`}
                              >
                                <Icon name="download" size={14} />
                                {downloadingId === p.id_sertifikat ? 'Mengunduh...' : 'Download PDF'}
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => bukaKonfirmasiIndividual(p)}
                              disabled={!p.eligible || submitting}
                              title={p.eligible ? `Terbitkan sertifikat untuk ${p.nama_lengkap}` : p.alasan_tidak_eligible || 'Peserta belum memenuhi syarat'}
                            >
                              <Icon name="award" size={14} /> Terbitkan
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {confirmTargets && (
        <Modal
          title={
            confirmTargets.list.length === 1
              ? 'Konfirmasi Penerbitan Sertifikat'
              : `Konfirmasi Penerbitan ${confirmTargets.list.length} Sertifikat`
          }
          subtitle={`Sesi: ${sesi.nama_sesi}`}
          onClose={() => !submitting && setConfirmTargets(null)}
          busy={submitting}
          size="md"
          footer={
            <>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setConfirmTargets(null)}
                disabled={submitting}
              >
                Batal
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={eksekusiTerbitkan}
                disabled={submitting}
              >
                <Icon name="award" size={15} />
                {submitting
                  ? 'Menerbitkan...'
                  : confirmTargets.list.length === 1
                    ? 'Ya, Terbitkan Sertifikat'
                    : `Ya, Terbitkan (${confirmTargets.list.length})`}
              </button>
            </>
          }
        >
          <p style={{ marginTop: 0, marginBottom: 12, fontSize: '0.9rem' }}>
            Sistem akan membuat nomor sertifikat resmi unik, kode verifikasi QR 64-karakter, dan masa berlaku <strong>2 tahun</strong> sejak hari ini. Setelah sertifikat diterbitkan, nilai TOEFL peserta terkait akan terkunci.
          </p>

          <div
            style={{
              maxHeight: 220,
              overflowY: 'auto',
              border: '1px solid var(--line)',
              borderRadius: 8,
              padding: '8px 12px',
              background: 'var(--bg-soft, #f8fafc)',
            }}
          >
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
              {confirmTargets.list.map((p) => (
                <li
                  key={p.id_pendaftaran}
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.86rem' }}
                >
                  <span>
                    <strong>{p.nama_lengkap}</strong>
                    {p.nim && <span style={{ color: 'var(--muted)' }}> ({p.nim})</span>}
                  </span>
                  <span className="badge badge-success">Final Score: {formatAngka(p.skor_toefl)}</span>
                </li>
              ))}
            </ul>
          </div>
        </Modal>
      )}

      {previewState && (
        <Modal
          title="Preview Sertifikat TOEFL (PDF)"
          subtitle={`${previewState.peserta?.nama_lengkap || ''} · ${previewState.peserta?.no_sertifikat || ''}`}
          onClose={tutupPreviewPdf}
          size="xl"
          footer={
            <>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={tutupPreviewPdf}
              >
                Tutup
              </button>
              {previewState.blobUrl && (
                <a
                  href={previewState.blobUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-soft btn-sm"
                  style={{ textDecoration: 'none' }}
                >
                  <Icon name="eye" size={14} /> Buka di Tab Baru
                </a>
              )}
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => handleDownloadPdf(previewState.peserta)}
                disabled={previewState.loading || downloadingId === previewState.peserta?.id_sertifikat}
              >
                <Icon name="download" size={14} />
                {downloadingId === previewState.peserta?.id_sertifikat ? 'Mengunduh...' : 'Download PDF'}
              </button>
            </>
          }
        >
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 10,
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 12,
              padding: '8px 12px',
              borderRadius: 8,
              background: 'var(--bg-soft, #f8fafc)',
              border: '1px solid var(--line)',
              fontSize: '0.84rem',
            }}
          >
            <span>
              <strong>Final Score:</strong> {formatAngka(previewState.peserta?.skor_toefl)}
              {' · '}
              <strong>Terbit:</strong> {formatTanggal(previewState.peserta?.sertifikat?.tanggal_terbit)}
              {' · '}
              <strong>Berlaku s.d.:</strong> {formatTanggal(previewState.peserta?.sertifikat?.berlaku_sampai)}
            </span>
            <span className={`badge ${previewState.peserta?.sertifikat?.status === 'aktif' ? 'badge-success' : 'badge-danger'}`}>
              {previewState.peserta?.sertifikat?.status === 'aktif' ? 'Aktif' : 'Dicabut'}
            </span>
          </div>

          {previewState.loading ? (
            <p className="table-message" style={{ minHeight: 360, display: 'grid', placeItems: 'center' }}>
              Menghasilkan preview PDF sertifikat...
            </p>
          ) : previewState.error ? (
            <div className="alert alert-danger" role="alert" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <Icon name="alert" size={18} />
                <span>{previewState.error}</span>
              </span>
              <button type="button" className="btn btn-soft btn-sm" onClick={() => handleLihatPdf(previewState.peserta)}>
                <Icon name="refresh" size={15} /> Coba lagi
              </button>
            </div>
          ) : (
            <iframe
              src={previewState.blobUrl}
              title={`Preview Sertifikat ${previewState.peserta?.no_sertifikat || ''}`}
              style={{
                width: '100%',
                height: '72vh',
                minHeight: 520,
                border: '1px solid var(--line)',
                borderRadius: 8,
                background: '#eef2f6',
              }}
            />
          )}
        </Modal>
      )}
    </>
  );
}

export default AdminSertifikatSesiPage;
