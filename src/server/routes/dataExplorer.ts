import { Router, Request, Response } from "express";
import { prisma } from "../../lib/prisma.js";
import { requireAuth, requireMaster } from "../middleware.js";

const router = Router();

// Hanya akun tingkat MASTER yang diizinkan mengakses data mentah & analisa data explorer
router.use(requireAuth, requireMaster);

const ALLOWED_SORT_FIELDS = new Set(["tanggal", "subtotal", "labaRugi", "qty", "diskon", "hpp"]);

function parsePositiveInt(val: unknown): number | null {
  if (val === undefined || val === null || val === "") return null;
  const n = parseInt(String(val), 10);
  return Number.isInteger(n) && n > 0 ? n : NaN;
}

function buildWhereAndOrder(query: Request["query"]) {
  const { from, to, outletId, employeeId, itemGroup, importId, type, anomaly, search, sortBy, sortDir } = query;

  const where: any = {};

  const parsedOutletId = parsePositiveInt(outletId);
  if (Number.isNaN(parsedOutletId)) return { error: "outletId tidak valid" };
  if (parsedOutletId !== null) where.outletId = parsedOutletId;

  const parsedEmployeeId = parsePositiveInt(employeeId);
  if (Number.isNaN(parsedEmployeeId)) return { error: "employeeId tidak valid" };
  if (parsedEmployeeId !== null) where.employeeId = parsedEmployeeId;

  const parsedImportId = parsePositiveInt(importId);
  if (Number.isNaN(parsedImportId)) return { error: "importId tidak valid" };
  if (parsedImportId !== null) where.importId = parsedImportId;

  if (type === "RETUR") where.isRetur = true;
  if (type === "SALE") where.isRetur = false;

  if (anomaly === "LOSS") {
    where.labaRugi = { lt: 0 };
  } else if (anomaly === "DISCOUNT") {
    where.diskon = { gt: 0 };
  } else if (anomaly === "RETUR") {
    where.isRetur = true;
  }

  if (itemGroup && String(itemGroup).trim()) {
    where.item = {
      ...(where.item || {}),
      itemGroup: String(itemGroup).trim(),
    };
  }

  if (from || to) {
    where.tanggal = {};
    if (from) {
      const fromD = new Date(String(from));
      if (Number.isNaN(fromD.getTime())) return { error: "Format tanggal 'from' tidak valid" };
      where.tanggal.gte = fromD;
    }
    if (to) {
      const toD = new Date(String(to));
      if (Number.isNaN(toD.getTime())) return { error: "Format tanggal 'to' tidak valid" };
      where.tanggal.lte = toD;
    }
  }

  if (search && String(search).trim()) {
    const q = String(search).trim();
    where.OR = [
      { noTransaksi: { contains: q, mode: "insensitive" } },
      { customer: { contains: q, mode: "insensitive" } },
      { item: { name: { contains: q, mode: "insensitive" } } },
      { item: { code: { contains: q, mode: "insensitive" } } },
      { employee: { name: { contains: q, mode: "insensitive" } } },
    ];
  }

  const safeSortBy = ALLOWED_SORT_FIELDS.has(String(sortBy)) ? String(sortBy) : "tanggal";
  const safeSortDir = String(sortDir) === "asc" ? "asc" : "desc";
  const orderBy: any[] =
    safeSortBy === "tanggal"
      ? [{ tanggal: safeSortDir }, { id: safeSortDir }]
      : [{ [safeSortBy]: safeSortDir }, { tanggal: "desc" }, { id: "desc" }];

  return { where, orderBy };
}

