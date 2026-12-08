import { useCallback, useEffect, useState } from 'react';
import api from '../../../services/api.js';
import Icon from '../../../components/ui/Icon.jsx';
import { ChartCard, ColumnChart, MeterBar, MeterList, SegmentedBar } from '../../../components/dashboard/Charts.jsx';
import { PageHeader } from '../../../components/dashboard/Widgets.jsx';
import { formatRupiah, formatTanggal } from '../../../config/pelatihan.js';
import { unduhPdf } from '../../../utils/exportLaporan.js';

const TAHAP_PEMBAYARAN = [
  { key: 'menunggu_pembayaran', label: 'Belum bayar', color: '#8bb8ab', ink: '#0b0b0b' },
  { key: 'menunggu_verifikasi', label: 'Menunggu verifikasi', color: '#5f9a8b' },
  { key: 'sebagian', label: 'Cicilan berjalan', color: '#3b6a62' },
  { key: 'lunas', label: 'Lunas', color: '#1f4640' },
];

const LAYANAN_PENDAFTARAN = [
  { key: 'pelatihan', label: 'Pelatihan', color: '#1f4640' },
  { key: 'toefl', label: 'TOEFL', color: '#5f9a8b' },
  { key: 'penerjemahan', label: 'Penerjemahan', color: '#8bb8ab', ink: '#0b0b0b' },
];

const rupiahRingkas = (value) => {
  const amount = Number(value) || 0;
  if (amount >= 1e9) return `Rp${(amount / 1e9).toFixed(1).replace('.', ',')} M`;
  if (amount >= 1e6) return `Rp${(amount / 1e6).toFixed(1).replace('.', ',')} jt`;
  if (amount >= 1e3) return `Rp${Math.round(amount / 1e3)} rb`;
  return `Rp${amount}`;
};

const tanggalPendek = (iso) => formatTanggal(iso, { day: 'numeric', month: 'short' });

