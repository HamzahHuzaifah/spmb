const SantriModel = require('../../models/SantriModel');

exports.getSantriBaru = async (req, res) => {
    try {
        // Ambil semua data santri baru dan daftar ulang dari database SPMB
        const santriBaru = await SantriModel.getAllSantri();
        const santriDaftarUlang = await SantriModel.getAllSantriDaftarUlang();
        
        // Fungsi helper untuk menormalkan nama lembaga dan menentukan kelas default
        const formatData = (nama, lembagaRaw) => {
            let lembagaAsli = (lembagaRaw || 'Lainnya').toLowerCase();
            let lembagaNormal = 'Lainnya';
            
            // Nama kelas persis dengan apa yang diinput walisantri di SPMB (misal: "PAUDQu A")
            let kelas = lembagaRaw || 'Pendaftaran Baru';
            
            // Normalisasi nama lembaga & set kelas default
            if (lembagaAsli.includes('madrasah')) {
                lembagaNormal = 'Madrasah';
            } else if (lembagaAsli.includes('paudqu')) {
                lembagaNormal = 'PAUDQu';
            } else if (lembagaAsli.includes('tpq')) {
                lembagaNormal = 'TPQ';
            } else if (lembagaAsli.includes('mdt')) {
                lembagaNormal = 'MDT';
            }

            return {
                nama: nama ? nama.toUpperCase() : nama,
                kelas: kelas,
                lembaga: lembagaNormal
            };
        };

        // Memetakan masing-masing data dari field yang benar
        const dataBaru = santriBaru.map(s => formatData(s.nama, s.pendidikan));
        const dataDaftarUlang = santriDaftarUlang.map(s => formatData(s.nama, s.lanjutKe));

        // Menggabungkan kedua array menjadi satu
        const semuaData = [...dataBaru, ...dataDaftarUlang];

        // Mengirimkan semua data kembali ke SIKMA
        res.status(200).json(semuaData);
    } catch (error) {
        console.error('API Error /api/santri-baru:', error);
        res.status(500).json({ error: 'Terjadi kesalahan pada server saat mengambil data santri.' });
    }
};

const TunggakanModel = require('../../models/TunggakanModel');
const TransaksiModel = require('../../models/TransaksiModel');

exports.getTunggakan = async (req, res) => {
    try {
        const tunggakanBaru = await TunggakanModel.getAllTunggakan();
        const tunggakanDaftarUlang = await TunggakanModel.getAllTunggakanDaftarUlang();

        const formatData = (item, isDaftarUlang) => {
            let lembagaAsli = (item.satuanPendidikan || 'Lainnya').toLowerCase();
            let lembagaNormal = 'Lainnya';
            if (lembagaAsli.includes('madrasah')) lembagaNormal = 'Madrasah';
            else if (lembagaAsli.includes('paudqu')) lembagaNormal = 'PAUDQu';
            else if (lembagaAsli.includes('tpq')) lembagaNormal = 'TPQ';
            else if (lembagaAsli.includes('mdt')) lembagaNormal = 'MDT';

            return {
                nama: item.nama ? item.nama.toUpperCase() : 'Tanpa Nama',
                kelas: isDaftarUlang ? 'Daftar Ulang' : 'Pendaftar Baru',
                lembaga: lembagaNormal,
                nama_tagihan: isDaftarUlang ? 'Tagihan Daftar Ulang SPMB' : 'Tagihan Pendaftaran SPMB',
                satuan_pendidikan_asli: item.satuanPendidikan,
                is_daftar_ulang: isDaftarUlang,
                total: item.totalTagihan || 0,
                page: 1, // dummy page
                dibayar: item.totalBayar || 0,
                sisa: item.sisaBayar || 0
            };
        };

        const dataBaru = tunggakanBaru.filter(t => t.sisaBayar > 0).map(t => formatData(t, false));
        const dataDaftarUlang = tunggakanDaftarUlang.filter(t => t.sisaBayar > 0).map(t => formatData(t, true));

        const semuaTunggakan = [...dataBaru, ...dataDaftarUlang];
        res.status(200).json(semuaTunggakan);
    } catch (error) {
        console.error('API Error /api/tunggakan:', error);
        res.status(500).json({ error: 'Terjadi kesalahan saat mengambil data tunggakan.' });
    }
};

