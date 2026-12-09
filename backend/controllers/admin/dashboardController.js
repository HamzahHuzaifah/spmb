const SantriModel = require('../../models/SantriModel');
const TagihanModel = require('../../models/TagihanModel');
const TunggakanModel = require('../../models/TunggakanModel');
const TransaksiModel = require('../../models/TransaksiModel');
const xlsx = require('xlsx');

async function generateDashboardStats(startDate, endDate, year = 'ALL') {
    let santriData = await SantriModel.getAllSantri();
    let santriDaftarUlangData = await SantriModel.getAllSantriDaftarUlang();
    let tagihanData = await TagihanModel.getAllTagihan();
    let tagihanDaftarUlangData = await TagihanModel.getAllTagihanDaftarUlang();
    let tunggakanData = await TunggakanModel.getAllTunggakan();
    let tunggakanDaftarUlangData = await TunggakanModel.getAllTunggakanDaftarUlang();
    
    // Filter out 'Mundur' students from global stats
    santriData = santriData.filter(s => s.status_santri !== 'Mundur');
    santriDaftarUlangData = santriDaftarUlangData.filter(s => s.status_santri !== 'Mundur');

    // Filter berdasarkan Tahun Ajaran jika dipilih (bukan 'ALL')
    if (year && year !== 'ALL') {
        const startYear = year.includes('/') ? year.split('/')[0] : year;
        const matchesYear = (item) => {
            if (item.nomorPendaftaran) {
                return item.nomorPendaftaran.includes(`/${startYear}/`);
            }
            if (item.timestamp) {
                return item.timestamp.startsWith(startYear);
            }
            return false;
        };
        santriData = santriData.filter(matchesYear);
        santriDaftarUlangData = santriDaftarUlangData.filter(matchesYear);
    }

    const activeNamesBaru = new Set(santriData.map(s => s.nama));
    const activeNamesLama = new Set(santriDaftarUlangData.map(s => s.nama));
    
    tagihanData = tagihanData.filter(t => activeNamesBaru.has(t.nama));
    tunggakanData = tunggakanData.filter(t => activeNamesBaru.has(t.nama));
    tagihanDaftarUlangData = tagihanDaftarUlangData.filter(t => activeNamesLama.has(t.nama));
    tunggakanDaftarUlangData = tunggakanDaftarUlangData.filter(t => activeNamesLama.has(t.nama));

    const filterTanggal = { start: startDate, end: endDate };

    if (startDate && endDate) {
        santriData = santriData.filter(s => {
            if (!s.timestamp) return false;
            const tDate = s.timestamp.substring(0, 10);
            return tDate >= startDate && tDate <= endDate;
        });
        santriDaftarUlangData = santriDaftarUlangData.filter(s => {
            if (!s.timestamp) return false;
            const tDate = s.timestamp.substring(0, 10);
            return tDate >= startDate && tDate <= endDate;
        });

        const validNamesBaru = new Set(santriData.map(s => s.nama));
        const validNamesLama = new Set(santriDaftarUlangData.map(s => s.nama));

        tagihanData = tagihanData.filter(t => validNamesBaru.has(t.nama));
        tunggakanData = tunggakanData.filter(t => validNamesBaru.has(t.nama));
        tagihanDaftarUlangData = tagihanDaftarUlangData.filter(t => validNamesLama.has(t.nama));
        tunggakanDaftarUlangData = tunggakanDaftarUlangData.filter(t => validNamesLama.has(t.nama));
    }

    const targetPendapatanBaruNoZiswaf = tagihanData.reduce((sum, item) => sum + (Number(item.totalTagihan) || 0), 0);
    const targetPendapatanLamaNoZiswaf = tagihanDaftarUlangData.reduce((sum, item) => sum + (Number(item.totalTagihan) || 0), 0);
    
    const countBeasiswaBaru = santriData.filter(s => s.jalurPendaftaran === 'Beasiswa Dhuafa' || s.jalurPendaftaran === 'Beasiswa Yatim/Piatu').length;
    const countBeasiswaLama = santriDaftarUlangData.filter(s => s.jalurPendaftaran === 'Beasiswa Dhuafa' || s.jalurPendaftaran === 'Beasiswa Yatim/Piatu').length;
    
    const totalSantriBeasiswa = countBeasiswaBaru + countBeasiswaLama;
    const targetDanaZiswaf = totalSantriBeasiswa * 150000;
    
    const realisasiZiswaf = await TransaksiModel.getRealisasiZiswafGlobal(filterTanggal);
    const overallRealisasiZiswaf = await TransaksiModel.getRealisasiZiswafGlobal();
    const tunggakanZiswaf = Math.max(0, targetDanaZiswaf - overallRealisasiZiswaf);
    
    const totalTargetPendapatan = targetPendapatanBaruNoZiswaf + targetPendapatanLamaNoZiswaf + targetDanaZiswaf;
    
    const tunggakanBaruNoZiswaf = tunggakanData.reduce((sum, item) => sum + Math.max(0, Number(item.sisaBayar) || 0), 0);
    const tunggakanLamaNoZiswaf = tunggakanDaftarUlangData.reduce((sum, item) => sum + Math.max(0, Number(item.sisaBayar) || 0), 0);
    const totalTunggakan = tunggakanBaruNoZiswaf + tunggakanLamaNoZiswaf + tunggakanZiswaf;
    
    const totalPemasukanGlobal = await TransaksiModel.getTotalPemasukanGlobal(filterTanggal);

    // Helper alokasi proporsional untuk sisa dana Ziswaf umum (gelondongan / via SIKMA tanpa unit spesifik)
    const allocateZiswafPool = (poolAmount, needs) => {
        const allocations = new Array(needs.length).fill(0);
        const totalNeed = needs.reduce((sum, n) => sum + n, 0);
        if (poolAmount <= 0 || totalNeed <= 0) return allocations;

        if (poolAmount >= totalNeed) {
            return needs.slice();
        }

        let allocatedSum = 0;
        const remainders = [];
        for (let i = 0; i < needs.length; i++) {
            if (needs[i] <= 0) continue;
            const exact = (poolAmount * needs[i]) / totalNeed;
            const base = Math.min(needs[i], Math.floor(exact));
            allocations[i] = base;
            allocatedSum += base;
            remainders.push({ index: i, frac: exact - base });
        }

        let leftover = Math.min(poolAmount, totalNeed) - allocatedSum;
        remainders.sort((a, b) => b.frac - a.frac);
        for (const item of remainders) {
            if (leftover <= 0) break;
            const idx = item.index;
            if (allocations[idx] < needs[idx]) {
                allocations[idx] += 1;
                leftover -= 1;
            }
        }

        return allocations;
    };

    const prepareUnitRaw = async (unitPrefix, tghData, tggData, isBaru) => {
        const tagihanGroup = tghData.filter(t => t.satuanPendidikan && t.satuanPendidikan.startsWith(unitPrefix));
        const tunggakanGroup = tggData.filter(t => t.satuanPendidikan && t.satuanPendidikan.startsWith(unitPrefix));

        const jumlahSantri = tagihanGroup.length;
        let countBeasiswaUnit = 0;
        if (isBaru) {
            countBeasiswaUnit = santriData.filter(s =>
                (s.jalurPendaftaran === 'Beasiswa Dhuafa' || s.jalurPendaftaran === 'Beasiswa Yatim/Piatu') &&
                s.pendidikan && s.pendidikan.startsWith(unitPrefix)
            ).length;
        } else {
            countBeasiswaUnit = santriDaftarUlangData.filter(s =>
                (s.jalurPendaftaran === 'Beasiswa Dhuafa' || s.jalurPendaftaran === 'Beasiswa Yatim/Piatu') &&
                s.lanjutKe && s.lanjutKe.startsWith(unitPrefix)
            ).length;
        }

        const targetZiswafUnit = countBeasiswaUnit * 150000;
        const directRealisasiZiswaf = await TransaksiModel.getRealisasiZiswafByUnit(unitPrefix, isBaru, filterTanggal);
        const directOverallRealisasiZiswaf = await TransaksiModel.getRealisasiZiswafByUnit(unitPrefix, isBaru);
        const regularTagihan = tagihanGroup.reduce((sum, item) => sum + (Number(item.totalTagihan) || 0), 0);
        const regularTunggakan = tunggakanGroup.reduce((sum, item) => sum + Math.max(0, Number(item.sisaBayar) || 0), 0);
        const regularBayarUnit = await TransaksiModel.getRealisasiBayarByUnit(unitPrefix, isBaru, filterTanggal);
        const pengeluaran = await TransaksiModel.getPengeluaranByUnit(unitPrefix, filterTanggal);

        return {
            jumlahSantri,
            targetZiswafUnit,
            directRealisasiZiswaf,
            directOverallRealisasiZiswaf,
            regularTagihan,
            regularTunggakan,
            regularBayarUnit,
            pengeluaran
        };
    };

    const unitRaws = [
        await prepareUnitRaw('PAUDQu', tagihanData, tunggakanData, true),
        await prepareUnitRaw('TPQ', tagihanData, tunggakanData, true),
        await prepareUnitRaw('MDT', tagihanData, tunggakanData, true),
        await prepareUnitRaw('PAUDQu', tagihanDaftarUlangData, tunggakanDaftarUlangData, false),
        await prepareUnitRaw('TPQ', tagihanDaftarUlangData, tunggakanDaftarUlangData, false),
        await prepareUnitRaw('MDT', tagihanDaftarUlangData, tunggakanDaftarUlangData, false)
    ];

    const sumDirectRealisasiZiswaf = unitRaws.reduce((sum, u) => sum + u.directRealisasiZiswaf, 0);
    const sumDirectOverallZiswaf = unitRaws.reduce((sum, u) => sum + u.directOverallRealisasiZiswaf, 0);

    const unallocatedRealisasiZiswaf = Math.max(0, realisasiZiswaf - sumDirectRealisasiZiswaf);
    const unallocatedOverallZiswaf = Math.max(0, overallRealisasiZiswaf - sumDirectOverallZiswaf);

    const allocRealisasiZiswaf = allocateZiswafPool(
        unallocatedRealisasiZiswaf,
        unitRaws.map(u => Math.max(0, u.targetZiswafUnit - u.directRealisasiZiswaf))
    );
    const allocOverallZiswaf = allocateZiswafPool(
        unallocatedOverallZiswaf,
        unitRaws.map(u => Math.max(0, u.targetZiswafUnit - u.directOverallRealisasiZiswaf))
    );

    const buildUnitStats = (raw, extraRealisasiZiswaf, extraOverallZiswaf) => {
        const realisasiZiswafUnit = raw.directRealisasiZiswaf + extraRealisasiZiswaf;
        const overallRealisasiZiswafUnit = raw.directOverallRealisasiZiswaf + extraOverallZiswaf;
        const tunggakanZiswafUnit = Math.max(0, raw.targetZiswafUnit - overallRealisasiZiswafUnit);

        const totalTagihan = raw.regularTagihan + raw.targetZiswafUnit;
        const totalBayar = raw.regularBayarUnit + realisasiZiswafUnit;
        const tunggakan = raw.regularTunggakan + tunggakanZiswafUnit;
        const saldo = totalBayar - raw.pengeluaran;

        const persenTunggakan = totalTagihan > 0 ? (tunggakan / totalTagihan) * 100 : 0;
        const persenBayar = totalTagihan > 0 ? (totalBayar / totalTagihan) * 100 : 0;

        return {
            jumlahSantri: raw.jumlahSantri,
            totalTagihan,
            totalBayar,
            tunggakan,
            pengeluaran: raw.pengeluaran,
            saldo,
            persenTunggakan: persenTunggakan.toFixed(2) + '%',
            persenBayar: persenBayar.toFixed(2) + '%'
        };
    };

    const baruPAUDQu = buildUnitStats(unitRaws[0], allocRealisasiZiswaf[0], allocOverallZiswaf[0]);
    const baruTPQ = buildUnitStats(unitRaws[1], allocRealisasiZiswaf[1], allocOverallZiswaf[1]);
    const baruMDT = buildUnitStats(unitRaws[2], allocRealisasiZiswaf[2], allocOverallZiswaf[2]);

    const lamaPAUDQu = buildUnitStats(unitRaws[3], allocRealisasiZiswaf[3], allocOverallZiswaf[3]);
    const lamaTPQ = buildUnitStats(unitRaws[4], allocRealisasiZiswaf[4], allocOverallZiswaf[4]);
    const lamaMDT = buildUnitStats(unitRaws[5], allocRealisasiZiswaf[5], allocOverallZiswaf[5]);

    const madrasahBaru = {
        jumlahSantri: baruPAUDQu.jumlahSantri + baruTPQ.jumlahSantri + baruMDT.jumlahSantri,
        totalTagihan: baruPAUDQu.totalTagihan + baruTPQ.totalTagihan + baruMDT.totalTagihan,
        totalBayar: baruPAUDQu.totalBayar + baruTPQ.totalBayar + baruMDT.totalBayar,
        tunggakan: baruPAUDQu.tunggakan + baruTPQ.tunggakan + baruMDT.tunggakan,
        pengeluaran: baruPAUDQu.pengeluaran + baruTPQ.pengeluaran + baruMDT.pengeluaran,
        saldo: (baruPAUDQu.totalBayar + baruTPQ.totalBayar + baruMDT.totalBayar) - (baruPAUDQu.pengeluaran + baruTPQ.pengeluaran + baruMDT.pengeluaran)
    };
    madrasahBaru.persenTunggakan = madrasahBaru.totalTagihan > 0 ? ((madrasahBaru.tunggakan / madrasahBaru.totalTagihan) * 100).toFixed(2) + '%' : '0.00%';
    madrasahBaru.persenBayar = madrasahBaru.totalTagihan > 0 ? ((madrasahBaru.totalBayar / madrasahBaru.totalTagihan) * 100).toFixed(2) + '%' : '0.00%';

    const madrasahLama = {
        jumlahSantri: lamaPAUDQu.jumlahSantri + lamaTPQ.jumlahSantri + lamaMDT.jumlahSantri,
        totalTagihan: lamaPAUDQu.totalTagihan + lamaTPQ.totalTagihan + lamaMDT.totalTagihan,
        totalBayar: lamaPAUDQu.totalBayar + lamaTPQ.totalBayar + lamaMDT.totalBayar,
        tunggakan: lamaPAUDQu.tunggakan + lamaTPQ.tunggakan + lamaMDT.tunggakan,
        pengeluaran: lamaPAUDQu.pengeluaran + lamaTPQ.pengeluaran + lamaMDT.pengeluaran,
        saldo: (lamaPAUDQu.totalBayar + lamaTPQ.totalBayar + lamaMDT.totalBayar) - (lamaPAUDQu.pengeluaran + lamaTPQ.pengeluaran + lamaMDT.pengeluaran)
    };
    madrasahLama.persenTunggakan = madrasahLama.totalTagihan > 0 ? ((madrasahLama.tunggakan / madrasahLama.totalTagihan) * 100).toFixed(2) + '%' : '0.00%';
    madrasahLama.persenBayar = madrasahLama.totalTagihan > 0 ? ((madrasahLama.totalBayar / madrasahLama.totalTagihan) * 100).toFixed(2) + '%' : '0.00%';

    const madrasahTotal = {
        jumlahSantri: madrasahBaru.jumlahSantri + madrasahLama.jumlahSantri,
        totalTagihan: madrasahBaru.totalTagihan + madrasahLama.totalTagihan,
        totalBayar: madrasahBaru.totalBayar + madrasahLama.totalBayar,
        tunggakan: madrasahBaru.tunggakan + madrasahLama.tunggakan,
        pengeluaran: madrasahBaru.pengeluaran + madrasahLama.pengeluaran, 
        saldo: madrasahBaru.totalBayar + madrasahLama.totalBayar - (madrasahBaru.pengeluaran + madrasahLama.pengeluaran)
    };
    madrasahTotal.persenTunggakan = madrasahTotal.totalTagihan > 0 ? ((madrasahTotal.tunggakan / madrasahTotal.totalTagihan) * 100).toFixed(2) + '%' : '0.00%';
    madrasahTotal.persenBayar = madrasahTotal.totalTagihan > 0 ? ((madrasahTotal.totalBayar / madrasahTotal.totalTagihan) * 100).toFixed(2) + '%' : '0.00%';

    const countKelas = (dataArray, key) => {
        let counts = {
            'PAUDQu A': 0, 'PAUDQu B': 0, 
            'TPQ A': 0, 'TPQ B': 0, 'TPQ C': 0,
            'MDT 1': 0, 'MDT 2': 0, 'MDT 3': 0, 'MDT 4': 0
        };
        dataArray.forEach(item => {
            let k = item[key];
            if (counts[k] !== undefined) counts[k]++;
        });
        return counts;
    };

    const rekapBaru = countKelas(santriData, 'pendidikan');
    const rekapLama = countKelas(santriDaftarUlangData, 'lanjutKe');

    const pengeluaranRekap = await TransaksiModel.getPengeluaranRekap(filterTanggal);

    // -- New Chart Data --
    let currentYear = new Date().getFullYear();
    if (year && year !== 'ALL') {
        const startYear = year.includes('/') ? year.split('/')[0] : year;
        currentYear = parseInt(startYear) || currentYear;
    } else if (startDate) {
        currentYear = new Date(startDate).getFullYear();
    }
    const trendBulanan = await TransaksiModel.getPemasukanTrendBulanan(currentYear);
    
    // Format trend to array of 12 months (Jan-Dec)
    const trendArray = new Array(12).fill(0);
    trendBulanan.forEach(item => {
        if (item.bulan >= 1 && item.bulan <= 12) {
            trendArray[item.bulan - 1] = Number(item.total);
        }
    });

    const pengeluaranKategori = await TransaksiModel.getPengeluaranKategori(filterTanggal);
    
    const countJalur = (dataArray) => {
        let stats = {};
        dataArray.forEach(s => {
            let j = s.jalurPendaftaran || 'Reguler';
            if (!stats[j]) stats[j] = 0;
            stats[j]++;
        });
        return stats;
    };
    const jalurStatsBaru = countJalur(santriData);
    const jalurStatsLama = countJalur(santriDaftarUlangData);
    // -- End New Chart Data --

    return {
        tunggakanData,
        tunggakanDaftarUlangData,
        dashboardStats: {
            totalPemasukanGlobal,
            totalTunggakan,
            totalTargetPendapatan,
            madrasahTotal,
            madrasahBaru,
            madrasahLama,
            baru: { PAUDQu: baruPAUDQu, TPQ: baruTPQ, MDT: baruMDT },
            lama: { PAUDQu: lamaPAUDQu, TPQ: lamaTPQ, MDT: lamaMDT },
            rekapBaru,
            rekapLama,
            pengeluaranRekap,
            trendArray,
            pengeluaranKategori,
            jalurStatsBaru,
            jalurStatsLama,
            ziswafStats: {
                santriBaru: countBeasiswaBaru,
                santriLama: countBeasiswaLama,
                totalSantri: totalSantriBeasiswa,
                targetDana: targetDanaZiswaf,
                realisasiBayar: realisasiZiswaf,
                sisaTunggakan: tunggakanZiswaf
            }
        }
    };
}

