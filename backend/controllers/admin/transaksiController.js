const TransaksiModel = require('../../models/TransaksiModel');
const SantriModel = require('../../models/SantriModel');
const TunggakanModel = require('../../models/TunggakanModel');
const SystemSettingModel = require('../../models/SystemSetting');
const xlsx = require('xlsx');

exports.getInputTransaksi = async (req, res) => {
    try {
        const success = req.query.success === 'true';
        const error = req.query.error;
        
        // Paginasi tabel transaksi terbaru
        const page = parseInt(req.query.page) || 1;
        const limit = 1000000;
        const offset = 0;

        const search = req.query.search || '';
        const filterTanggal = {
            start: req.query.startDate || '',
            end: req.query.endDate || ''
        };
        const filterJenis = req.query.jenisTransaksi || '';

        const transaksiTerbaru = await TransaksiModel.getTransaksiPaginated(limit, offset, search, filterTanggal, filterJenis);
        const totalData = await TransaksiModel.getTotalTransaksi(search, filterTanggal, filterJenis);
        const totalPages = Math.ceil(totalData / limit);

        // KITA HAPUS getAllSantri dan getAllTunggakan agar memori aman
        // Data akan diload melalui AJAX di view input-transaksi.ejs

        let isTutupBukuStr = await SystemSettingModel.getSetting('TUTUP_BUKU');
        let isTutupBukuGlobal = isTutupBukuStr === 'true';
        const isSuperAdmin = req.admin && req.admin.role === 'super_admin';
        let isTutupBuku = isTutupBukuGlobal && !isSuperAdmin;

        res.render('input-transaksi', {
            title: 'Input Transaksi',
            activePage: 'input-transaksi',
            success,
            error,
            isTutupBuku,
            isTutupBukuGlobal,
            data: { transaksiTerbaru },
            currentPage: page,
            totalPages: totalPages,
            totalData: totalData,
            searchQuery: search,
            startDateQuery: filterTanggal.start,
            endDateQuery: filterTanggal.end,
            jenisTransaksiQuery: filterJenis
        });
    } catch (err) {
        console.error(err);
        res.status(500).send('Server Error');
    }
};

// Endpoint AJAX untuk Auto-Complete
exports.apiSearchTunggakan = async (req, res) => {
    try {
        const { tipe, q, satuanPendidikan } = req.query; // tipe: 'baru' atau 'daftar_ulang'
        const limit = 20; // Batasi 20 hasil pencarian dropdown

        if (!satuanPendidikan) {
            return res.json({ success: true, data: [] });
        }

        let results = [];
        if (tipe === 'baru') {
            results = await TunggakanModel.searchTunggakanBaruAJAX(q, limit, satuanPendidikan);
        } else if (tipe === 'daftar_ulang') {
            results = await TunggakanModel.searchTunggakanDaftarUlangAJAX(q, limit, satuanPendidikan);
        }

        res.json({ success: true, data: results });
    } catch (err) {
        console.error("Error AJAX Search Tunggakan:", err);
        res.status(500).json({ success: false, message: 'Server Error' });
    }
};