exports.postBayarTunggakan = async (req, res) => {
    try {
        const { no_transaksi, nama, satuan_pendidikan_asli, is_daftar_ulang, nominal, catatan, tanggal, metode } = req.body;

        if (!nama || !satuan_pendidikan_asli || !nominal) {
            return res.status(400).json({ error: 'Data tidak lengkap. Harap kirimkan nama, satuan_pendidikan_asli, dan nominal.' });
        }

        const bayar = parseInt(nominal, 10);
        if (!bayar || bayar <= 0) {
            return res.status(400).json({ success: false, error: 'Nominal pembayaran harus lebih dari Rp 0.' });
        }

        let tgg = null;
        const isDaftarUlang = is_daftar_ulang === true || is_daftar_ulang === 'true';

        if (isDaftarUlang) {
            tgg = await TunggakanModel.getTunggakanDaftarUlangByNameAndPendidikan(nama, satuan_pendidikan_asli);
        } else {
            tgg = await TunggakanModel.getTunggakanByNameAndPendidikan(nama, satuan_pendidikan_asli);
        }

        if (!tgg) {
            return res.status(404).json({ success: false, error: 'Tunggakan tidak ditemukan.' });
        }

        const sisaTunggakan = Math.max(0, Number(tgg.sisaBayar) || 0);
        if (sisaTunggakan <= 0) {
            return res.status(400).json({
                success: false,
                error: `Tagihan santri "${nama}" sudah lunas (sisa tunggakan Rp 0).`
            });
        }
        if (bayar > sisaTunggakan) {
            return res.status(400).json({
                success: false,
                error: `Nominal pembayaran (Rp ${bayar.toLocaleString('id-ID')}) melebihi sisa tunggakan (Rp ${sisaTunggakan.toLocaleString('id-ID')}). Pembayaran ditolak.`
            });
        }

        tgg.totalBayar += bayar;
        tgg.sisaBayar = tgg.totalTagihan - tgg.totalBayar;
        tgg.status = tgg.sisaBayar <= 0 ? 'Lunas' : 'Belum Lunas';

        if (isDaftarUlang) {
            await TunggakanModel.updateTunggakanDaftarUlang(tgg.id, tgg);
        } else {
            await TunggakanModel.updateTunggakan(tgg.id, tgg);
        }

        // Catat transaksi dan laporan keuangan di SPMB
        const prefix = isDaftarUlang ? 'KWI-DU' : 'KWI-DB';
        const dateStr = tanggal || new Date().toISOString().split('T')[0];
        const dateParts = dateStr.split('-');
        const year = dateParts[0];
        const month = String(dateParts[1]).padStart(2, '0');

        let finalNoTransaksi = no_transaksi;
        if (!finalNoTransaksi) {
            const transaksiTerbaru = await TransaksiModel.getAllTransaksi();
            const count = transaksiTerbaru.filter(t => t.noTransaksi && t.noTransaksi.startsWith(prefix) && t.noTransaksi.includes(`/${month}/${year}`)).length + 1;
            finalNoTransaksi = `${prefix}/${String(count).padStart(3, '0')}/${month}/${year}`;
        }

        // 1. Tambah Transaksi
        await TransaksiModel.addTransaksi({
            tanggal: dateStr,
            noTransaksi: finalNoTransaksi,
            jenis: isDaftarUlang ? 'Pembayaran Daftar Ulang' : 'Pembayaran Pendaftaran Baru',
            namaSantri: nama,
            satuanPendidikan: satuan_pendidikan_asli,
            nominal: bayar,
            metodePembayaran: metode || 'Cash',
            dibayarkanKepada: 'SIKMA',
            kategoriDana: catatan || '',
            diterimaDari: nama,
            namaPemberi: nama,
            inputOleh: 'SIKMA'
        });

        // 2. Tambah Laporan
        const uraianCatatan = catatan ? ` (${catatan})` : '';
        await TransaksiModel.addLaporan({
            tanggal: dateStr,
            bulan: month,
            tahun: year,
            noTransaksi: finalNoTransaksi,
            uraian: `Pembayaran ${isDaftarUlang ? 'Daftar Ulang' : 'Pendaftaran Baru'} - ${nama} (via SIKMA)${uraianCatatan}`,
            pemasukan: bayar,
            pengeluaran: 0
        });

        res.status(200).json({ success: true, message: 'Pembayaran tunggakan berhasil diproses.', data: tgg });
    } catch (error) {
        console.error('API Error /api/bayar-tunggakan:', error);
        res.status(500).json({ error: 'Terjadi kesalahan saat memproses pembayaran.' });
    }
};

