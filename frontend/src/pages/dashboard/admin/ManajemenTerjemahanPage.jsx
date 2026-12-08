/**
 * #62 / #66 / #35 — Manajemen Penerjemahan (Workspace Staf / Admin UPT)
 *
 * Tab 1 · Pesanan Baru       — unduh dok mentah, input biaya final → terbitkan tagihan
 * Tab 2 · Verifikasi Bayar   — tinjau bukti bayar & putuskan via /api/pembayaran/:id/verifikasi (#66)
 * Tab 3 · Alokasi Dosen      — distribusi job order 1:1 ke Dosen (pengajar) aktif dengan jadwal gabungan & rekomendasi (#35)
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'react-toastify';
import api from '../../../services/api.js';
import Icon from '../../../components/ui/Icon.jsx';
import Modal from '../../../components/ui/Modal.jsx';
import Pagination from '../../../components/ui/Pagination.jsx';
import {
  EmptyState, PageHeader, Panel, StatGrid,
} from '../../../components/dashboard/Widgets.jsx';
import {
  formatDurasiTerjemahan,
  resolveKategoriTerjemahan,
} from '../../../utils/terjemahanAturan.js';

/* ─── HELPERS ─────────────────────────────────────────────────────────────── */
const rupiah = (n) => (n == null
  ? 'Belum ditentukan'
  : new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(n)));

const tgl = (iso) => (iso
  ? new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso))
  : '—');

const tglWaktu = (iso) => (iso
  ? `${new Intl.DateTimeFormat('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'Asia/Jakarta',
    }).format(new Date(iso))} WIB`
  : '—');

const todayIso = () => {
  const nowWib = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return nowWib.toISOString().slice(0, 10);
};

const STATUS_CFG = {
  menunggu_pengecekan: { label: 'Menunggu Pengecekan', cls: 'badge-warning' },
  menunggu_pembayaran: { label: 'Tagihan Terbit', cls: 'badge-accent' },
  menunggu_verifikasi: { label: 'Bukti Bayar Masuk', cls: 'badge-warning' },
  terverifikasi:       { label: 'Siap Dialokasikan', cls: 'badge-success' },
  dialokasikan:        { label: 'Dialokasikan', cls: 'badge-accent' },
  dikerjakan:          { label: 'Sedang Diproses', cls: 'badge-accent' },
  revisi:              { label: 'Revisi Diajukan', cls: 'badge-warning' },
  selesai:             { label: 'Selesai', cls: 'badge-success' },
  dibatalkan:          { label: 'Dibatalkan', cls: 'badge-danger' },
};

const SUMBER_JADWAL_META = {
  kegiatan_dosen:  { label: 'Kegiatan Dosen', badge: 'badge-warning' },
  pertemuan_kelas: { label: 'Mengajar Pelatihan', badge: 'badge-accent' },
  job_order:       { label: 'Job Order Terjemahan', badge: 'badge-success' },
};

function Badge({ status }) {
  const c = STATUS_CFG[status] || { label: status, cls: 'badge-muted' };
  return <span className={`badge ${c.cls}`} style={{ fontSize: '0.72rem' }}>{c.label}</span>;
}

function RowKV({ label, value }) {
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
      <span style={{ color: 'var(--muted)', fontSize: '0.79rem', minWidth: 130, flexShrink: 0 }}>{label}</span>
      <span style={{ fontSize: '0.82rem', fontWeight: 500, color: 'var(--ink)' }}>{value}</span>
    </div>
  );
}

async function downloadAuthFile(url, fallbackName) {
  const res = await api.get(url, { responseType: 'blob' });
  const disposition = res.headers['content-disposition'] || '';
  const fileName = disposition.match(/filename="?([^";]+)"?/i)?.[1] || fallbackName;
  const blobUrl = URL.createObjectURL(res.data);
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
}

async function openAuthBlobTab(url) {
  const res = await api.get(url, { responseType: 'blob' });
  const blobUrl = URL.createObjectURL(res.data);
  window.open(blobUrl, '_blank', 'noopener,noreferrer');
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
}