exports.postInputTransaksi = async (req, res) => {
    try {
        let isTutupBukuStr = await SystemSettingModel.getSetting('TUTUP_BUKU');
        const isSuperAdmin = req.admin && req.admin.role === 'super_admin';
        if (isTutupBukuStr === 'true' && !isSuperAdmin) {
            return res.json({ success: false, message: 'SPMB telah Tutup Buku. Input dinonaktifkan.' });
        }

        const {
            jenisTransaksi, tanggal,
            satuanPendidikan, namaSantriBaru,
            satuanPendidikanDaftarUlang, namaSantriDaftarUlang,
            satuanPendidikanPengeluaran, uraianLain,
            diterimaDari, namaPemberi,
            dibayarkanKepada, kategoriDana, kategoriDanaLainnya,
            rincianNames: reqRincianNames, rincianNominals: reqRincianNominals,
            nominal: reqNominal, metodePembayaran
        } = req.body;

        const dateStr = tanggal || new Date().toISOString().split('T')[0];

        let prefix = '';
        let nama = '';
        let uraian = '';
        let nominal = parseInt(reqNominal) || 0;
        let satuanPend = '';
        let rincianNames = [];
        let rincianNominals = [];

        // Rincian (hanya untuk pengeluaran biasanya, jika dikirim)
        if (reqRincianNames && reqRincianNominals) {
            let nArray = Array.isArray(reqRincianNames) ? reqRincianNames : [reqRincianNames];
            let vArray = Array.isArray(reqRincianNominals) ? reqRincianNominals : [reqRincianNominals];
            for (let i = 0; i < nArray.length; i++) {
                if (nArray[i]) {
                    rincianNames.push(nArray[i]);
                    rincianNominals.push(parseInt(vArray[i]) || 0);
                }
            }
        }

        const katDana = kategoriDana === 'Lainnya' ? kategoriDanaLainnya : kategoriDana;

        if (jenisTransaksi === 'Pembayaran Pendaftaran Baru') {
            prefix = 'KWI-DB';
            nama = namaSantriBaru;
            satuanPend = satuanPendidikan;
            uraian = `Pembayaran Pendaftaran Baru - ${nama}`;

            if (nominal <= 0) {
                return res.status(400).json({ success: false, message: 'Nominal pembayaran harus lebih dari Rp 0.' });
            }

            // Validasi dan update tunggakan
            const tgg = await TunggakanModel.getTunggakanByNameAndPendidikan(nama, satuanPend);
            if (!tgg) {
                return res.status(404).json({ success: false, message: 'Data tunggakan santri tidak ditemukan.' });
            }
            const sisaTunggakan = Math.max(0, Number(tgg.sisaBayar) || 0);
            if (sisaTunggakan <= 0) {
                return res.status(400).json({ success: false, message: `Tagihan santri "${nama}" sudah lunas (sisa tunggakan Rp 0).` });
            }
            if (nominal > sisaTunggakan) {
                return res.status(400).json({
                    success: false,
                    message: `Nominal pembayaran (Rp ${nominal.toLocaleString('id-ID')}) melebihi sisa tunggakan (Rp ${sisaTunggakan.toLocaleString('id-ID')}). Transaksi ditolak.`
                });
            }

            tgg.totalBayar += nominal;
            tgg.sisaBayar = tgg.totalTagihan - tgg.totalBayar;
            tgg.status = tgg.sisaBayar <= 0 ? 'Lunas' : 'Belum Lunas';
            await TunggakanModel.updateTunggakan(tgg.id, tgg);

        } else if (jenisTransaksi === 'Pembayaran Daftar Ulang') {
            prefix = 'KWI-DU';
            nama = namaSantriDaftarUlang;
            satuanPend = satuanPendidikanDaftarUlang;
            uraian = `Pembayaran Daftar Ulang - ${nama}`;

            if (nominal <= 0) {
                return res.status(400).json({ success: false, message: 'Nominal pembayaran harus lebih dari Rp 0.' });
            }

            const tgg = await TunggakanModel.getTunggakanDaftarUlangByNameAndPendidikan(nama, satuanPend);
            if (!tgg) {
                return res.status(404).json({ success: false, message: 'Data tunggakan daftar ulang santri tidak ditemukan.' });
            }
            const sisaTunggakan = Math.max(0, Number(tgg.sisaBayar) || 0);
            if (sisaTunggakan <= 0) {
                return res.status(400).json({ success: false, message: `Tagihan daftar ulang santri "${nama}" sudah lunas (sisa tunggakan Rp 0).` });
            }
            if (nominal > sisaTunggakan) {
                return res.status(400).json({
                    success: false,
                    message: `Nominal pembayaran (Rp ${nominal.toLocaleString('id-ID')}) melebihi sisa tunggakan (Rp ${sisaTunggakan.toLocaleString('id-ID')}). Transaksi ditolak.`
                });
            }

            tgg.totalBayar += nominal;
            tgg.sisaBayar = tgg.totalTagihan - tgg.totalBayar;
            tgg.status = tgg.sisaBayar <= 0 ? 'Lunas' : 'Belum Lunas';
            await TunggakanModel.updateTunggakanDaftarUlang(tgg.id, tgg);

        } else if (jenisTransaksi === 'Pemasukan') {
            prefix = 'KWI-IN';
            nama = uraianLain || ''; 
            satuanPend = ''; // Pemasukan tidak ada filter satuan pendidikan
            uraian = uraianLain || '';
        } else if (jenisTransaksi === 'Pengeluaran') {
            prefix = 'KWI-OUT';
            nama = uraianLain || '';
            satuanPend = satuanPendidikanPengeluaran || '';
            uraian = uraianLain || '';
        }

        const dateParts = dateStr.split('-');
        const month = dateParts[1];
        const year = dateParts[0];

        const transaksiTerbaru = await TransaksiModel.getAllTransaksi();
        const count = transaksiTerbaru.filter(t => t.noTransaksi.startsWith(prefix) && t.noTransaksi.includes(`/${month}/${year}`)).length + 1;
        const noTransaksi = `${prefix}/${String(count).padStart(3, '0')}/${month}/${year}`;

        await TransaksiModel.addTransaksi({
            tanggal: dateStr,
            noTransaksi,
            jenis: jenisTransaksi,
            namaSantri: nama,
            satuanPendidikan: satuanPend,
            nominal,
            rincianNames: rincianNames,
            rincianNominals: rincianNominals,
            metodePembayaran: metodePembayaran || 'Cash',
            dibayarkanKepada: dibayarkanKepada || '',
            kategoriDana: katDana || '',
            diterimaDari: diterimaDari || '',
            namaPemberi: namaPemberi || '',
            inputOleh: req.admin ? req.admin.nama : 'System'
        });

        await TransaksiModel.addLaporan({
            tanggal: dateStr,
            bulan: month,
            tahun: year,
            noTransaksi,
            uraian,
            pemasukan: (jenisTransaksi === 'Pengeluaran') ? 0 : nominal,
            pengeluaran: (jenisTransaksi === 'Pengeluaran') ? nominal : 0
        });

        res.json({ success: true, message: 'Transaksi berhasil disimpan!', noRef: noTransaksi });
    } catch (err) {
        console.error(err);
        res.status(500).send('Server Error');
    }
};