exports.postDeleteTunggakan = async (req, res) => {
    try {
        const { no_transaksi, nama } = req.body;
        if (!no_transaksi) return res.status(400).json({ error: 'no_transaksi wajib dikirim' });

        // Cari semua transaksi di SPMB yang cocok dengan no_transaksi (dan nama jika dikirim)
        const allTransaksi = await TransaksiModel.getAllTransaksi();
        const matchingTransaksi = allTransaksi.filter(t =>
            t.noTransaksi === no_transaksi &&
            (!nama || (t.namaSantri && t.namaSantri.toUpperCase() === nama.toUpperCase()))
        );

        for (const transaksi of matchingTransaksi) {
            // Reverse tunggakan (hanya untuk transaksi pembayaran santri)
            const isDaftarUlang = transaksi.jenis === 'Pembayaran Daftar Ulang';
            const isPembayaranSantri = isDaftarUlang || transaksi.jenis === 'Pembayaran Pendaftaran Baru';
            let tgg;
            if (!isPembayaranSantri) {
                // Pemasukan / Pengeluaran Madrasah: tidak ada tunggakan yang perlu dikembalikan
            } else if (isDaftarUlang) {
                tgg = await TunggakanModel.getTunggakanDaftarUlangByNameAndPendidikan(transaksi.namaSantri, transaksi.satuanPendidikan);
                if (tgg) {
                    tgg.totalBayar -= transaksi.nominal;
                    tgg.sisaBayar = tgg.totalTagihan - tgg.totalBayar;
                    tgg.status = tgg.sisaBayar <= 0 ? 'Lunas' : 'Belum Lunas';
                    await TunggakanModel.updateTunggakanDaftarUlang(tgg.id, tgg);
                }
            } else {
                tgg = await TunggakanModel.getTunggakanByNameAndPendidikan(transaksi.namaSantri, transaksi.satuanPendidikan);
                if (tgg) {
                    tgg.totalBayar -= transaksi.nominal;
                    tgg.sisaBayar = tgg.totalTagihan - tgg.totalBayar;
                    tgg.status = tgg.sisaBayar <= 0 ? 'Lunas' : 'Belum Lunas';
                    await TunggakanModel.updateTunggakan(tgg.id, tgg);
                }
            }
            await TransaksiModel.deleteTransaksi(transaksi.id);
        }

        // Tetap hapus baris laporan yang cocok meski record transaksi sudah hilang sebelumnya
        const allLaporan = await TransaksiModel.getAllLaporan();
        const targetNames = matchingTransaksi.map(t => t.namaSantri).filter(Boolean);
        if (nama) targetNames.push(nama);

        const matchingLaporan = allLaporan.filter(l => {
            if (l.noTransaksi !== no_transaksi) return false;
            if (targetNames.length === 0) return true;
            return targetNames.some(n => l.uraian && l.uraian.toUpperCase().includes(n.toUpperCase()));
        });

        for (const laporan of matchingLaporan) {
            await TransaksiModel.deleteLaporan(laporan.id);
        }

        res.status(200).json({ success: true, message: 'Transaksi berhasil dihapus dari SPMB' });
    } catch (error) {
        console.error('API Error /api/delete-tunggakan:', error);
        res.status(500).json({ error: 'Terjadi kesalahan saat menghapus sinkronisasi' });
    }
};