// GET /api/data-explorer - Rich sale exploration, summary, filter options, & pivot analytics
router.get("/", async (req: Request, res: Response) => {
  try {
    const { page = "1", limit = "50" } = req.query;
    const built = buildWhereAndOrder(req.query);
    if ("error" in built) {
      return res.status(400).json({ error: built.error });
    }
    const { where, orderBy } = built;

    const pageNum = Math.max(1, parseInt(String(page), 10) || 1);
    const take = Math.min(200, Math.max(10, parseInt(String(limit), 10) || 50));
    const skip = (pageNum - 1) * take;

    const [
      total,
      rows,
      summaryAggregate,
      returAggregate,
      lossCount,
      analyticsRows,
      outlets,
      employees,
      itemGroupRows,
      imports,
    ] = await Promise.all([
      prisma.sale.count({ where }),
      prisma.sale.findMany({
        where,
        include: {
          outlet: { select: { id: true, name: true, branch: true } },
          item: { select: { id: true, code: true, name: true, itemGroup: true, brand: true } },
          employee: { select: { id: true, name: true } },
          import: { select: { id: true, filename: true, uploadedAt: true } },
        },
        orderBy,
        skip,
        take,
      }),
      prisma.sale.aggregate({
        where,
        _sum: {
          subtotal: true,
          hpp: true,
          labaRugi: true,
          qty: true,
          diskon: true,
        },
        _avg: {
          subtotal: true,
        },
      }),
      prisma.sale.aggregate({
        where: { ...where, isRetur: true },
        _count: { id: true },
        _sum: { subtotal: true },
      }),
      prisma.sale.count({
        where: { ...where, labaRugi: { lt: 0 } },
      }),
      prisma.sale.findMany({
        where,
        select: {
          noTransaksi: true,
          jamBuat: true,
          customer: true,
          qty: true,
          subtotal: true,
          hpp: true,
          labaRugi: true,
          diskon: true,
          employee: { select: { name: true } },
          item: { select: { itemGroup: true } },
        },
      }),
      prisma.outlet.findMany({
        where: { isHidden: false },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      }),
      prisma.employee.findMany({
        where: { isHidden: false },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      }),
      prisma.item.findMany({
        where: { itemGroup: { not: null } },
        select: { itemGroup: true },
        distinct: ["itemGroup"],
        orderBy: { itemGroup: "asc" },
      }),
      prisma.importBatch.findMany({
        where: { type: "SALES" },
        select: { id: true, filename: true, uploadedAt: true },
        orderBy: { uploadedAt: "desc" },
        take: 30,
      }),
    ]);

    // Compute single-pass pivot analytics
    const uniqueTrxSet = new Set<string>();
    const hourMap = new Map<string, { hour: string; omzet: number; laba: number; qty: number; trxSet: Set<string> }>();
    const categoryMap = new Map<string, { category: string; omzet: number; hpp: number; laba: number; qty: number; rows: number }>();
    const employeeMap = new Map<string, { name: string; omzet: number; laba: number; qty: number; diskon: number; trxSet: Set<string> }>();
    const customerMap = new Map<string, { customer: string; omzet: number; laba: number; qty: number; trxSet: Set<string> }>();

    for (const r of analyticsRows) {
      uniqueTrxSet.add(r.noTransaksi);
      const omzet = Number(r.subtotal);
      const hpp = Number(r.hpp);
      const laba = Number(r.labaRugi);
      const qty = Number(r.qty);
      const diskon = Number(r.diskon);

      // Hourly breakdown
      const hourRaw = (r.jamBuat || "00:00").split(":")[0]?.padStart(2, "0") || "00";
      const hourLabel = `${hourRaw}:00`;
      if (!hourMap.has(hourLabel)) {
        hourMap.set(hourLabel, { hour: hourLabel, omzet: 0, laba: 0, qty: 0, trxSet: new Set() });
      }
      const hEntry = hourMap.get(hourLabel)!;
      hEntry.omzet += omzet;
      hEntry.laba += laba;
      hEntry.qty += qty;
      hEntry.trxSet.add(r.noTransaksi);

      // Category breakdown
      const cat = r.item?.itemGroup || "Tanpa Kategori";
      if (!categoryMap.has(cat)) {
        categoryMap.set(cat, { category: cat, omzet: 0, hpp: 0, laba: 0, qty: 0, rows: 0 });
      }
      const cEntry = categoryMap.get(cat)!;
      cEntry.omzet += omzet;
      cEntry.hpp += hpp;
      cEntry.laba += laba;
      cEntry.qty += qty;
      cEntry.rows += 1;

      // Employee breakdown
      const emp = r.employee?.name || "Tidak Diketahui";
      if (!employeeMap.has(emp)) {
        employeeMap.set(emp, { name: emp, omzet: 0, laba: 0, qty: 0, diskon: 0, trxSet: new Set() });
      }
      const eEntry = employeeMap.get(emp)!;
      eEntry.omzet += omzet;
      eEntry.laba += laba;
      eEntry.qty += qty;
      eEntry.diskon += diskon;
      eEntry.trxSet.add(r.noTransaksi);

      // Customer breakdown
      const cust = (r.customer || "").trim() || "Pelanggan Umum";
      if (!customerMap.has(cust)) {
        customerMap.set(cust, { customer: cust, omzet: 0, laba: 0, qty: 0, trxSet: new Set() });
      }
      const custEntry = customerMap.get(cust)!;
      custEntry.omzet += omzet;
      custEntry.laba += laba;
      custEntry.qty += qty;
      custEntry.trxSet.add(r.noTransaksi);
    }

    const totalOmzet = Number(summaryAggregate._sum.subtotal || 0);
    const totalHpp = Number(summaryAggregate._sum.hpp || 0);
    const totalLaba = Number(summaryAggregate._sum.labaRugi || 0);
    const totalQty = Number(summaryAggregate._sum.qty || 0);
    const totalDiskon = Number(summaryAggregate._sum.diskon || 0);
    const uniqueTransactions = uniqueTrxSet.size;

    const byHour = Array.from(hourMap.values())
      .map((h) => ({ hour: h.hour, omzet: h.omzet, laba: h.laba, qty: h.qty, trxCount: h.trxSet.size }))
      .sort((a, b) => a.hour.localeCompare(b.hour));

    const byCategory = Array.from(categoryMap.values())
      .map((c) => ({
        ...c,
        marginPct: c.omzet !== 0 ? (c.laba / c.omzet) * 100 : 0,
      }))
      .sort((a, b) => b.omzet - a.omzet);

    const byEmployee = Array.from(employeeMap.values())
      .map((e) => ({
        name: e.name,
        omzet: e.omzet,
        laba: e.laba,
        qty: e.qty,
        diskon: e.diskon,
        trxCount: e.trxSet.size,
        marginPct: e.omzet !== 0 ? (e.laba / e.omzet) * 100 : 0,
      }))
      .sort((a, b) => b.omzet - a.omzet);

    const byCustomer = Array.from(customerMap.values())
      .map((c) => ({
        customer: c.customer,
        omzet: c.omzet,
        laba: c.laba,
        qty: c.qty,
        trxCount: c.trxSet.size,
      }))
      .sort((a, b) => b.omzet - a.omzet)
      .slice(0, 25);

    res.json({
      total,
      page: pageNum,
      totalPages: Math.ceil(total / take),
      rows,
      summary: {
        totalOmzet,
        totalHpp,
        totalLaba,
        totalQty,
        totalDiskon,
        avgOmzet: Number(summaryAggregate._avg.subtotal || 0),
        uniqueTransactions,
        avgBasketSize: uniqueTransactions > 0 ? totalOmzet / uniqueTransactions : 0,
        marginPct: totalOmzet !== 0 ? (totalLaba / totalOmzet) * 100 : 0,
        returCount: returAggregate._count.id || 0,
        returValue: Number(returAggregate._sum.subtotal || 0),
        lossCount,
      },
      analytics: {
        byHour,
        byCategory,
        byEmployee,
        byCustomer,
      },
      filterOptions: {
        outlets,
        employees,
        itemGroups: itemGroupRows.map((g) => g.itemGroup).filter(Boolean),
        imports,
      },
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/data-explorer/export - Export filtered rows (up to 15,000 rows) for Excel download
router.get("/export", async (req: Request, res: Response) => {
  try {
    const built = buildWhereAndOrder(req.query);
    if ("error" in built) {
      return res.status(400).json({ error: built.error });
    }
    const { where, orderBy } = built;

    const rows = await prisma.sale.findMany({
      where,
      include: {
        outlet: { select: { name: true } },
        item: { select: { code: true, name: true, itemGroup: true, brand: true } },
        employee: { select: { name: true } },
        import: { select: { filename: true } },
      },
      orderBy,
      take: 15000,
    });

    res.json({ rows });
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Gagal mengekspor data" });
  }
});

// DELETE /api/data-explorer - Bulk or single delete sales rows (Master only)
router.delete("/", requireAuth, requireMaster, async (req: Request, res: Response) => {
  try {
    const { ids } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ error: "Daftar ID data yang akan dihapus tidak valid" });
    }

    const numericIds = ids.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0);
    if (numericIds.length === 0) {
      return res.status(400).json({ error: "Tidak ada ID data valid yang diberikan" });
    }

    const result = await prisma.sale.deleteMany({
      where: { id: { in: numericIds } },
    });

    // Record in ActivityLog
    const userActor = req.user ? `${req.user.role}:${req.user.username}` : "MASTER";
    await prisma.activityLog.create({
      data: {
        role: userActor,
        action: "DATA_EXPLORER_DELETE",
        detail: `Menghapus ${result.count} baris transaksi penjualan dari Analisa Data`,
        ip: (req.headers["x-forwarded-for"] as string) || req.socket.remoteAddress || null,
      },
    });

    res.json({
      success: true,
      count: result.count,
      message: `Berhasil menghapus ${result.count} baris data transaksi.`,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Gagal menghapus baris transaksi" });
  }
});

export default router;