exports.getDashboard = async (req, res) => {
    try {
        const page = parseInt(req.query.page) || 1;
        const limit = 1000000;
        const offset = 0;

        const startDate = req.query.startDate || '';
        const endDate = req.query.endDate || '';
        const filterTanggal = { start: startDate, end: endDate };
        const year = req.selectedTahunAjaran || 'ALL';

        const { tunggakanData, tunggakanDaftarUlangData, dashboardStats } = await generateDashboardStats(startDate, endDate, year);

        const transaksiTerbaru = await TransaksiModel.getTransaksiPaginated(limit, offset, '', filterTanggal, '');
        const totalData = await TransaksiModel.getTotalTransaksi('', filterTanggal, '');
        const totalPages = Math.ceil(totalData / limit);

        res.render('dashboard', { 
            data: { transaksiTerbaru },
            currentPage: page,
            totalPages: totalPages,
            totalData: totalData,
            startDateQuery: startDate,
            endDateQuery: endDate,
            tunggakanList: tunggakanData,
            tunggakanDaftarUlangList: tunggakanDaftarUlangData,
            dashboardStats: dashboardStats
        });
    } catch (err) {
        console.error(err);
        res.status(500).send('Server Error');
    }
};

exports.getPengeluaranDetailApi = async (req, res) => {
    try {
        const unit = req.query.unit || '';
        const startDate = req.query.startDate || '';
        const endDate = req.query.endDate || '';
        const filterTanggal = { start: startDate, end: endDate };

        const list = await TransaksiModel.getPengeluaranDetailByUnit(unit, filterTanggal);
        res.json({ success: true, data: list, unit });
    } catch (err) {
        console.error(err);
        res.status(500).json({ success: false, message: 'Gagal mengambil detail pengeluaran' });
    }
};

