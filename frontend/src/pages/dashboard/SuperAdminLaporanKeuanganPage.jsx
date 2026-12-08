import { useCallback, useEffect, useMemo, useState } from 'react';
import api from '../../services/api.js';
import Icon from '../../components/ui/Icon.jsx';
import Pagination from '../../components/ui/Pagination.jsx';
import { EmptyState, PageHeader, StatGrid } from '../../components/dashboard/Widgets.jsx';
import { unduhExcel, unduhPdf } from '../../utils/exportLaporan.js';

const rupiah = (n) => new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
}).format(Number(n) || 0);

const formatTanggal = (iso) => (iso
  ? new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso))
  : '—');

const STATUS_META = {
  lunas: { label: 'Lunas', badge: 'badge-success' },
  sebagian: { label: 'Cicilan Berjalan', badge: 'badge-accent' },
  menunggu_verifikasi: { label: 'Menunggu Verifikasi', badge: 'badge-warning' },
  menunggu_persetujuan_angsuran: { label: 'Menunggu Angsuran', badge: 'badge-warning' },
  menunggu_pembayaran: { label: 'Belum Dibayar', badge: 'badge-muted' },
  kedaluwarsa: { label: 'Kedaluwarsa', badge: 'badge-danger' },
  dibatalkan: { label: 'Dibatalkan', badge: 'badge-danger' },
};

const EMPTY_RINGKASAN = {
  total_semua_tagihan: 0,
  total_tagihan_aktif: 0,
  total_pendapatan_masuk: 0,
  total_piutang: 0,
  total_nominal_tagihan: 0,
  jumlah_lunas: 0,
  jumlah_sebagian: 0,
  jumlah_menunggu: 0,
  jumlah_batal_kedaluwarsa: 0,
};