exports.deleteTransaksi = async (req, res) => {
    try {
        let isTutupBukuStr = await SystemSettingModel.getSetting('TUTUP_BUKU');
        const isSuperAdmin = req.admin && req.admin.role === 'super_admin';
        if (isTutupBukuStr === 'true' && !isSuperAdmin) {
            return res.redirect('/input-transaksi?error=Aksi+ditolak:+SPMB+telah+Tutup+Buku.');
        }

        const id = parseInt(req.params.id);
        const trx = await TransaksiModel.getTransaksiById(id);

        if (trx) {
            if (trx.jenis === 'Pembayaran Pendaftaran Baru') {
                const tgg = await TunggakanModel.getTunggakanByNameAndPendidikan(trx.namaSantri, trx.satuanPendidikan);
                if (tgg) {
                    tgg.totalBayar -= trx.nominal;
                    tgg.sisaBayar = tgg.totalTagihan - tgg.totalBayar;
                    tgg.status = tgg.sisaBayar <= 0 ? 'Lunas' : 'Belum Lunas';
                    await TunggakanModel.updateTunggakan(tgg.id, tgg);
                }
            } else if (trx.jenis === 'Pembayaran Daftar Ulang') {
                const tgg = await TunggakanModel.getTunggakanDaftarUlangByNameAndPendidikan(trx.namaSantri, trx.satuanPendidikan);
                if (tgg) {
                    tgg.totalBayar -= trx.nominal;
                    tgg.sisaBayar = tgg.totalTagihan - tgg.totalBayar;
                    tgg.status = tgg.sisaBayar <= 0 ? 'Lunas' : 'Belum Lunas';
                    await TunggakanModel.updateTunggakanDaftarUlang(tgg.id, tgg);
                }
            }

            await TransaksiModel.deleteTransaksi(id);
            
            const laporanData = await TransaksiModel.getAllLaporan();
            const lap = laporanData.find(l => l.noTransaksi === trx.noTransaksi);
            if (lap) {
                await TransaksiModel.deleteLaporanByNoTransaksi(lap.noTransaksi);
            }
        }
        res.redirect('/input-transaksi');
    } catch (err) {
        console.error(err);
        res.status(500).send('Server Error');
    }
};