exports.exportDashboardExcel = async (req, res) => {
    try {
        const startDate = req.query.startDate || '';
        const endDate = req.query.endDate || '';
        const year = req.selectedTahunAjaran || 'ALL';

        const { dashboardStats } = await generateDashboardStats(startDate, endDate, year);

        const wb = xlsx.utils.book_new();

        // Sheet 1: Ringkasan Utama
        const wsRingkasanData = [
            { 'Indikator': 'Total Pendapatan (Realisasi)', 'Nilai': dashboardStats.totalPemasukanGlobal },
            { 'Indikator': 'Total Tunggakan', 'Nilai': dashboardStats.totalTunggakan },
            { 'Indikator': 'Total Target Pendapatan', 'Nilai': dashboardStats.totalTargetPendapatan },
            { 'Indikator': '', 'Nilai': '' },
            { 'Indikator': 'Ziswaf - Total Santri Beasiswa', 'Nilai': dashboardStats.ziswafStats.totalSantri },
            { 'Indikator': 'Ziswaf - Target Dana', 'Nilai': dashboardStats.ziswafStats.targetDana },
            { 'Indikator': 'Ziswaf - Realisasi', 'Nilai': dashboardStats.ziswafStats.realisasiBayar },
            { 'Indikator': 'Ziswaf - Tunggakan', 'Nilai': dashboardStats.ziswafStats.sisaTunggakan }
        ];
        const wsRingkasan = xlsx.utils.json_to_sheet(wsRingkasanData);
        xlsx.utils.book_append_sheet(wb, wsRingkasan, 'Ringkasan Utama');

        // Helper for mapping unit to row
        const mapUnitToRow = (unitName, data) => ({
            'Unit': unitName,
            'Jumlah Santri': data.jumlahSantri,
            'Total Tagihan': data.totalTagihan,
            'Total Bayar': data.totalBayar,
            'Tunggakan': data.tunggakan,
            'Pengeluaran': data.pengeluaran,
            'Saldo': data.saldo,
            '% Tunggakan': data.persenTunggakan,
            '% Bayar': data.persenBayar
        });

        // Sheet 2: Rincian Unit Baru & Lama
        const wsUnitData = [
            { 'Unit': '--- SANTRI BARU ---' },
            mapUnitToRow('PAUDQu', dashboardStats.baru.PAUDQu),
            mapUnitToRow('TPQ', dashboardStats.baru.TPQ),
            mapUnitToRow('MDT', dashboardStats.baru.MDT),
            mapUnitToRow('TOTAL SANTRI BARU', dashboardStats.madrasahBaru),
            { 'Unit': '' },
            { 'Unit': '--- SANTRI DAFTAR ULANG ---' },
            mapUnitToRow('PAUDQu', dashboardStats.lama.PAUDQu),
            mapUnitToRow('TPQ', dashboardStats.lama.TPQ),
            mapUnitToRow('MDT', dashboardStats.lama.MDT),
            mapUnitToRow('TOTAL DAFTAR ULANG', dashboardStats.madrasahLama),
            { 'Unit': '' },
            { 'Unit': '--- KESELURUHAN MADRASAH ---' },
            mapUnitToRow('GRAND TOTAL', dashboardStats.madrasahTotal)
        ];
        const wsUnit = xlsx.utils.json_to_sheet(wsUnitData);
        xlsx.utils.book_append_sheet(wb, wsUnit, 'Rincian Unit');

        // Sheet 3: Rekapitulasi Kelas
        const wsKelasData = [
            { 'Kelas': '--- SANTRI BARU ---', 'Jumlah': '' },
            ...Object.keys(dashboardStats.rekapBaru).map(k => ({ 'Kelas': k, 'Jumlah': dashboardStats.rekapBaru[k] })),
            { 'Kelas': '', 'Jumlah': '' },
            { 'Kelas': '--- SANTRI DAFTAR ULANG ---', 'Jumlah': '' },
            ...Object.keys(dashboardStats.rekapLama).map(k => ({ 'Kelas': k, 'Jumlah': dashboardStats.rekapLama[k] }))
        ];
        const wsKelas = xlsx.utils.json_to_sheet(wsKelasData);
        xlsx.utils.book_append_sheet(wb, wsKelas, 'Rekap Kelas');

        // Sheet 4: Rekapitulasi Pengeluaran
        let wsPengeluaranData = [];
        if (dashboardStats.pengeluaranRekap && dashboardStats.pengeluaranRekap.length > 0) {
            wsPengeluaranData = dashboardStats.pengeluaranRekap.map(p => ({
                'Kategori / Uraian': p.uraian,
                'Total Pengeluaran': p.totalPengeluaran
            }));
        } else {
            wsPengeluaranData = [{ 'Kategori / Uraian': 'Tidak ada data pengeluaran', 'Total Pengeluaran': 0 }];
        }
        const wsPengeluaran = xlsx.utils.json_to_sheet(wsPengeluaranData);
        xlsx.utils.book_append_sheet(wb, wsPengeluaran, 'Rekap Pengeluaran');

        const buffer = xlsx.write(wb, { type: 'buffer', bookType: 'xlsx' });

        const filename = startDate && endDate ? `Dashboard_Keuangan_${startDate}_to_${endDate}.xlsx` : `Dashboard_Keuangan_Global.xlsx`;

        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.send(buffer);
    } catch (err) {
        console.error("Error Export Dashboard Excel:", err);
        res.status(500).send('Server Error');
    }
};