/* ─── TAB BAR ─────────────────────────────────────────────────────────────── */
function TabBar({ tabs, active, onChange }) {
  return (
    <div style={{ display: 'flex', gap: 2, borderBottom: '2px solid var(--line)', marginBottom: 20, flexWrap: 'wrap' }}>
      {tabs.map((t) => (
        <button key={t.id} type="button" onClick={() => onChange(t.id)} style={{
          padding: '8px 16px', border: 'none', background: 'none', cursor: 'pointer',
          fontWeight: active === t.id ? 700 : 400,
          color: active === t.id ? 'var(--brand-800)' : 'var(--muted)',
          borderBottom: active === t.id ? '2px solid var(--brand-800)' : '2px solid transparent',
          marginBottom: -2, fontSize: '0.86rem', display: 'flex', alignItems: 'center', gap: 6,
        }}>
          {t.icon && <Icon name={t.icon} size={14} />}
          {t.label}
          {t.count != null && (
            <span style={{
              background: active === t.id ? 'var(--brand-800)' : 'var(--line)',
              color: active === t.id ? '#fff' : 'var(--muted)',
              borderRadius: 99, fontSize: '0.68rem', padding: '1px 7px', fontWeight: 700,
            }}>{t.count}</span>
          )}
        </button>
      ))}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   TAB 1 — PESANAN BARU
   Staf unduh dokumen mentah → input Total Biaya Final → terbitkan tagihan
   ═══════════════════════════════════════════════════════════════════════════*/
function TabPesananBaru({ pesanan, onRefresh, isFiltered = false, onResetFilter }) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [selected, setSelected] = useState(null);
  const [biaya, setBiaya] = useState('');
  const [batasBayar, setBatasBayar] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [downloadingId, setDownloadingId] = useState(null);
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejecting, setRejecting] = useState(false);

  const list = pesanan.filter((p) => p.status === 'menunggu_pengecekan');
  const totalPages = Math.max(1, Math.ceil(list.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageList = list.slice((safePage - 1) * pageSize, safePage * pageSize);

  const buka = (p) => {
    setSelected(p);
    setBiaya(p.estimasi_biaya != null ? String(Math.round(Number(p.estimasi_biaya))) : '');
    setBatasBayar('');
    setConfirm(false);
  };
  const tutup = () => {
    if (loading) return;
    setSelected(null);
    setBiaya('');
    setBatasBayar('');
    setConfirm(false);
  };

  const handleUnduh = async (p) => {
    setDownloadingId(p.id_pesanan);
    try {
      await downloadAuthFile(
        `/terjemahan/admin/pesanan/${p.id_pesanan}/dokumen`,
        p.nama_file_asli || `dokumen-pesanan-${p.id_pesanan}`,
      );
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal mengunduh dokumen sumber.');
    } finally {
      setDownloadingId(null);
    }
  };

  const handleTerbitkan = async () => {
    const nominal = Number(biaya);
    if (!Number.isFinite(nominal) || nominal <= 0) {
      toast.error('Total biaya final harus berupa angka lebih dari 0.');
      return;
    }
    if (!confirm) {
      setConfirm(true);
      return;
    }
    setLoading(true);
    try {
      const payload = { total_tagihan: nominal };
      if (batasBayar) payload.batas_bayar = batasBayar;
      const res = await api.post(`/terjemahan/admin/pesanan/${selected.id_pesanan}/tagihan`, payload);
      toast.success(res.data?.message || 'Tagihan berhasil diterbitkan!');
      setSelected(null);
      setBiaya('');
      setBatasBayar('');
      setConfirm(false);
      await onRefresh();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menerbitkan tagihan.');
    } finally {
      setLoading(false);
    }
  };

  const handleTolak = async () => {
    if (!rejectTarget) return;
    setRejecting(true);
    try {
      const response = await api.post(`/terjemahan/admin/pesanan/${rejectTarget.id_pesanan}/tolak`, {
        alasan: rejectReason.trim() || undefined,
      });
      toast.success(response.data?.message || 'Dokumen pesanan berhasil ditolak.');
      setRejectTarget(null);
      setRejectReason('');
      await onRefresh();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menolak dokumen pesanan.');
    } finally {
      setRejecting(false);
    }
  };

  if (list.length === 0) {
    if (isFiltered) {
      return (
        <EmptyState
          icon="search"
          title="Tidak ada pesanan yang cocok"
          text="Coba ubah kata kunci pencarian atau reset filter yang aktif."
          action={onResetFilter ? <button type="button" className="btn btn-soft btn-sm" onClick={onResetFilter}>Reset filter</button> : null}
        />
      );
    }
    return (
      <EmptyState
        icon="file"
        title="Tidak ada pesanan baru"
        text="Pesanan baru akan muncul di sini saat pemohon mengajukan dokumen."
      />
    );
  }

  return (
    <div>
      <div className="table-wrap table-wrap-flush-x" role="region" aria-label="Daftar pesanan baru penerjemahan" tabIndex={0}>
        <table className="table">
          <thead>
            <tr>
              <th style={{ width: '25%' }}>Dokumen &amp; Bahasa</th>
              <th style={{ width: '20%' }}>Pemohon</th>
              <th style={{ width: '21%' }}>Diajukan &amp; Estimasi</th>
              <th style={{ width: '14%' }}>Status</th>
              <th className="actions" style={{ width: '20%', textAlign: 'right' }}>Aksi</th>
            </tr>
          </thead>
          <tbody>
            {pageList.map((p) => (
              <tr key={p.id_pesanan}>
                <td style={{ verticalAlign: 'middle' }}>
                  <p className="cell-title">{p.tarif_penerjemahan?.jenis_dokumen || 'Dokumen penerjemahan'}</p>
                  <p className="cell-sub">{p.tarif_penerjemahan?.bahasa_asal} → {p.tarif_penerjemahan?.bahasa_tujuan}</p>
                </td>
                <td style={{ verticalAlign: 'middle' }}>
                  <p style={{ fontWeight: 500 }}>{p.pemohon?.nama_lengkap || '—'}</p>
                  <p className="cell-sub">{p.pemohon?.nim ?? p.pemohon?.email ?? '—'}</p>
                </td>
                <td className="nowrap" style={{ verticalAlign: 'middle' }}>
                  <p><strong>{rupiah(p.estimasi_biaya)}</strong></p>
                  <p className="cell-sub">{tgl(p.tanggal_ajuan)} · {p.jumlah_halaman ?? '—'} lbr · {formatDurasiTerjemahan(p.estimasi_hari)}</p>
                </td>
                <td className="nowrap" style={{ verticalAlign: 'middle' }}>
                  <Badge status={p.status} />
                </td>
                <td className="actions nowrap" style={{ verticalAlign: 'middle', textAlign: 'right' }}>
                  <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'flex-end', gap: 6, flexWrap: 'nowrap' }}>
                    <button
                      type="button"
                      className="btn btn-soft btn-sm"
                      disabled={!p.ada_dokumen_asli || downloadingId === p.id_pesanan}
                      onClick={() => handleUnduh(p)}
                      title="Unduh dokumen pemohon"
                    >
                      <Icon name="download" size={14} />
                      {downloadingId === p.id_pesanan ? '...' : 'Dokumen'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => buka(p)}
                      title="Input biaya final & terbitkan tagihan"
                    >
                      <Icon name="wallet" size={14} /> Terbitkan
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      style={{ color: 'var(--danger)', borderColor: '#fecaca' }}
                      onClick={() => { setRejectTarget(p); setRejectReason(''); }}
                      aria-haspopup="dialog"
                      aria-label={`Tolak dokumen ${p.tarif_penerjemahan?.jenis_dokumen || ''}`}
                      title="Tolak dokumen pesanan"
                    >
                      Tolak
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ margin: '0 -22px -22px' }}>
        <Pagination
          total={list.length}
          page={safePage}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
        />
      </div>

      {selected && (
        <Modal
          title="Terbitkan Tagihan Penerjemahan"
          subtitle={`${selected.tarif_penerjemahan?.jenis_dokumen || 'Dokumen penerjemahan'} — ${selected.pemohon?.nama_lengkap || ''}`}
          onClose={tutup}
          busy={loading}
          size="md"
          footer={(
            <>
              <button type="button" className="btn btn-outline" onClick={tutup} disabled={loading}>Batal</button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleTerbitkan}
                disabled={loading || !biaya || Number(biaya) <= 0}
              >
                {loading ? 'Memproses...' : confirm ? 'Ya, Terbitkan Tagihan' : 'Terbitkan Tagihan'}
              </button>
            </>
          )}
        >
          <div style={{ background: 'var(--bg)', borderRadius: 8, padding: '10px 14px', marginBottom: 16, display: 'grid', gap: 6 }}>
            <RowKV label="Jenis Dokumen" value={selected.tarif_penerjemahan?.jenis_dokumen} />
            <RowKV label="Bahasa" value={`${selected.tarif_penerjemahan?.bahasa_asal} → ${selected.tarif_penerjemahan?.bahasa_tujuan}`} />
            <RowKV label="Halaman" value={`${selected.jumlah_halaman ?? '—'} hal.`} />
            <RowKV label="Estimasi Sistem" value={rupiah(selected.estimasi_biaya)} />
          </div>

          <div className="field" style={{ marginBottom: 12 }}>
            <label htmlFor="total-tagihan-terjemahan" className="field-label">
              Total Biaya Final (Rp) *
            </label>
            <input
              id="total-tagihan-terjemahan"
              type="number"
              min="1"
              className="input input-plain"
              value={biaya}
              onChange={(e) => { setBiaya(e.target.value); setConfirm(false); }}
              placeholder="Masukkan total biaya setelah pemeriksaan dokumen"
              disabled={loading}
            />
            <p className="field-hint">Nilai default mengikuti estimasi sistem dan dapat disesuaikan.</p>
          </div>

          <div className="field" style={{ marginBottom: 12 }}>
            <label htmlFor="batas-bayar-terjemahan" className="field-label">
              Batas Bayar (opsional)
            </label>
            <input
              id="batas-bayar-terjemahan"
              type="date"
              min={todayIso()}
              className="input input-plain"
              value={batasBayar}
              onChange={(e) => { setBatasBayar(e.target.value); setConfirm(false); }}
              disabled={loading}
            />
            <p className="field-hint">Kosongkan untuk batas bayar otomatis 7 hari dari hari ini.</p>
          </div>

          {confirm && (
            <div className="notice notice-warning">
              <Icon name="alert" size={18} />
              <p>
                Konfirmasi: Tagihan sebesar <strong>{rupiah(Number(biaya))}</strong> akan diterbitkan untuk pemohon. Lanjutkan?
              </p>
            </div>
          )}
        </Modal>
      )}

      {rejectTarget && (
        <Modal
          title="Tolak dokumen pesanan?"
          subtitle={`${rejectTarget.tarif_penerjemahan?.jenis_dokumen || 'Dokumen penerjemahan'} · ${rejectTarget.pemohon?.nama_lengkap || 'Pemohon'}`}
          onClose={() => {
            if (!rejecting) {
              setRejectTarget(null);
              setRejectReason('');
            }
          }}
          busy={rejecting}
          size="md"
          footer={(
            <>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => { setRejectTarget(null); setRejectReason(''); }}
                disabled={rejecting}
              >
                Batal
              </button>
              <button type="button" className="btn btn-danger" onClick={handleTolak} disabled={rejecting}>
                {rejecting ? 'Memproses...' : 'Tolak Dokumen'}
              </button>
            </>
          )}
        >
          <p>Pesanan akan dibatalkan dan pemohon akan menerima notifikasi. Alasan penolakan bersifat opsional.</p>
          <div className="field">
            <label htmlFor="alasan-tolak-dokumen-terjemahan" className="field-label">Alasan penolakan (opsional)</label>
            <textarea
              id="alasan-tolak-dokumen-terjemahan"
              className="input input-plain"
              value={rejectReason}
              onChange={(event) => setRejectReason(event.target.value)}
              maxLength={150}
              rows={3}
              placeholder="Contoh: Dokumen buram atau halaman belum lengkap."
              disabled={rejecting}
            />
            <p className="field-hint">{rejectReason.length} / 150 karakter</p>
          </div>
        </Modal>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   TAB 2 — VERIFIKASI PEMBAYARAN (#66)
   Tinjau bukti & putuskan via /api/pembayaran/:id/verifikasi
   ═══════════════════════════════════════════════════════════════════════════*/
function TabVerifikasiBayar({ pesanan, onRefresh }) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [loadingId, setLoadingId] = useState(null);
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectReason, setRejectReason] = useState('');

  const list = pesanan.filter((p) => p.status === 'menunggu_verifikasi');
  const totalPages = Math.max(1, Math.ceil(list.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageList = list.slice((safePage - 1) * pageSize, safePage * pageSize);

  const lihatBukti = async (idPembayaran) => {
    try {
      await openAuthBlobTab(`/pembayaran/${idPembayaran}/bukti`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal membuka berkas bukti pembayaran.');
    }
  };

  const setujui = async (p) => {
    const idPembayaran = p.pembayaran_terakhir?.id_pembayaran;
    if (!idPembayaran) {
      toast.error('Data pembayaran untuk pesanan ini tidak ditemukan.');
      return;
    }
    setLoadingId(`terima-${p.id_pesanan}`);
    try {
      const res = await api.post(`/pembayaran/${idPembayaran}/verifikasi`, { keputusan: 'terima' });
      toast.success(res.data?.message || 'Pembayaran diverifikasi, pesanan siap dialokasikan.');
      await onRefresh();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal memverifikasi pembayaran.');
    } finally {
      setLoadingId(null);
    }
  };

  const kirimPenolakan = async (e) => {
    e?.preventDefault();
    if (!rejectTarget) return;
    const catatan = rejectReason.trim();
    if (catatan.length < 5) {
      toast.error('Alasan penolakan minimal 5 karakter.');
      return;
    }
    if (catatan.length > 200) {
      toast.error('Alasan penolakan maksimal 200 karakter.');
      return;
    }
    const idPembayaran = rejectTarget.pembayaran_terakhir?.id_pembayaran;
    if (!idPembayaran) {
      toast.error('Data pembayaran tidak ditemukan.');
      return;
    }
    setLoadingId(`tolak-${rejectTarget.id_pesanan}`);
    try {
      const res = await api.post(`/pembayaran/${idPembayaran}/verifikasi`, {
        keputusan: 'tolak',
        catatan,
      });
      toast.success(res.data?.message || 'Pembayaran ditolak, pemohon diminta mengunggah ulang.');
      setRejectTarget(null);
      setRejectReason('');
      await onRefresh();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menolak pembayaran.');
    } finally {
      setLoadingId(null);
    }
  };

  if (list.length === 0) {
    return (
      <EmptyState
        icon="wallet"
        title="Tidak ada bukti bayar masuk"
        text="Pesanan yang sudah mengunggah bukti bayar akan tampil di sini."
      />
    );
  }

  return (
    <div>
      <div className="table-wrap table-wrap-flush-x" role="region" aria-label="Daftar verifikasi pembayaran penerjemahan" tabIndex={0}>
        <table className="table">
          <thead>
            <tr>
              <th>Pesanan / Dokumen</th>
              <th>Pemohon</th>
              <th>Bahasa</th>
              <th>Total Tagihan</th>
              <th>Tanggal Unggah</th>
              <th>Status</th>
              <th className="actions">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {pageList.map((p) => {
              const bayar = p.pembayaran_terakhir;
              const busy = loadingId === `terima-${p.id_pesanan}` || loadingId === `tolak-${p.id_pesanan}`;
              return (
                <tr key={p.id_pesanan}>
                  <td>
                    <p className="cell-title">{p.tarif_penerjemahan?.jenis_dokumen || 'Dokumen penerjemahan'}</p>
                    <p className="cell-sub">{p.tarif_penerjemahan?.jenis_dokumen}</p>
                    <p className="cell-sub">{p.tagihan?.kode_tagihan || 'Tagihan'}</p>
                  </td>
                  <td>
                    <p>{p.pemohon?.nama_lengkap || '—'}</p>
                    <p className="cell-sub">{p.pemohon?.nim ?? p.pemohon?.email ?? '—'}</p>
                  </td>
                  <td className="nowrap">{p.tarif_penerjemahan?.bahasa_asal} → {p.tarif_penerjemahan?.bahasa_tujuan}</td>
                  <td>{rupiah(p.tagihan?.total_tagihan)}</td>
                  <td>{tgl(bayar?.tanggal_unggah)}</td>
                  <td><Badge status={p.status} /></td>
                  <td className="actions">
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn btn-soft btn-sm"
                        disabled={!bayar?.id_pembayaran || busy}
                        onClick={() => lihatBukti(bayar.id_pembayaran)}
                      >
                        <Icon name="eye" size={14} /> Bukti
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={!bayar?.id_pembayaran || busy}
                        onClick={() => setujui(p)}
                      >
                        {loadingId === `terima-${p.id_pesanan}` ? 'Memproses...' : 'Setujui'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-soft btn-sm"
                        style={{ color: '#dc2626' }}
                        disabled={!bayar?.id_pembayaran || busy}
                        onClick={() => { setRejectTarget(p); setRejectReason(''); }}
                      >
                        Tolak
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div style={{ margin: '14px -22px -22px' }}>
        <Pagination
          total={list.length}
          page={safePage}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
        />
      </div>

      {rejectTarget && (
        <Modal
          title="Tolak Bukti Pembayaran"
          subtitle={`${rejectTarget.tarif_penerjemahan?.jenis_dokumen || 'Dokumen penerjemahan'} · ${rejectTarget.tagihan?.kode_tagihan || ''}`}
          onClose={() => !loadingId && setRejectTarget(null)}
          busy={Boolean(loadingId)}
          size="md"
          footer={(
            <>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => setRejectTarget(null)}
                disabled={Boolean(loadingId)}
              >
                Batal
              </button>
              <button
                type="submit"
                form="reject-terjemahan-payment-form"
                className="btn btn-danger"
                disabled={Boolean(loadingId) || rejectReason.trim().length < 5 || rejectReason.trim().length > 200}
              >
                {loadingId ? 'Memproses...' : 'Tolak Pembayaran'}
              </button>
            </>
          )}
        >
          <form id="reject-terjemahan-payment-form" onSubmit={kirimPenolakan} className="form-grid">
            <div className="field field-full">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label htmlFor="alasan-tolak-bayar" className="field-label">Alasan penolakan *</label>
                <span className="field-hint">{rejectReason.trim().length} / 200 karakter</span>
              </div>
              <textarea
                id="alasan-tolak-bayar"
                className="input input-plain"
                rows={3}
                maxLength={200}
                placeholder="Contoh: Nominal pada bukti setor tidak sesuai tagihan atau foto buram."
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                disabled={Boolean(loadingId)}
                autoFocus
              />
              <p className="field-hint">Minimal 5 karakter. Pesanan akan dikembalikan ke status menunggu pembayaran.</p>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   TAB 3 — ALOKASI DOSEN (#35, relasi 1:1 + jadwal gabungan + rekomendasi)
   ═══════════════════════════════════════════════════════════════════════════*/
function TabAlokasi({ pesanan, onRefresh, isFiltered = false, onResetFilter }) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [detailTargetId, setDetailTargetId] = useState(null);
  const [pilihan, setPilihan] = useState({});
  const [tenggatMap, setTenggatMap] = useState({});
  const [loadingId, setLoadingId] = useState(null);
  const [jadwalCache, setJadwalCache] = useState({});
  const [cacheVersion, setCacheVersion] = useState(0);
  const [jadwalModal, setJadwalModal] = useState(null);
  const requestedRangesRef = useRef(new Set());
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const list = useMemo(
    () => pesanan.filter((p) => p.status === 'terverifikasi'),
    [pesanan],
  );
  const totalPages = Math.max(1, Math.ceil(list.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageList = list.slice((safePage - 1) * pageSize, safePage * pageSize);
  const startIso = todayIso();

  const isManualDeadline = useCallback((p) => (
    !p.aturan_waktu?.durasi
  ), []);

  const getEndIsoFor = useCallback((p) => {
    const manual = tenggatMap[p.id_pesanan];
    if (manual && manual >= startIso) return manual;
    return p.aturan_waktu?.tenggat_otomatis || p.aturan_waktu?.tenggat_maksimal || startIso;
  }, [startIso, tenggatMap]);

  const activeRangeKeys = useMemo(() => {
    const keys = new Set();
    for (const p of list) {
      keys.add(`${startIso}..${getEndIsoFor(p)}`);
    }
    return [...keys].sort().join('|');
  }, [list, startIso, getEndIsoFor]);

  // Muat daftar dosen & jadwal gabungan untuk setiap rentang tanggal yang aktif
  useEffect(() => {
    if (!activeRangeKeys) return;
    const keys = activeRangeKeys.split('|').filter(Boolean);

    for (const key of keys) {
      if (requestedRangesRef.current.has(key)) continue;
      requestedRangesRef.current.add(key);

      const [mulai, selesai] = key.split('..');
      setJadwalCache((prev) => ({
        ...prev,
        [key]: { loading: true, data: [], rentang: { tanggal_mulai: mulai, tanggal_selesai: selesai }, error: null },
      }));

      api.get('/terjemahan/admin/penerjemah', {
        params: { tanggal_mulai: mulai, tanggal_selesai: selesai },
      })
        .then((res) => {
          if (!mountedRef.current) return;
          setJadwalCache((prev) => ({
            ...prev,
            [key]: {
              loading: false,
              data: Array.isArray(res.data?.data) ? res.data.data : [],
              rentang: res.data?.rentang || { tanggal_mulai: mulai, tanggal_selesai: selesai },
              error: null,
            },
          }));
        })
        .catch((err) => {
          requestedRangesRef.current.delete(key);
          if (!mountedRef.current) return;
          setJadwalCache((prev) => ({
            ...prev,
            [key]: {
              loading: false,
              data: [],
              rentang: { tanggal_mulai: mulai, tanggal_selesai: selesai },
              error: err.response?.data?.message || 'Gagal memuat jadwal dosen.',
            },
          }));
        });
    }
  }, [activeRangeKeys, cacheVersion]);

  const alokasi = async (pesananItem) => {
    const pesananId = pesananItem.id_pesanan;
    const pid = pilihan[pesananId];
    if (!pid) return;
    if (isManualDeadline(pesananItem) && !tenggatMap[pesananId]) {
      toast.error('Pesanan melebihi batas estimasi otomatis. Wajib pilih tanggal tenggat secara manual terlebih dahulu.');
      return;
    }
    setLoadingId(pesananId);
    try {
      const payload = { id_penerjemah: Number(pid) };
      if (tenggatMap[pesananId]) payload.tenggat = tenggatMap[pesananId];
      const res = await api.post(`/terjemahan/admin/pesanan/${pesananId}/alokasi`, payload);
      toast.success(res.data?.message || 'Job order berhasil dialokasikan kepada dosen!');
      setPilihan((prev) => { const n = { ...prev }; delete n[pesananId]; return n; });
      setTenggatMap((prev) => { const n = { ...prev }; delete n[pesananId]; return n; });
      requestedRangesRef.current.clear();
      setJadwalCache({});
      setCacheVersion((v) => v + 1);
      await onRefresh();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal mengalokasikan dosen.');
    } finally {
      setLoadingId(null);
    }
  };

  if (list.length === 0) {
    if (isFiltered) {
      return (
        <EmptyState
          icon="search"
          title="Tidak ada pesanan yang cocok"
          text="Coba ubah kata kunci pencarian atau reset filter yang aktif."
          action={onResetFilter ? <button type="button" className="btn btn-soft btn-sm" onClick={onResetFilter}>Reset filter</button> : null}
        />
      );
    }
    return (
      <EmptyState
        icon="users"
        title="Belum ada pesanan siap dialokasikan"
        text="Pesanan yang sudah diverifikasi pembayarannya (atau dikembalikan karena penolakan dosen) akan tampil di sini."
      />
    );
  }

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div className="table-wrap table-wrap-flush-x" role="region" aria-label="Daftar pesanan siap dialokasikan" tabIndex={0}>
        <table className="table">
          <thead>
            <tr>
              <th>Pesanan / Dokumen</th>
              <th>Pemohon</th>
              <th>Bahasa</th>
              <th>Halaman / Durasi</th>
              <th>Tenggat</th>
              <th>Status</th>
              <th className="actions">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {pageList.map((p) => {
              const perluManual = isManualDeadline(p);
              return (
                <tr key={p.id_pesanan}>
                  <td>
                    <p className="cell-title">{p.tarif_penerjemahan?.jenis_dokumen || 'Dokumen penerjemahan'}</p>
                    <p className="cell-sub">{p.tagihan?.kode_tagihan || '—'}</p>
                  </td>
                  <td>
                    <p>{p.pemohon?.nama_lengkap || '—'}</p>
                    <p className="cell-sub">{p.pemohon?.nim ?? p.pemohon?.email ?? '—'}</p>
                  </td>
                  <td className="nowrap">{p.tarif_penerjemahan?.bahasa_asal} → {p.tarif_penerjemahan?.bahasa_tujuan}</td>
                  <td>{p.jumlah_halaman ?? '—'} lbr · {formatDurasiTerjemahan(p.aturan_waktu?.durasi)}</td>
                  <td>
                    {perluManual
                      ? tenggatMap[p.id_pesanan] ? tgl(tenggatMap[p.id_pesanan]) : 'Perlu ditentukan'
                      : tgl(p.aturan_waktu?.tenggat_otomatis)}
                  </td>
                  <td><Badge status={p.status} /></td>
                  <td className="actions">
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => setDetailTargetId(p.id_pesanan)}
                      aria-haspopup="dialog"
                      aria-label={`Detail dan alokasi ${p.tarif_penerjemahan?.jenis_dokumen || 'pesanan penerjemahan'}`}
                    >
                      Detail / Alokasi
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
          total={list.length}
          page={safePage}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
        />
      </div>

      {list.filter((p) => p.id_pesanan === detailTargetId).map((p) => {
        const endIso = getEndIsoFor(p);
        const rangeKey = `${startIso}..${endIso}`;
        const rangeEntry = jadwalCache[rangeKey] || { loading: true, data: [], rentang: { tanggal_mulai: startIso, tanggal_selesai: endIso } };
        const penolakSet = new Set(p.penolak_ids || []);

        // Hitung rekomendasi khusus pesanan ini: dosen yang pernah menolak TIDAK ditandai Disarankan
        const eligibleNonReject = rangeEntry.data.filter((d) => !penolakSet.has(d.id_pengguna));
        const minSkorEligible = eligibleNonReject.length > 0 ? eligibleNonReject[0].skor_kepadatan : null;

        const kandidatDosen = [
          ...eligibleNonReject.map((d) => ({
            ...d,
            pernahMenolak: false,
            disarankanPesanan: minSkorEligible !== null && d.skor_kepadatan === minSkorEligible,
          })),
          ...rangeEntry.data
            .filter((d) => penolakSet.has(d.id_pengguna))
            .map((d) => ({
              ...d,
              pernahMenolak: true,
              disarankanPesanan: false,
            })),
        ];

        const selectedDosen = kandidatDosen.find((x) => String(x.id_pengguna) === String(pilihan[p.id_pesanan]));
        const halamanDokumen = Number(p.jumlah_halaman) || 0;
        const perluManual = isManualDeadline(p);
        const aturanKategori = resolveKategoriTerjemahan(p.tarif_penerjemahan?.jenis_dokumen);
        const batasOtomatis = p.batas_maks_otomatis ?? aturanKategori.batas_maks_otomatis;
        const durasiAturan = p.aturan_waktu?.durasi ?? null;
        const belumIsiTenggatManual = perluManual && !tenggatMap[p.id_pesanan];
        const dokumenBesar = !perluManual && halamanDokumen > 10;
        const totalBebanTerpilih = selectedDosen ? (selectedDosen.halaman_aktif + halamanDokumen) : 0;
        const melebihiKapasitas = selectedDosen && totalBebanTerpilih > 10;

        return (
          <Modal
            key={p.id_pesanan}
            title={`Detail dan alokasi · ${p.tarif_penerjemahan?.jenis_dokumen || 'Penerjemahan'}`}
            subtitle={`${p.tarif_penerjemahan?.jenis_dokumen} · ${p.pemohon?.nama_lengkap || 'Pemohon'}`}
            onClose={() => setDetailTargetId(null)}
            size="xl"
            footer={(
              <button type="button" className="btn btn-outline" onClick={() => setDetailTargetId(null)}>
                Tutup
              </button>
            )}
          >
          <div style={{
            background: 'var(--bg)', border: '1px solid #bbf7d0', borderRadius: 'var(--radius)',
            padding: '16px', display: 'grid', gap: 14,
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
              <div style={{ display: 'grid', gap: 5, flex: 1, minWidth: 240 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <strong style={{ color: 'var(--brand-900)' }}>
                    {p.tarif_penerjemahan?.jenis_dokumen || 'Dokumen penerjemahan'}
                  </strong>
                  <Badge status={p.status} />
                </div>
                <RowKV label="Pemohon" value={`${p.pemohon?.nama_lengkap || '—'} (${p.pemohon?.nim ?? p.pemohon?.email ?? '—'})`} />
                <RowKV label="Bahasa" value={`${p.tarif_penerjemahan?.bahasa_asal} → ${p.tarif_penerjemahan?.bahasa_tujuan}`} />
                <RowKV
                  label="Halaman & Estimasi"
                  value={`${p.jumlah_halaman ?? '—'} lbr · ${formatDurasiTerjemahan(durasiAturan)}`}
                />
                {p.tagihan?.total_tagihan != null && (
                  <RowKV label="Tagihan Lunas" value={`${rupiah(p.tagihan.total_tagihan)} (${p.tagihan.kode_tagihan})`} />
                )}
              </div>

              <div style={{ display: 'grid', gap: 6, minWidth: 240 }}>
                <label
                  htmlFor={`tenggat-${p.id_pesanan}`}
                  style={{
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    color: perluManual ? '#b45309' : 'var(--muted)',
                  }}
                >
                  {perluManual
                    ? 'Tenggat pengerjaan (WAJIB manual *)'
                    : `Tenggat pengerjaan (default +${durasiAturan} hari kerja · ${tgl(p.aturan_waktu.tenggat_otomatis)})`}
                </label>
                <input
                  id={`tenggat-${p.id_pesanan}`}
                  type="date"
                  min={startIso}
                  max={p.aturan_waktu?.tenggat_maksimal}
                  required={perluManual}
                  value={tenggatMap[p.id_pesanan] || ''}
                  onChange={(e) => setTenggatMap((prev) => ({ ...prev, [p.id_pesanan]: e.target.value }))}
                  className="input input-plain"
                  style={{
                    height: 38,
                    fontSize: '0.84rem',
                    borderColor: belumIsiTenggatManual ? '#f59e0b' : undefined,
                  }}
                />
                <span style={{ fontSize: '0.74rem', color: 'var(--muted)' }}>
                  Rentang cek jadwal{perluManual && !tenggatMap[p.id_pesanan] ? ' (pratinjau 10 hr kerja)' : ''}: <strong>{tgl(startIso)}</strong> – <strong>{tgl(endIso)}</strong>
                </span>
              </div>
            </div>

            {perluManual && (
              <div className="notice notice-warning" style={{ margin: 0 }}>
                <Icon name="alert" size={17} />
                <p style={{ margin: 0, fontSize: '0.8rem' }}>
                  <strong>Melebihi batas estimasi otomatis ({batasOtomatis} lembar):</strong> dokumen berjumlah <strong>{halamanDokumen} lembar</strong>.
                  Durasi tidak dihitung otomatis — Admin <strong>wajib menetapkan tanggal tenggat secara manual</strong> atau mengoordinasikan pembagian tugas agar tetap sesuai target maks. 10 hari kerja.
                </p>
              </div>
            )}

            {p.riwayat_penolakan?.length > 0 && (
              <div className="notice notice-warning" style={{ margin: 0 }}>
                <Icon name="alert" size={17} />
                <div style={{ display: 'grid', gap: 4 }}>
                  <p style={{ margin: 0, fontSize: '0.82rem' }}>
                    <strong>Riwayat penolakan dosen sebelumnya:</strong>
                  </p>
                  {p.riwayat_penolakan.map((item) => (
                    <p key={item.id_log} style={{ margin: 0, fontSize: '0.8rem' }}>
                      • <strong>{item.nama_dosen}</strong> ({tglWaktu(item.waktu)}): {item.alasan}
                    </p>
                  ))}
                </div>
              </div>
            )}

            {(dokumenBesar || melebihiKapasitas) && (
              <div className="notice notice-warning" style={{ margin: 0 }}>
                <Icon name="alert" size={16} />
                <p style={{ margin: 0, fontSize: '0.8rem' }}>
                  {dokumenBesar
                    ? `Dokumen berjumlah ${halamanDokumen} lembar (melebihi kapasitas ideal 10 lembar/dosen). Pertimbangkan tenggat lebih panjang atau koordinasi tim.`
                    : `Total beban ${selectedDosen.nama_lengkap} akan menjadi ${totalBebanTerpilih} lembar aktif (melebihi batas ideal 10 lembar).`}
                </p>
              </div>
            )}

            <div style={{ display: 'grid', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <strong style={{ fontSize: '0.84rem', color: 'var(--brand-900)' }}>
                  Pilih Dosen (diurutkan dari jadwal paling longgar ke padat)
                </strong>
                <span style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>
                  {kandidatDosen.length} dosen aktif tersedia
                </span>
              </div>

              {rangeEntry.loading ? (
                <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--muted)' }}>Memuat ketersediaan jadwal dosen...</p>
              ) : rangeEntry.error ? (
                <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--danger)' }}>{rangeEntry.error}</p>
              ) : kandidatDosen.length === 0 ? (
                <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--muted)' }}>Belum ada akun Dosen (pengajar) aktif.</p>
              ) : (
                <div style={{ display: 'grid', gap: 8 }}>
                  {kandidatDosen.map((d) => {
                    const isSelected = String(pilihan[p.id_pesanan]) === String(d.id_pengguna);
                    const ring = d.ringkasan_jadwal || {};
                    return (
                      <div
                        key={d.id_pengguna}
                        onClick={() => setPilihan((prev) => ({ ...prev, [p.id_pesanan]: String(d.id_pengguna) }))}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: 10,
                          padding: '10px 12px',
                          borderRadius: 'var(--radius-sm)',
                          background: isSelected ? 'var(--brand-50)' : 'var(--surface)',
                          border: isSelected ? '1.5px solid var(--brand-700)' : '1px solid var(--line)',
                          cursor: 'pointer',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, flex: 1, minWidth: 220 }}>
                          <input
                            type="radio"
                            name={`alokasi-dosen-${p.id_pesanan}`}
                            checked={isSelected}
                            onChange={() => setPilihan((prev) => ({ ...prev, [p.id_pesanan]: String(d.id_pengguna) }))}
                            style={{ marginTop: 3 }}
                          />
                          <div style={{ display: 'grid', gap: 3 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <strong style={{ fontSize: '0.86rem', color: 'var(--brand-900)' }}>{d.nama_lengkap}</strong>
                              {d.disarankanPesanan && (
                                <span className="badge badge-success" style={{ fontSize: '0.68rem' }}>Disarankan</span>
                              )}
                              {d.pernahMenolak && (
                                <span className="badge badge-danger" style={{ fontSize: '0.68rem' }}>Pernah menolak pesanan ini</span>
                              )}
                            </div>
                            <span style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>
                              {ring.total_agenda ?? 0} agenda ({ring.total_jam ?? 0} jam: {ring.pertemuan_kelas ?? 0} mengajar, {ring.kegiatan_dosen ?? 0} kegiatan) · {d.job_aktif} job aktif ({d.halaman_aktif} hal.)
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          className="btn btn-soft btn-sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            setJadwalModal({ dosen: d, rentang: rangeEntry.rentang, idPesanan: p.id_pesanan });
                          }}
                        >
                          <Icon name="calendar" size={14} /> Lihat Jadwal
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              {belumIsiTenggatManual && (
                <span style={{ fontSize: '0.78rem', color: '#b45309' }}>
                  Pilih tanggal tenggat manual terlebih dahulu untuk mengalokasikan pesanan ini.
                </span>
              )}
              {selectedDosen?.pernahMenolak && (
                <span style={{ fontSize: '0.78rem', color: 'var(--danger)' }}>
                  Perhatian: {selectedDosen.nama_lengkap} sebelumnya menolak pesanan ini.
                </span>
              )}
              <button
                type="button"
                className="btn btn-primary"
                style={{ fontSize: '0.84rem' }}
                disabled={!pilihan[p.id_pesanan] || belumIsiTenggatManual || loadingId === p.id_pesanan}
                onClick={() => alokasi(p)}
              >
                <Icon name="user" size={15} />
                {loadingId === p.id_pesanan
                  ? 'Mengalokasikan...'
                  : selectedDosen
                    ? `Alokasikan ke ${selectedDosen.nama_lengkap}`
                    : 'Alokasikan Dosen'}
              </button>
            </div>
          </div>
          </Modal>
        );
      })}

      {jadwalModal && (
        <Modal
          title={`Jadwal Gabungan · ${jadwalModal.dosen.nama_lengkap}`}
          subtitle={`Rentang ${tgl(jadwalModal.rentang?.tanggal_mulai)} – ${tgl(jadwalModal.rentang?.tanggal_selesai)}`}
          onClose={() => setJadwalModal(null)}
          size="md"
          footer={(
            <button type="button" className="btn btn-outline" onClick={() => setJadwalModal(null)}>
              Tutup
            </button>
          )}
        >
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8, marginBottom: 14 }}>
            <div style={{ padding: '10px 12px', borderRadius: 'var(--radius-sm)', background: 'var(--bg)', border: '1px solid var(--line)' }}>
              <span style={{ display: 'block', fontSize: '0.72rem', color: 'var(--muted)' }}>Kegiatan Dosen</span>
              <strong style={{ color: 'var(--brand-900)' }}>{jadwalModal.dosen.ringkasan_jadwal?.kegiatan_dosen ?? 0} agenda</strong>
            </div>
            <div style={{ padding: '10px 12px', borderRadius: 'var(--radius-sm)', background: 'var(--bg)', border: '1px solid var(--line)' }}>
              <span style={{ display: 'block', fontSize: '0.72rem', color: 'var(--muted)' }}>Mengajar Pelatihan</span>
              <strong style={{ color: 'var(--brand-900)' }}>{jadwalModal.dosen.ringkasan_jadwal?.pertemuan_kelas ?? 0} sesi</strong>
            </div>
            <div style={{ padding: '10px 12px', borderRadius: 'var(--radius-sm)', background: 'var(--bg)', border: '1px solid var(--line)' }}>
              <span style={{ display: 'block', fontSize: '0.72rem', color: 'var(--muted)' }}>Job Order Aktif</span>
              <strong style={{ color: 'var(--brand-900)' }}>{jadwalModal.dosen.job_aktif} tugas ({jadwalModal.dosen.halaman_aktif} hal.)</strong>
            </div>
          </div>

          {!jadwalModal.dosen.jadwal?.length ? (
            <EmptyState
              icon="calendar"
              title="Jadwal kosong pada rentang ini"
              text="Dosen ini tidak memiliki agenda kegiatan, kelas pelatihan, maupun job order aktif pada rentang tanggal pengerjaan."
            />
          ) : (
            <div style={{ display: 'grid', gap: 8, maxHeight: 340, overflowY: 'auto' }}>
              {jadwalModal.dosen.jadwal.map((item) => {
                const meta = SUMBER_JADWAL_META[item.sumber] || { label: item.sumber, badge: 'badge-muted' };
                return (
                  <div
                    key={item.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      gap: 10,
                      padding: '10px 12px',
                      borderRadius: 'var(--radius-sm)',
                      border: '1px solid var(--line)',
                      background: '#fbfcfb',
                    }}
                  >
                    <div style={{ display: 'grid', gap: 2 }}>
                      <strong style={{ fontSize: '0.85rem', color: 'var(--ink)' }}>{item.judul}</strong>
                      <span style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>
                        {tgl(item.tanggal)}
                        {item.jam_mulai && item.jam_selesai ? ` · ${item.jam_mulai}–${item.jam_selesai} WIB` : ''}
                        {item.keterangan ? ` · ${item.keterangan}` : ''}
                      </span>
                    </div>
                    <span className={`badge ${meta.badge}`} style={{ fontSize: '0.68rem', flexShrink: 0 }}>
                      {meta.label}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   MAIN PAGE
   ═══════════════════════════════════════════════════════════════════════════*/
function ManajemenTerjemahanPage() {
  const [pesanan, setPesanan] = useState([]);
  const [activeTab, setActiveTab] = useState('baru');
  const [search, setSearch] = useState('');
  const [bahasaFilter, setBahasaFilter] = useState('semua');
  const [statusProsesFilter, setStatusProsesFilter] = useState('semua');
  const [pageProses, setPageProses] = useState(1);
  const [pageSizeProses, setPageSizeProses] = useState(10);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const loadData = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      setLoading(true);
      setErrorMsg('');
    }
    try {
      const resPesanan = await api.get('/terjemahan/admin/pesanan');
      setPesanan(Array.isArray(resPesanan.data?.data) ? resPesanan.data.data : []);
      setErrorMsg('');
    } catch (err) {
      if (!silent) {
        setErrorMsg(err.response?.data?.message || 'Gagal memuat data manajemen penerjemahan.');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') loadData({ silent: true });
    }, 30000);
    const onVis = () => {
      if (document.visibilityState === 'visible') loadData({ silent: true });
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [loadData]);

  const cBaru = pesanan.filter((p) => p.status === 'menunggu_pengecekan').length;
  const cVerif = pesanan.filter((p) => p.status === 'menunggu_verifikasi').length;
  const cAlokasi = pesanan.filter((p) => p.status === 'terverifikasi').length;
  const dalamProsesAll = pesanan.filter((p) => ['dialokasikan', 'dikerjakan', 'revisi'].includes(p.status));

  const bahasaOptions = useMemo(() => {
    const set = new Set();
    pesanan.forEach((p) => {
      if (p.tarif_penerjemahan?.bahasa_asal && p.tarif_penerjemahan?.bahasa_tujuan) {
        set.add(`${p.tarif_penerjemahan.bahasa_asal} → ${p.tarif_penerjemahan.bahasa_tujuan}`);
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [pesanan]);

  const isFiltered = Boolean(
    search.trim()
    || bahasaFilter !== 'semua'
    || (activeTab === 'proses' && statusProsesFilter !== 'semua'),
  );

  const resetFilters = () => {
    setSearch('');
    setBahasaFilter('semua');
    setStatusProsesFilter('semua');
    setPageProses(1);
  };

  const filteredPesanan = useMemo(() => {
    const q = search.trim().toLowerCase();
    return pesanan.filter((p) => {
      if (bahasaFilter !== 'semua') {
        const pair = p.tarif_penerjemahan?.bahasa_asal && p.tarif_penerjemahan?.bahasa_tujuan
          ? `${p.tarif_penerjemahan.bahasa_asal} → ${p.tarif_penerjemahan.bahasa_tujuan}`
          : '';
        if (pair !== bahasaFilter) return false;
      }
      if (!q) return true;
      const haystack = [
        p.tarif_penerjemahan?.jenis_dokumen,
        p.tarif_penerjemahan?.bahasa_asal,
        p.tarif_penerjemahan?.bahasa_tujuan,
        p.pemohon?.nama_lengkap,
        p.pemohon?.nim,
        p.pemohon?.email,
        p.tagihan?.kode_tagihan,
        p.job_order?.penerjemah?.nama_lengkap,
      ].filter(Boolean).join(' ').toLowerCase();
      return haystack.includes(q);
    });
  }, [pesanan, search, bahasaFilter]);

  const dalamProses = useMemo(
    () => filteredPesanan.filter((p) => {
      if (!['dialokasikan', 'dikerjakan', 'revisi'].includes(p.status)) return false;
      if (statusProsesFilter !== 'semua' && p.status !== statusProsesFilter) return false;
      return true;
    }),
    [filteredPesanan, statusProsesFilter],
  );
  const totalPagesProses = Math.max(1, Math.ceil(dalamProses.length / pageSizeProses));
  const safePageProses = Math.min(pageProses, totalPagesProses);
  const pageProsesList = dalamProses.slice((safePageProses - 1) * pageSizeProses, safePageProses * pageSizeProses);

  const TABS = [
    { id: 'baru',    label: 'Pesanan Baru',    icon: 'file',      count: cBaru },
    { id: 'alokasi', label: 'Alokasi Dosen',   icon: 'users',     count: cAlokasi },
    { id: 'proses',  label: 'Sedang Diproses', icon: 'languages', count: dalamProsesAll.length },
  ];

  return (
    <div style={{ paddingBottom: 72 }}>
      <PageHeader
        eyebrow="Workspace Staf UPT / Penerjemahan"
        title="Manajemen Penerjemahan"
        subtitle="Tinjau dokumen pesanan baru, terbitkan tagihan biaya final, dan alokasikan ke dosen. Verifikasi pembayaran dikelola pada menu Tagihan & Pembayaran."
        action={cVerif > 0 ? (
          <Link
            to="/dashboard/admin/pembayaran?jenis_layanan=penerjemahan"
            className="btn btn-outline btn-sm"
            style={{ textDecoration: 'none' }}
          >
            <Icon name="wallet" size={15} /> Verifikasi Bayar ({cVerif})
          </Link>
        ) : null}
      />

      <StatGrid items={[
        { label: 'Pesanan Baru',        icon: 'file',      value: cBaru,                 hint: 'Menunggu pengecekan staf' },
        { label: 'Menunggu Verifikasi', icon: 'wallet',    value: cVerif,                hint: 'Kelola di Tagihan & Pembayaran' },
        { label: 'Siap Dialokasikan',   icon: 'users',     value: cAlokasi,              hint: 'Siap dialokasikan ke dosen' },
        { label: 'Sedang Diproses',     icon: 'languages', value: dalamProsesAll.length, hint: 'Dalam pengerjaan / revisi' },
      ]} />

      <Panel
        title="Daftar Pesanan Penerjemahan"
        icon="languages"
        subtitle="Kelola pesanan baru, alokasi dosen, dan pantau pesanan yang sedang dikerjakan"
      >
        {loading ? (
          <p style={{ padding: 16, color: 'var(--muted)', textAlign: 'center' }}>Memuat data pesanan...</p>
        ) : errorMsg ? (
          <div className="table-message" role="alert">
            <p>{errorMsg}</p>
            <button type="button" className="btn btn-soft btn-sm" onClick={loadData}>Coba lagi</button>
          </div>
        ) : (
          <>
            <TabBar
              tabs={TABS}
              active={activeTab}
              onChange={(nextTab) => {
                setActiveTab(nextTab);
                setPageProses(1);
              }}
            />

            <div className="presensi-filter-bar" style={{ marginBottom: 16 }}>
              <div className="input-wrap" style={{ flex: '1 1 280px', minWidth: 220 }}>
                <Icon name="search" size={16} className="input-icon" />
                <input
                  type="search"
                  className="input"
                  aria-label="Cari pesanan penerjemahan"
                  placeholder={activeTab === 'proses' ? 'Cari pemohon, NIM, dokumen, tagihan, atau dosen...' : 'Cari pemohon, NIM, dokumen, atau kode tagihan...'}
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setPageProses(1); }}
                />
              </div>

              <select
                className="input input-plain select"
                aria-label="Filter arah bahasa"
                value={bahasaFilter}
                onChange={(e) => { setBahasaFilter(e.target.value); setPageProses(1); }}
                style={{ width: 'auto', minWidth: 190 }}
              >
                <option value="semua">Semua bahasa</option>
                {bahasaOptions.map((opt) => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </select>

              {activeTab === 'proses' && (
                <select
                  className="input input-plain select"
                  aria-label="Filter status pengerjaan"
                  value={statusProsesFilter}
                  onChange={(e) => { setStatusProsesFilter(e.target.value); setPageProses(1); }}
                  style={{ width: 'auto', minWidth: 170 }}
                >
                  <option value="semua">Semua status</option>
                  <option value="dialokasikan">Dialokasikan</option>
                  <option value="dikerjakan">Sedang Diproses</option>
                  <option value="revisi">Revisi Diajukan</option>
                </select>
              )}

              {isFiltered && (
                <button
                  type="button"
                  className="btn btn-soft btn-sm"
                  onClick={resetFilters}
                >
                  Reset
                </button>
              )}
            </div>

            {activeTab === 'baru' && (
              <TabPesananBaru
                pesanan={filteredPesanan}
                onRefresh={loadData}
                isFiltered={isFiltered}
                onResetFilter={resetFilters}
              />
            )}
            {activeTab === 'alokasi' && (
              <TabAlokasi
                pesanan={filteredPesanan}
                onRefresh={loadData}
                isFiltered={isFiltered}
                onResetFilter={resetFilters}
              />
            )}
            {activeTab === 'proses' && (
              dalamProses.length === 0 ? (
                isFiltered ? (
                  <EmptyState
                    icon="search"
                    title="Tidak ada pesanan yang cocok"
                    text="Coba ubah kata kunci pencarian atau reset filter yang aktif."
                    action={<button type="button" className="btn btn-soft btn-sm" onClick={resetFilters}>Reset filter</button>}
                  />
                ) : (
                  <EmptyState
                    icon="languages"
                    title="Belum ada pesanan yang sedang diproses"
                    text="Pesanan yang sudah dialokasikan ke dosen dan sedang dikerjakan atau direvisi akan tampil di sini."
                  />
                )
              ) : (
                <>
                  <div className="table-wrap table-wrap-flush-x" role="region" aria-label="Daftar pesanan penerjemahan yang sedang diproses" tabIndex={0}>
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Dokumen &amp; Tagihan</th>
                          <th>Pemohon</th>
                          <th>Bahasa</th>
                          <th>Halaman</th>
                          <th>Dosen / Tenggat</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pageProsesList.map((p) => (
                          <tr key={p.id_pesanan}>
                            <td style={{ verticalAlign: 'middle' }}>
                              <p className="cell-title">{p.tarif_penerjemahan?.jenis_dokumen || 'Dokumen penerjemahan'}</p>
                              <p className="cell-sub">{p.tagihan?.kode_tagihan || '—'}</p>
                            </td>
                            <td style={{ verticalAlign: 'middle' }}>
                              <p>{p.pemohon?.nama_lengkap || '—'}</p>
                              <p className="cell-sub">{p.pemohon?.nim ?? p.pemohon?.email ?? '—'}</p>
                            </td>
                            <td className="nowrap" style={{ verticalAlign: 'middle' }}>
                              {p.tarif_penerjemahan?.bahasa_asal} → {p.tarif_penerjemahan?.bahasa_tujuan}
                            </td>
                            <td className="nowrap" style={{ verticalAlign: 'middle' }}>
                              {p.jumlah_halaman ?? '—'} lbr
                            </td>
                            <td style={{ verticalAlign: 'middle' }}>
                              <p>{p.job_order?.penerjemah?.nama_lengkap || 'Belum ditentukan'}</p>
                              <p className="cell-sub">{p.job_order?.tenggat ? `Tenggat ${tgl(p.job_order.tenggat)}` : 'Tenggat belum ditentukan'}</p>
                            </td>
                            <td className="nowrap" style={{ verticalAlign: 'middle' }}>
                              <Badge status={p.status} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div style={{ margin: '0 -22px -22px' }}>
                    <Pagination
                      total={dalamProses.length}
                      page={safePageProses}
                      pageSize={pageSizeProses}
                      onPageChange={setPageProses}
                      onPageSizeChange={setPageSizeProses}
                    />
                  </div>
                </>
              )
            )}
          </>
        )}
      </Panel>
    </div>
  );
}

export default ManajemenTerjemahanPage;