exports.postEditTunggakan = async (req, res) => {
    try {
        const { no_transaksi, nominal_lama, nominal_baru, tanggal_baru } = req.body;
        if (!no_transaksi) return res.status(400).json({ error: 'no_transaksi wajib dikirim' });

        const allTransaksi = await TransaksiModel.getAllTransaksi();
        const transaksi = allTransaksi.find(t => t.noTransaksi === no_transaksi);

        if (transaksi) {
            const nomBaru = parseInt(nominal_baru, 10) || 0;
            const nomLama = parseInt(nominal_lama, 10) || Number(transaksi.nominal) || 0;
            if (nomBaru <= 0) {
                return res.status(400).json({ success: false, error: 'Nominal baru harus lebih dari Rp 0.' });
            }

            const selisih = nomBaru - nomLama;

            // Sesuaikan tunggakan (hanya untuk transaksi pembayaran santri)
            const isDaftarUlang = transaksi.jenis === 'Pembayaran Daftar Ulang';
            const isPembayaranSantri = isDaftarUlang || transaksi.jenis === 'Pembayaran Pendaftaran Baru';
            let tgg;
            if (!isPembayaranSantri) {
                // Pemasukan / Pengeluaran Madrasah: tidak menyentuh tunggakan
            } else if (isDaftarUlang) {
                tgg = await TunggakanModel.getTunggakanDaftarUlangByNameAndPendidikan(transaksi.namaSantri, transaksi.satuanPendidikan);
                if (tgg) {
                    const maxNominal = Math.max(0, (Number(tgg.totalTagihan) || 0) - ((Number(tgg.totalBayar) || 0) - nomLama));
                    if (nomBaru > maxNominal) {
                        return res.status(400).json({
                            success: false,
                            error: `Nominal baru (Rp ${nomBaru.toLocaleString('id-ID')}) melebihi batas sisa tunggakan (Rp ${maxNominal.toLocaleString('id-ID')}). Edit ditolak.`
                        });
                    }
                    tgg.totalBayar += selisih;
                    tgg.sisaBayar = tgg.totalTagihan - tgg.totalBayar;
                    tgg.status = tgg.sisaBayar <= 0 ? 'Lunas' : 'Belum Lunas';
                    await TunggakanModel.updateTunggakanDaftarUlang(tgg.id, tgg);
                }
            } else {
                tgg = await TunggakanModel.getTunggakanByNameAndPendidikan(transaksi.namaSantri, transaksi.satuanPendidikan);
                if (tgg) {
                    const maxNominal = Math.max(0, (Number(tgg.totalTagihan) || 0) - ((Number(tgg.totalBayar) || 0) - nomLama));
                    if (nomBaru > maxNominal) {
                        return res.status(400).json({
                            success: false,
                            error: `Nominal baru (Rp ${nomBaru.toLocaleString('id-ID')}) melebihi batas sisa tunggakan (Rp ${maxNominal.toLocaleString('id-ID')}). Edit ditolak.`
                        });
                    }
                    tgg.totalBayar += selisih;
                    tgg.sisaBayar = tgg.totalTagihan - tgg.totalBayar;
                    tgg.status = tgg.sisaBayar <= 0 ? 'Lunas' : 'Belum Lunas';
                    await TunggakanModel.updateTunggakan(tgg.id, tgg);
                }
            }

            // Update Transaksi
            const tUpdateData = { ...transaksi, nominal: nomBaru };
            if (tanggal_baru) tUpdateData.tanggal = tanggal_baru;
            await TransaksiModel.updateTransaksi(transaksi.id, tUpdateData);

            // Update Laporan
            const allLaporan = await TransaksiModel.getAllLaporan();
            const laporan = allLaporan.find(l => l.noTransaksi === no_transaksi);
            if (laporan) {
                const lUpdateData = transaksi.jenis === 'Pengeluaran'
                    ? { ...laporan, pengeluaran: nominal_baru }
                    : { ...laporan, pemasukan: nominal_baru };
                if (tanggal_baru) {
                    lUpdateData.tanggal = tanggal_baru;
                    const dateParts = tanggal_baru.split('-');
                    lUpdateData.tahun = dateParts[0];
                    lUpdateData.bulan = dateParts[1];
                }
                await TransaksiModel.updateLaporan(laporan.id, lUpdateData);
            }
        }
        res.status(200).json({ success: true, message: 'Transaksi berhasil diupdate di SPMB' });
    } catch (error) {
        console.error('API Error /api/edit-tunggakan:', error);
        res.status(500).json({ error: 'Terjadi kesalahan saat edit sinkronisasi' });
    }
};

const SystemSettingModel = require('../../models/SystemSetting');

exports.getStatusBuku = async (req, res) => {
    try {
        let isTutupBukuStr = await SystemSettingModel.getSetting('TUTUP_BUKU');
        let isTutupBuku = isTutupBukuStr === 'true';
        res.status(200).json({ success: true, isTutupBuku: isTutupBuku });
    } catch (error) {
        console.error('API Error /api/status-buku:', error);
        res.status(500).json({ success: false, error: 'Terjadi kesalahan' });
    }
};