export default function AdminAnalitikPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const res = await api.get('/admin-pelatihan/ringkasan');
      setData(res.data.data);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  if (loading) return <p className="table-message">Memuat analitik...</p>;
  if (error || !data) {
    return (
      <div className="table-message">
        <p>Gagal memuat analitik. Pastikan backend berjalan.</p>
        <button type="button" className="btn btn-soft btn-sm" onClick={loadData}>Coba lagi</button>
      </div>
    );
  }

  const stats = data.stats ?? {};
  const toefl = data.toefl ?? {};
  const analitik = data.analitik ?? {};
  const tren = analitik.tren_pendaftaran ?? [];
  const pendapatan = analitik.pendapatan ?? [];
  const tahapPembayaran = analitik.tahap_pembayaran ?? [];
  const kelas = data.kelas ?? [];
  const totalPendaftaran = tren.reduce((sum, item) => sum + item.jumlah, 0);
  const totalPendapatan = pendapatan.reduce((sum, item) => sum + Number(item.total), 0);
  const pendaftaranPerLayanan = LAYANAN_PENDAFTARAN.map((service) => ({
    ...service,
    value: tren.reduce((sum, item) => sum + item[service.key], 0),
  }));
  const kehadiranTersedia = kelas.filter((item) => item.kehadiran !== null);

  const statItems = [
    {
      label: 'Pendaftaran 8 minggu',
      value: totalPendaftaran,
      hint: 'Pelatihan, TOEFL, dan penerjemahan',
      icon: 'users',
    },
    {
      label: 'Pendapatan 6 bulan',
      value: formatRupiah(totalPendapatan),
      hint: 'Pembayaran terverifikasi lintas layanan',
      icon: 'wallet',
    },
    {
      label: 'Okupansi kelas',
      value: analitik.okupansi?.persen == null ? '—' : `${analitik.okupansi.persen}%`,
      hint: `${analitik.okupansi?.terisi ?? 0} dari ${analitik.okupansi?.kuota ?? 0} kursi`,
      icon: 'book',
    },
    {
      label: 'Kehadiran rata-rata',
      value: stats.rerata_kehadiran == null ? '—' : `${stats.rerata_kehadiran}%`,
      hint: `${stats.kelas_aktif ?? 0} kelas aktif`,
      icon: 'checkCircle',
    },
    {
      label: 'Sesi TOEFL aktif',
      value: toefl.sesi_aktif ?? 0,
      hint: `${toefl.peserta_terverifikasi ?? 0} peserta terverifikasi`,
      icon: 'graduation',
    },
    {
      label: 'Pembayaran menunggu',
      value: stats.pembayaran_menunggu ?? 0,
      hint: 'Bukti pembayaran perlu diverifikasi',
      icon: 'alert',
    },
  ];

  const handleDownloadPdf = async () => {
    const today = new Date().toISOString().slice(0, 10);
    await unduhPdf({
      filename: `laporan-analitik-upt-bahasa-${today}.pdf`,
      title: 'Laporan Analitik Lintas Layanan — UPT Bahasa UNIDHA',
      landscape: true,
      metaLeft: [
        ['Pendaftaran 8 Minggu', `${totalPendaftaran} pendaftaran`],
        ['Pendapatan 6 Bulan', formatRupiah(totalPendapatan)],
        ['Okupansi Kelas', `${analitik.okupansi?.persen ?? 0}% (${analitik.okupansi?.terisi ?? 0}/${analitik.okupansi?.kuota ?? 0} kursi)`],
      ],
      metaRight: [
        ['Kehadiran Rata-rata', stats.rerata_kehadiran == null ? '—' : `${stats.rerata_kehadiran}% (${stats.kelas_aktif ?? 0} kelas aktif)`],
        ['Sesi TOEFL Aktif', `${toefl.sesi_aktif ?? 0} sesi (${toefl.peserta_terverifikasi ?? 0} peserta terverifikasi)`],
        ['Pembayaran Menunggu', `${stats.pembayaran_menunggu ?? 0} bukti bayar`],
      ],
      headers: ['Bulan', 'Pendapatan Terverifikasi'],
      rows: pendapatan.map((item) => [item.label, formatRupiah(item.total)]),
    });
  };

  return (
    <div style={{ paddingBottom: 72 }}>
      <PageHeader
        eyebrow="Admin UPT / Laporan"
        title="Analitik"
        subtitle="Tren pendaftaran, pendapatan, pembayaran, okupansi kelas, dan kehadiran lintas layanan."
        action={(
          <button type="button" className="btn btn-outline btn-sm" onClick={handleDownloadPdf}>
            <Icon name="download" size={15} /> Unduh PDF
          </button>
        )}
      />

      <section className="stat-grid monitoring-plt-stat-grid" aria-label="Ringkasan analitik">
        {statItems.map((item) => (
          <div key={item.label} className="stat-card">
            <div className="stat-top">
              <span className="icon-tile icon-tile-sm"><Icon name={item.icon} size={17} /></span>
              <span className="stat-label">{item.label}</span>
            </div>
            <p className="stat-value">{item.value}</p>
            <p className="stat-hint">{item.hint}</p>
          </div>
        ))}
      </section>

      <div className="dash-grid cols-2" style={{ alignItems: 'stretch' }}>
        <ChartCard
          title="Tren pendaftaran dan ajuan"
          subtitle="8 minggu terakhir · seluruh layanan"
          icon="chart"
          table={{
            columns: ['Minggu mulai', 'Pelatihan', 'TOEFL', 'Penerjemahan', 'Total'],
            rows: tren.map((item) => [
              formatTanggal(item.minggu),
              item.pelatihan,
              item.toefl,
              item.penerjemahan,
              item.jumlah,
            ]),
          }}
        >
          <ColumnChart
            data={tren.map((item) => ({
              label: tanggalPendek(item.minggu),
              value: item.jumlah,
              tip: `Pelatihan ${item.pelatihan}, TOEFL ${item.toefl}, Penerjemahan ${item.penerjemahan}`,
            }))}
            label="Tren pendaftaran dan ajuan per minggu"
          />
        </ChartCard>

        <ChartCard
          title="Pendapatan terverifikasi"
          subtitle="6 bulan terakhir · semua layanan"
          icon="wallet"
          table={{
            columns: ['Bulan', 'Pendapatan'],
            rows: pendapatan.map((item) => [item.label, formatRupiah(item.total)]),
          }}
        >
          <ColumnChart
            data={pendapatan.map((item) => ({ label: item.label, value: Number(item.total) }))}
            format={rupiahRingkas}
            label="Grafik pendapatan terverifikasi enam bulan terakhir"
          />
        </ChartCard>
      </div>

      <div className="dash-grid cols-2" style={{ alignItems: 'stretch' }}>
        <ChartCard
          title="Kontribusi pendaftaran per layanan"
          subtitle="Akumulasi dari tren 8 minggu terakhir"
          icon="chart"
          table={{
            columns: ['Layanan', 'Pendaftaran/ajuan'],
            rows: pendaftaranPerLayanan.map((item) => [item.label, item.value]),
          }}
        >
          <SegmentedBar
            label="Kontribusi pendaftaran per layanan"
            format={(value) => `${value} pendaftaran`}
            parts={pendaftaranPerLayanan}
          />
        </ChartCard>

        <ChartCard
          title="Tahapan pembayaran"
          subtitle="Tagihan lintas layanan"
          icon="wallet"
          table={{
            columns: ['Tahap', 'Jumlah tagihan', 'Total nominal'],
            rows: TAHAP_PEMBAYARAN.map((stage) => {
              const item = tahapPembayaran.find((payment) => payment.status === stage.key);
              return [stage.label, item?.jumlah ?? 0, formatRupiah(item?.total ?? 0)];
            }),
          }}
        >
          <SegmentedBar
            label="Tahapan pembayaran"
            format={(value) => `${value} tagihan`}
            parts={TAHAP_PEMBAYARAN.map((stage) => {
              const item = tahapPembayaran.find((payment) => payment.status === stage.key);
              return {
                ...stage,
                value: item?.jumlah ?? 0,
                detail: formatRupiah(item?.total ?? 0),
              };
            })}
          />
        </ChartCard>
      </div>

      <div className="dash-grid cols-2" style={{ alignItems: 'stretch' }}>
        <section className="panel">
          <header className="panel-head">
            <div className="panel-title-wrap">
              <span className="icon-tile"><Icon name="book" /></span>
              <div>
                <h2 className="panel-title">Okupansi kelas aktif</h2>
                <p className="panel-sub">Peserta terdaftar dibanding kuota kelas</p>
              </div>
            </div>
          </header>
          <p className="cell-title">
            {analitik.okupansi?.persen == null ? 'Belum ada data kuota' : `${analitik.okupansi.persen}% terisi`}
          </p>
          <MeterBar
            value={analitik.okupansi?.terisi ?? 0}
            max={analitik.okupansi?.kuota ?? 0}
            label="Okupansi seluruh kelas aktif"
          />
          <p className="panel-note">
            {analitik.okupansi?.terisi ?? 0} peserta dari total {analitik.okupansi?.kuota ?? 0} kursi.
          </p>
        </section>

        <ChartCard
          title="Kehadiran kelas dan indikator EWS"
          subtitle={`Kehadiran dari sesi presensi yang tercatat · ambang ${data.ambang_ews ?? 75}%`}
          icon="checkCircle"
          table={{
            columns: ['Kelas', 'Kehadiran', 'Pertemuan selesai'],
            rows: kelas.map((item) => [
              item.nama_kelas,
              item.kehadiran == null ? '—' : `${item.kehadiran}%`,
              `${item.pertemuan_selesai}/${item.jumlah_pertemuan}`,
            ]),
          }}
        >
          <MeterList
            ambang={data.ambang_ews ?? 75}
            emptyText="Belum ada kelas aktif."
            rows={(kehadiranTersedia.length ? kehadiranTersedia : kelas).map((item) => ({
              key: item.id_kelas,
              label: item.nama_kelas,
              value: item.kehadiran,
              sub: `${item.peserta_terverifikasi} peserta · ${item.pertemuan_selesai}/${item.jumlah_pertemuan} pertemuan selesai`,
            }))}
          />
        </ChartCard>
      </div>
    </div>
  );
}