function SuperAdminLaporanKeuanganPage() {
  const [tanggalMulai, setTanggalMulai] = useState('');
  const [tanggalSelesai, setTanggalSelesai] = useState('');
  const [jenisLayanan, setJenisLayanan] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [tableSearch, setTableSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [ringkasan, setRingkasan] = useState(EMPTY_RINGKASAN);
  const [perLayanan, setPerLayanan] = useState([]);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const dateRangeError = useMemo(() => {
    if (tanggalMulai && tanggalSelesai && tanggalMulai > tanggalSelesai) {
      return 'Tanggal mulai tidak boleh lebih besar dari tanggal selesai.';
    }
    return '';
  }, [tanggalMulai, tanggalSelesai]);

  const loadData = useCallback(async () => {
    if (dateRangeError) return;
    setLoading(true);
    setErrorMsg('');
    try {
      const params = {};
      if (tanggalMulai) params.tanggal_mulai = tanggalMulai;
      if (tanggalSelesai) params.tanggal_selesai = tanggalSelesai;
      if (jenisLayanan) params.jenis_layanan = jenisLayanan;
      if (statusFilter) params.status = statusFilter;

      const res = await api.get('/pembayaran/laporan-keuangan', { params });
      setRingkasan(res.data?.ringkasan || EMPTY_RINGKASAN);
      setPerLayanan(Array.isArray(res.data?.per_layanan) ? res.data.per_layanan : []);
      setRows(Array.isArray(res.data?.data) ? res.data.data : []);
      setPage(1);
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'Gagal memuat laporan keuangan.');
    } finally {
      setLoading(false);
    }
  }, [tanggalMulai, tanggalSelesai, jenisLayanan, statusFilter, dateRangeError]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredRows = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((item) => [
      item.kode_tagihan,
      item.label_layanan,
      item.deskripsi,
      item.nama_peserta,
      item.identitas_peserta,
    ].some((v) => String(v || '').toLowerCase().includes(q)));
  }, [rows, tableSearch]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedRows = useMemo(
    () => filteredRows.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredRows, safePage, pageSize],
  );

  const hasFilter = Boolean(tanggalMulai || tanggalSelesai || jenisLayanan || statusFilter);
  const resetFilter = () => {
    setTanggalMulai('');
    setTanggalSelesai('');
    setJenisLayanan('');
    setStatusFilter('');
  };

  const periodeLabel = tanggalMulai || tanggalSelesai
    ? `${tanggalMulai ? formatTanggal(tanggalMulai) : 'Awal'} s.d. ${tanggalSelesai ? formatTanggal(tanggalSelesai) : 'Sekarang'}`
    : 'Semua periode';

  const handleDownloadPdf = async () => {
    const today = new Date().toISOString().slice(0, 10);
    await unduhPdf({
      filename: `laporan-keuangan-upt-bahasa-${today}.pdf`,
      title: 'Laporan Keuangan Layanan — UPT Bahasa UNIDHA',
      landscape: true,
      metaLeft: [
        ['Periode', periodeLabel],
        ['Pendapatan Masuk', rupiah(ringkasan.total_pendapatan_masuk)],
        ['Piutang / Belum Lunas', rupiah(ringkasan.total_piutang)],
      ],
      metaRight: [
        ['Total Tagihan Aktif', `${ringkasan.total_tagihan_aktif} tagihan (${rupiah(ringkasan.total_nominal_tagihan)})`],
        ['Status Lunas / Cicil', `${ringkasan.jumlah_lunas} lunas · ${ringkasan.jumlah_sebagian} cicilan · ${ringkasan.jumlah_menunggu} menunggu`],
        ['Diunduh', formatTanggal(new Date())],
      ],
      headers: ['No', 'Kode Tagihan', 'Layanan & Deskripsi', 'Peserta', 'Total Tagihan', 'Terbayar', 'Sisa', 'Status', 'Tgl Terbit'],
      columnStyles: {
        0: { cellWidth: 9, halign: 'center' },
        4: { cellWidth: 26, halign: 'right' },
        5: { cellWidth: 26, halign: 'right' },
        6: { cellWidth: 24, halign: 'right' },
        8: { cellWidth: 24 },
      },
      rows: filteredRows.map((item, idx) => [
        idx + 1,
        item.kode_tagihan,
        `${item.label_layanan}\n${item.deskripsi}`,
        `${item.nama_peserta}\n${item.identitas_peserta}`,
        rupiah(item.total_tagihan),
        rupiah(item.terbayar),
        rupiah(item.sisa_tagihan),
        (STATUS_META[item.status] || { label: item.status }).label,
        formatTanggal(item.tanggal_terbit),
      ]),
    });
  };

  const handleDownloadExcel = () => {
    const today = new Date().toISOString().slice(0, 10);
    unduhExcel({
      filename: `laporan-keuangan-upt-bahasa-${today}.xlsx`,
      sheetName: 'Laporan Keuangan',
      title: 'LAPORAN KEUANGAN LAYANAN — UPT BAHASA UNIDHA',
      subtitle: `Periode: ${periodeLabel} · Pendapatan Masuk: ${rupiah(ringkasan.total_pendapatan_masuk)} · Piutang: ${rupiah(ringkasan.total_piutang)}`,
      headers: [
        'No',
        'Kode Tagihan',
        'Layanan',
        'Deskripsi',
        'Nama Peserta',
        'NIM / Email',
        'Total Tagihan (Rp)',
        'Terbayar (Rp)',
        'Sisa Tagihan (Rp)',
        'Status',
        'Tanggal Terbit',
        'Tanggal Verifikasi',
      ],
      rows: filteredRows.map((item, idx) => [
        idx + 1,
        item.kode_tagihan,
        item.label_layanan,
        item.deskripsi,
        item.nama_peserta,
        item.identitas_peserta,
        item.total_tagihan,
        item.terbayar,
        item.sisa_tagihan,
        (STATUS_META[item.status] || { label: item.status }).label,
        formatTanggal(item.tanggal_terbit),
        formatTanggal(item.tanggal_verifikasi),
      ]),
    });
  };

  return (
    <div style={{ paddingBottom: 72 }}>
      <PageHeader
        eyebrow="Dashboard / Kepala UPT Bahasa / Laporan Keuangan"
        title="Laporan Keuangan"
        subtitle="Pantau pendapatan masuk, piutang tagihan, dan rincian pembayaran seluruh layanan TOEFL, Pelatihan, dan Penerjemahan."
        action={(
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={handleDownloadExcel}
              disabled={loading || filteredRows.length === 0}
            >
              <Icon name="download" size={15} /> Unduh Excel
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={handleDownloadPdf}
              disabled={loading || filteredRows.length === 0}
            >
              <Icon name="file" size={15} /> Unduh PDF
            </button>
          </div>
        )}
      />

      <section className="panel" style={{ marginBottom: 18 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12, alignItems: 'end' }}>
          <div className="field" style={{ margin: 0 }}>
            <label htmlFor="keu-mulai" className="field-label">Tanggal terbit mulai</label>
            <input
              id="keu-mulai"
              type="date"
              className="input input-plain"
              value={tanggalMulai}
              onChange={(e) => setTanggalMulai(e.target.value)}
            />
          </div>
          <div className="field" style={{ margin: 0 }}>
            <label htmlFor="keu-selesai" className="field-label">Tanggal terbit akhir</label>
            <input
              id="keu-selesai"
              type="date"
              className="input input-plain"
              value={tanggalSelesai}
              onChange={(e) => setTanggalSelesai(e.target.value)}
            />
          </div>
          <div className="field" style={{ margin: 0 }}>
            <label htmlFor="keu-layanan" className="field-label">Jenis layanan</label>
            <select
              id="keu-layanan"
              className="input input-plain select"
              value={jenisLayanan}
              onChange={(e) => setJenisLayanan(e.target.value)}
            >
              <option value="">Semua layanan</option>
              <option value="toefl">Tes TOEFL</option>
              <option value="pelatihan">Pelatihan Bahasa</option>
              <option value="penerjemahan">Penerjemahan Dokumen</option>
            </select>
          </div>
          <div className="field" style={{ margin: 0 }}>
            <label htmlFor="keu-status" className="field-label">Status tagihan</label>
            <select
              id="keu-status"
              className="input input-plain select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">Semua status</option>
              {Object.entries(STATUS_META).map(([key, meta]) => (
                <option key={key} value={key}>{meta.label}</option>
              ))}
            </select>
          </div>
          {hasFilter && (
            <button type="button" className="btn btn-soft btn-sm" onClick={resetFilter} style={{ height: 40 }}>
              Reset filter
            </button>
          )}
        </div>
        {dateRangeError && <p className="field-error" style={{ marginTop: 8 }}>{dateRangeError}</p>}
      </section>

      <StatGrid items={[
        {
          label: 'Pendapatan Masuk',
          value: loading ? '...' : rupiah(ringkasan.total_pendapatan_masuk),
          icon: 'wallet',
          hint: 'Lunas & cicilan terverifikasi',
        },
        {
          label: 'Piutang / Belum Lunas',
          value: loading ? '...' : rupiah(ringkasan.total_piutang),
          icon: 'clock',
          hint: 'Sisa tagihan aktif belum terbayar',
        },
        {
          label: 'Total Nominal Tagihan',
          value: loading ? '...' : rupiah(ringkasan.total_nominal_tagihan),
          icon: 'file',
          hint: `${ringkasan.total_tagihan_aktif} tagihan aktif`,
        },
        {
          label: 'Tagihan Lunas',
          value: loading ? '...' : ringkasan.jumlah_lunas,
          icon: 'checkCircle',
          hint: `${ringkasan.jumlah_sebagian} cicilan · ${ringkasan.jumlah_menunggu} menunggu`,
        },
      ]} />

      {!loading && perLayanan.length > 0 && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
            gap: 14,
            marginBottom: 20,
          }}
        >
          {perLayanan.map((item) => (
            <div key={item.jenis_layanan} className="panel" style={{ margin: 0, padding: '16px 18px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <strong style={{ fontSize: '0.92rem', color: 'var(--ink)' }}>{item.label}</strong>
                <span className="badge badge-muted">{item.jumlah_tagihan} tagihan</span>
              </div>
              <p style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700, color: 'var(--brand-800)' }}>
                {rupiah(item.pendapatan_masuk)}
              </p>
              <p style={{ margin: '4px 0 0', fontSize: '0.78rem', color: 'var(--muted)' }}>
                {item.jumlah_lunas} lunas · Piutang {rupiah(item.piutang)}
              </p>
            </div>
          ))}
        </div>
      )}

      <section className="panel">
        <header className="panel-head">
          <div>
            <h2 className="panel-title">Rincian Tagihan &amp; Pembayaran</h2>
            <p className="panel-sub">Daftar transaksi tagihan seluruh layanan UPT Bahasa (read-only)</p>
          </div>
          <span className="badge badge-muted">{filteredRows.length} tagihan</span>
        </header>

        {rows.length > 0 && (
          <div className="presensi-filter-bar" style={{ marginBottom: 16 }}>
            <div className="input-wrap" style={{ flex: '1 1 260px', maxWidth: 420 }}>
              <Icon name="search" size={16} className="input-icon" />
              <input
                type="search"
                className="input"
                placeholder="Cari kode tagihan, peserta, NIM, atau layanan..."
                value={tableSearch}
                onChange={(e) => { setTableSearch(e.target.value); setPage(1); }}
                aria-label="Cari transaksi keuangan"
              />
            </div>
            {tableSearch.trim() && (
              <button type="button" className="btn btn-soft btn-sm" onClick={() => { setTableSearch(''); setPage(1); }}>
                Reset pencarian
              </button>
            )}
          </div>
        )}

        {loading ? (
          <p className="table-message">Memuat laporan keuangan...</p>
        ) : errorMsg ? (
          <div className="table-message" role="alert">
            <p>{errorMsg}</p>
            <button type="button" className="btn btn-soft btn-sm" onClick={loadData}>Coba lagi</button>
          </div>
        ) : filteredRows.length === 0 ? (
          <EmptyState
            icon={hasFilter || tableSearch.trim() ? 'search' : 'wallet'}
            title={hasFilter || tableSearch.trim() ? 'Tidak ada tagihan yang cocok' : 'Belum ada data tagihan'}
            text={hasFilter || tableSearch.trim()
              ? 'Coba ubah periode, layanan, status, atau kata kunci pencarian.'
              : 'Data keuangan akan tampil setelah tagihan layanan diterbitkan.'}
          />
        ) : (
          <>
            <div className="table-wrap table-wrap-flush-x">
              <table className="table">
                <thead>
                  <tr>
                    <th style={{ width: '25%' }}>Kode &amp; Layanan</th>
                    <th style={{ width: '21%' }}>Peserta</th>
                    <th style={{ width: '15%' }}>Total Tagihan</th>
                    <th style={{ width: '16%' }}>Terbayar / Sisa</th>
                    <th style={{ width: '12%' }}>Status</th>
                    <th style={{ width: '11%' }}>Tanggal</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedRows.map((item) => {
                    const meta = STATUS_META[item.status] || { label: item.status, badge: 'badge-muted' };
                    return (
                      <tr key={item.id_tagihan}>
                        <td style={{ verticalAlign: 'middle' }}>
                          <p className="cell-title">{item.deskripsi}</p>
                          <p className="cell-sub">{item.label_layanan} · {item.kode_tagihan}</p>
                        </td>
                        <td style={{ verticalAlign: 'middle' }}>
                          <p className="cell-title">{item.nama_peserta}</p>
                          <p className="cell-sub">{item.identitas_peserta}</p>
                        </td>
                        <td className="nowrap" style={{ verticalAlign: 'middle' }}>
                          <strong>{rupiah(item.total_tagihan)}</strong>
                        </td>
                        <td className="nowrap" style={{ verticalAlign: 'middle' }}>
                          <p style={{ color: 'var(--brand-800)', fontWeight: 600 }}>{rupiah(item.terbayar)}</p>
                          <p className="cell-sub">Sisa {rupiah(item.sisa_tagihan)}</p>
                        </td>
                        <td className="nowrap" style={{ verticalAlign: 'middle' }}>
                          <span className={`badge ${meta.badge}`}>{meta.label}</span>
                        </td>
                        <td className="nowrap" style={{ verticalAlign: 'middle' }}>
                          <p>{formatTanggal(item.tanggal_terbit)}</p>
                          {item.tanggal_verifikasi && (
                            <p className="cell-sub">Verif {formatTanggal(item.tanggal_verifikasi)}</p>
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
                total={filteredRows.length}
                page={safePage}
                pageSize={pageSize}
                onPageChange={setPage}
                onPageSizeChange={(n) => { setPageSize(n); setPage(1); }}
              />
            </div>
          </>
        )}
      </section>
    </div>
  );
}

export default SuperAdminLaporanKeuanganPage;