exports.getSaldoPanitiaSpmb = async (req, res) => {
    try {
        const allLaporan = await TransaksiModel.getAllLaporan();
        
        // Filter Laporan Internal SPMB (bukan via SIKMA)
        const laporanInternal = allLaporan.filter(l => l.uraian && !l.uraian.includes('(via SIKMA)'));
        
        let totalPemasukan = 0;
        let totalPengeluaran = 0;
        
        laporanInternal.forEach(l => {
            totalPemasukan += (parseFloat(l.pemasukan) || 0);
            totalPengeluaran += (parseFloat(l.pengeluaran) || 0);
        });
        
        const saldoFisikPanitia = totalPemasukan - totalPengeluaran;
        
        res.status(200).json({ success: true, saldo_fisik_panitia: saldoFisikPanitia });
    } catch (error) {
        console.error('API Error /api/saldo-panitia-spmb:', error);
        res.status(500).json({ error: 'Terjadi kesalahan saat menghitung saldo panitia SPMB.' });
    }
};

exports.postPemasukanZiswaf = async (req, res) => {
    try {
        const {
            no_transaksi,
            nominal,
            uraian,
            keterangan,
            satuan_pendidikan,
            is_daftar_ulang,
            tanggal,
            metode,
            nama_pemberi
        } = req.body;

        const amount = parseInt(nominal, 10);
        if (!amount || amount <= 0) {
            return res.status(400).json({ success: false, error: 'Nominal wajib diisi dan harus lebih dari 0.' });
        }

        const dateStr = tanggal || new Date().toISOString().split('T')[0];
        const dateParts = dateStr.split('-');
        if (dateParts.length !== 3) {
            return res.status(400).json({ success: false, error: 'Format tanggal tidak valid. Gunakan YYYY-MM-DD.' });
        }
        const [year, monthRaw] = dateParts;
        const month = String(monthRaw).padStart(2, '0');

        const allTransaksi = await TransaksiModel.getAllTransaksi();

        if (no_transaksi) {
            const existing = allTransaksi.find(t => t.noTransaksi === no_transaksi);
            if (existing) {
                return res.status(200).json({
                    success: true,
                    duplicate: true,
                    message: 'Transaksi Ziswaf dengan no_transaksi tersebut sudah tercatat di SPMB.',
                    no_transaksi
                });
            }
        }

        let finalNoTransaksi = no_transaksi;
        if (!finalNoTransaksi) {
            const prefix = 'KWI-IN';
            const count = allTransaksi.filter(t => t.noTransaksi && t.noTransaksi.startsWith(prefix) && t.noTransaksi.includes(`/${month}/${year}`)).length + 1;
            finalNoTransaksi = `${prefix}/${String(count).padStart(3, '0')}/${month}/${year}`;
        }

        let baseUraian = (uraian || keterangan || 'Pencairan Subsidi Ziswaf JIC').trim();
        if (!baseUraian.toLowerCase().includes('ziswaf')) {
            baseUraian = `Ziswaf - ${baseUraian}`;
        }

        const isDaftarUlang = is_daftar_ulang === true || is_daftar_ulang === 'true';
        if (isDaftarUlang) {
            const lowerUraian = baseUraian.toLowerCase();
            if (!lowerUraian.includes('daftar ulang') && !lowerUraian.includes('lama') && !lowerUraian.includes('du')) {
                baseUraian += ' (Daftar Ulang)';
            }
        }

        const satuanPend = satuan_pendidikan ? String(satuan_pendidikan).trim() : '';

        await TransaksiModel.addTransaksi({
            tanggal: dateStr,
            noTransaksi: finalNoTransaksi,
            jenis: 'Pemasukan',
            namaSantri: baseUraian,
            satuanPendidikan: satuanPend,
            nominal: amount,
            metodePembayaran: metode || 'Transfer',
            dibayarkanKepada: 'SIKMA',
            kategoriDana: 'Subsidi SPP Beasiswa Ziswaf',
            diterimaDari: nama_pemberi || 'Ziswaf JIC',
            namaPemberi: nama_pemberi || 'Ziswaf JIC',
            inputOleh: 'SIKMA'
        });

        await TransaksiModel.addLaporan({
            tanggal: dateStr,
            bulan: month,
            tahun: year,
            noTransaksi: finalNoTransaksi,
            uraian: `${baseUraian} (via SIKMA)`,
            pemasukan: amount,
            pengeluaran: 0
        });

        res.status(200).json({
            success: true,
            message: 'Pemasukan Ziswaf berhasil disinkronkan ke SPMB.',
            no_transaksi: finalNoTransaksi,
            nominal: amount
        });
    } catch (error) {
        console.error('API Error /api/pemasukan-ziswaf:', error);
        res.status(500).json({ success: false, error: 'Terjadi kesalahan saat menyinkronkan pemasukan Ziswaf.' });
    }
};