exports.editTransaksi = async (req, res) => {
    try {
        let isTutupBukuStr = await SystemSettingModel.getSetting('TUTUP_BUKU');
        const isSuperAdmin = req.admin && req.admin.role === 'super_admin';
        if (isTutupBukuStr === 'true' && !isSuperAdmin) {
            return res.redirect('/input-transaksi?error=Aksi+ditolak:+SPMB+telah+Tutup+Buku.');
        }

        const id = parseInt(req.params.id);
        const { tanggal, nominal, metodePembayaran } = req.body;
        
        const trx = await TransaksiModel.getTransaksiById(id);
        if (trx) {
            const nominalBaru = parseInt(nominal) || 0;
            const wantsJson = req.xhr || (req.headers.accept && req.headers.accept.includes('json'));
            const sendReject = (msg) => {
                if (wantsJson) {
                    return res.status(400).json({ success: false, message: msg });
                }
                return res.redirect(`/input-transaksi?error=${encodeURIComponent(msg)}`);
            };

            if (nominalBaru <= 0) {
                return sendReject('Nominal transaksi harus lebih dari Rp 0.');
            }

            const selisih = nominalBaru - trx.nominal;

            if (trx.jenis === 'Pembayaran Pendaftaran Baru') {
                const tgg = await TunggakanModel.getTunggakanByNameAndPendidikan(trx.namaSantri, trx.satuanPendidikan);
                if (tgg) {
                    const maxNominal = Math.max(0, (Number(tgg.totalTagihan) || 0) - ((Number(tgg.totalBayar) || 0) - (Number(trx.nominal) || 0)));
                    if (nominalBaru > maxNominal) {
                        return sendReject(`Nominal baru (Rp ${nominalBaru.toLocaleString('id-ID')}) melebihi batas sisa tunggakan (Rp ${maxNominal.toLocaleString('id-ID')}). Edit ditolak.`);
                    }
                    tgg.totalBayar += selisih;
                    tgg.sisaBayar = tgg.totalTagihan - tgg.totalBayar;
                    tgg.status = tgg.sisaBayar <= 0 ? 'Lunas' : 'Belum Lunas';
                    await TunggakanModel.updateTunggakan(tgg.id, tgg);
                }
            } else if (trx.jenis === 'Pembayaran Daftar Ulang') {
                const tgg = await TunggakanModel.getTunggakanDaftarUlangByNameAndPendidikan(trx.namaSantri, trx.satuanPendidikan);
                if (tgg) {
                    const maxNominal = Math.max(0, (Number(tgg.totalTagihan) || 0) - ((Number(tgg.totalBayar) || 0) - (Number(trx.nominal) || 0)));
                    if (nominalBaru > maxNominal) {
                        return sendReject(`Nominal baru (Rp ${nominalBaru.toLocaleString('id-ID')}) melebihi batas sisa tunggakan (Rp ${maxNominal.toLocaleString('id-ID')}). Edit ditolak.`);
                    }
                    tgg.totalBayar += selisih;
                    tgg.sisaBayar = tgg.totalTagihan - tgg.totalBayar;
                    tgg.status = tgg.sisaBayar <= 0 ? 'Lunas' : 'Belum Lunas';
                    await TunggakanModel.updateTunggakanDaftarUlang(tgg.id, tgg);
                }
            }

            trx.nominal = nominalBaru;
            if (tanggal) trx.tanggal = tanggal;
            if (metodePembayaran) trx.metodePembayaran = metodePembayaran;

            await TransaksiModel.updateTransaksi(id, trx);

            const laporanData = await TransaksiModel.getAllLaporan();
            const lap = laporanData.find(l => l.noTransaksi === trx.noTransaksi);
            if (lap) {
                if (tanggal) {
                    lap.tanggal = tanggal;
                    const dateParts = tanggal.split('-');
                    if (dateParts.length >= 2) {
                        lap.bulan = dateParts[1];
                        lap.tahun = dateParts[0];
                    }
                }
                if (trx.jenis === 'Pengeluaran') {
                    lap.pengeluaran = nominalBaru;
                } else {
                    lap.pemasukan = nominalBaru;
                }
                await TransaksiModel.updateLaporanByNoTransaksi(lap.noTransaksi, lap);
            }
        }
        res.json({ success: true, message: 'Transaksi berhasil diperbarui!' });
    } catch (err) {
        console.error(err);
        res.status(500).send('Server Error');
    }
};

exports.exportTransaksiExcel = async (req, res) => {
    try {
        const search = req.query.search || '';
        const filterTanggal = {
            start: req.query.startDate || '',
            end: req.query.endDate || ''
        };
        const filterJenis = req.query.jenisTransaksi || '';

        const fullTransaksiData = await TransaksiModel.getAllTransaksiFiltered(search, filterTanggal, filterJenis);

        const dataToExport = fullTransaksiData.map((item, index) => ({
            'No': index + 1,
            'Tanggal': item.tanggal,
            'No. Transaksi': item.noTransaksi,
            'Jenis Transaksi': item.jenis,
            'Nama Pendaftar / Santri': item.namaSantri ? item.namaSantri.toUpperCase() : '',
            'Satuan Pendidikan': item.satuanPendidikan,
            'Nominal': item.nominal,
            'Metode Pembayaran': item.metodePembayaran,
            'Kategori Dana': item.kategoriDana,
            'Diterima Dari': item.diterimaDari,
            'Dibayarkan Kepada': item.dibayarkanKepada,
            'Nama Pemberi': item.namaPemberi ? item.namaPemberi.toUpperCase() : ''
        }));

        const ws = xlsx.utils.json_to_sheet(dataToExport);
        const wb = xlsx.utils.book_new();
        xlsx.utils.book_append_sheet(wb, ws, 'Data Transaksi');

        const buffer = xlsx.write(wb, { type: 'buffer', bookType: 'xlsx' });

        res.setHeader('Content-Disposition', `attachment; filename="Data_Transaksi.xlsx"`);
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.send(buffer);
    } catch (err) {
        console.error("Error Export Transaksi Excel:", err);
        res.status(500).send('Server Error');
    }
};