// Sinkronisasi opsional Pemasukan / Pengeluaran Madrasah dari SIKMA ke Tabel SIKMA di Laporan SPMB.
// Tidak menyentuh tabel tunggakan santri, dan tetap berjalan walau SPMB sudah Tutup Buku.
exports.postSyncTransaksiSikma = async (req, res) => {
    try {
        const { no_transaksi, jenis, uraian, nominal, tanggal, metode, satuan_pendidikan, pihak } = req.body;

        const jenisNormal = String(jenis || '').toLowerCase() === 'pengeluaran' ? 'Pengeluaran' : (String(jenis || '').toLowerCase() === 'pemasukan' ? 'Pemasukan' : null);
        if (!jenisNormal) {
            return res.status(400).json({ success: false, error: "jenis wajib 'Pemasukan' atau 'Pengeluaran'." });
        }
        if (!no_transaksi) {
            return res.status(400).json({ success: false, error: 'no_transaksi wajib dikirim.' });
        }
        const amount = parseInt(nominal, 10);
        if (!amount || amount <= 0) {
            return res.status(400).json({ success: false, error: 'Nominal wajib diisi dan harus lebih dari 0.' });
        }

        const dateStr = tanggal || new Date().toISOString().split('T')[0];
        const dateParts = dateStr.split('-');
        if (dateParts.length !== 3) {
            return res.status(400).json({ success: false, error: 'Format tanggal tidak valid. Gunakan YYYY-MM-DD.' });
        }
        const year = dateParts[0];
        const month = String(dateParts[1]).padStart(2, '0');

        const allTransaksi = await TransaksiModel.getAllTransaksi();
        if (allTransaksi.find(t => t.noTransaksi === no_transaksi)) {
            return res.status(200).json({ success: true, duplicate: true, message: 'Transaksi sudah tercatat di SPMB.', no_transaksi });
        }

        const uraianFinal = (uraian || (jenisNormal === 'Pemasukan' ? 'Pemasukan Madrasah' : 'Pengeluaran Madrasah')).trim();
        const isPemasukan = jenisNormal === 'Pemasukan';

        await TransaksiModel.addTransaksi({
            tanggal: dateStr,
            noTransaksi: no_transaksi,
            jenis: jenisNormal,
            namaSantri: uraianFinal,
            satuanPendidikan: satuan_pendidikan || '',
            nominal: amount,
            metodePembayaran: metode || 'Cash',
            dibayarkanKepada: isPemasukan ? 'SIKMA' : (pihak || ''),
            kategoriDana: isPemasukan ? 'Pemasukan Madrasah (SIKMA)' : 'Pengeluaran Madrasah (SIKMA)',
            diterimaDari: isPemasukan ? (pihak || '') : '',
            namaPemberi: isPemasukan ? (pihak || '') : '',
            inputOleh: 'SIKMA'
        });

        await TransaksiModel.addLaporan({
            tanggal: dateStr,
            bulan: month,
            tahun: year,
            noTransaksi: no_transaksi,
            uraian: `${uraianFinal} (via SIKMA)`,
            pemasukan: isPemasukan ? amount : 0,
            pengeluaran: isPemasukan ? 0 : amount
        });

        res.status(200).json({ success: true, message: `${jenisNormal} berhasil dicatat di Tabel SIKMA SPMB.`, no_transaksi });
    } catch (error) {
        console.error('API Error /api/sync-transaksi-sikma:', error);
        res.status(500).json({ success: false, error: 'Terjadi kesalahan saat sinkronisasi transaksi SIKMA.' });
    }
};
