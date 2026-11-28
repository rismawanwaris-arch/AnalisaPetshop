import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import * as xlsx from "xlsx";
import {
  Search,
  Trash2,
  AlertTriangle,
  Download,
  Clock,
  Layers,
  Users,
  Table2,
  ArrowUpDown,
  RotateCcw,
  Eye,
  X,
  FileSpreadsheet,
  Receipt,
  TrendingUp,
  Percent,
  Tag,
  Loader2,
} from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import { formatRupiah, formatNumber, formatDate } from "../lib/format.js";
import { useDateRange } from "../context/DateRangeContext.js";
import { DateRangePicker } from "../components/DateRangePicker.js";
import { useAuth } from "../context/AuthContext.js";
import { AnimatedNumber } from "../components/AnimatedNumber.js";

type TabKey = "table" | "hours" | "categories" | "employees";
type SortField = "tanggal" | "subtotal" | "labaRugi" | "qty" | "diskon" | "hpp";

export const DataExplorerPage: React.FC = () => {
  const queryClient = useQueryClient();
  const { isMaster } = useAuth();
  const { fromDate, toDate, setFromDate, setToDate, setPreset } = useDateRange();

  const [activeTab, setActiveTab] = useState<TabKey>("table");
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [anomalyFilter, setAnomalyFilter] = useState("");
  const [outletFilter, setOutletFilter] = useState("");
  const [employeeFilter, setEmployeeFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [importFilter, setImportFilter] = useState("");
  const [sortBy, setSortBy] = useState<SortField>("tanggal");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [limit, setLimit] = useState(50);
  const [page, setPage] = useState(1);

  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [detailRow, setDetailRow] = useState<any | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  const buildParams = (includePaging = true) => {
    const params = new URLSearchParams();
    if (includePaging) {
      params.append("page", String(page));
      params.append("limit", String(limit));
    }
    if (search) params.append("search", search);
    if (typeFilter) params.append("type", typeFilter);
    if (anomalyFilter) params.append("anomaly", anomalyFilter);
    if (outletFilter) params.append("outletId", outletFilter);
    if (employeeFilter) params.append("employeeId", employeeFilter);
    if (categoryFilter) params.append("itemGroup", categoryFilter);
    if (importFilter) params.append("importId", importFilter);
    if (fromDate) params.append("from", fromDate);
    if (toDate) params.append("to", toDate);
    params.append("sortBy", sortBy);
    params.append("sortDir", sortDir);
    return params;
  };

  const { data, isLoading } = useQuery({
    queryKey: [
      "data-explorer",
      page,
      limit,
      search,
      typeFilter,
      anomalyFilter,
      outletFilter,
      employeeFilter,
      categoryFilter,
      importFilter,
      sortBy,
      sortDir,
      fromDate,
      toDate,
    ],
    enabled: isMaster,
    queryFn: async () => {
      const res = await fetch(`/api/data-explorer?${buildParams(true).toString()}`);
      if (!res.ok) throw new Error("Gagal mengambil data explorer");
      return res.json();
    },
  });

  const { rows = [], total = 0, totalPages = 1, summary, analytics, filterOptions } = data || {};
  const byHour = analytics?.byHour || [];
  const byCategory = analytics?.byCategory || [];
  const byEmployee = analytics?.byEmployee || [];
  const byCustomer = analytics?.byCustomer || [];

  const deleteMutation = useMutation({
    mutationFn: async (ids: number[]) => {
      const res = await fetch("/api/data-explorer", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
      });
      const resData = await res.json();
      if (!res.ok) throw new Error(resData.error || "Gagal menghapus baris data");
      return resData;
    },
    onSuccess: (resData) => {
      alert(resData.message || "Berhasil menghapus data.");
      setSelectedIds([]);
      queryClient.invalidateQueries({ queryKey: ["data-explorer"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["targetReport"] });
      queryClient.invalidateQueries({ queryKey: ["outlets-performance"] });
      queryClient.invalidateQueries({ queryKey: ["categories-items"] });
    },
    onError: (err: any) => {
      alert(err.message || "Gagal menghapus baris data");
    },
  });

  const handleSort = (field: SortField) => {
    if (sortBy === field) {
      setSortDir((prev) => (prev === "desc" ? "asc" : "desc"));
    } else {
      setSortBy(field);
      setSortDir("desc");
    }
    setPage(1);
  };

  const handleResetFilters = () => {
    setSearch("");
    setTypeFilter("");
    setAnomalyFilter("");
    setOutletFilter("");
    setEmployeeFilter("");
    setCategoryFilter("");
    setImportFilter("");
    setSortBy("tanggal");
    setSortDir("desc");
    setPage(1);
  };

  const handleExportExcel = async () => {
    setIsExporting(true);
    try {
      const res = await fetch(`/api/data-explorer/export?${buildParams(false).toString()}`);
      if (!res.ok) throw new Error("Gagal mengambil data untuk ekspor");
      const json = await res.json();
      const exportRows: any[] = json.rows || [];
      if (exportRows.length === 0) {
        alert("Tidak ada data untuk diekspor pada filter saat ini.");
        return;
      }

      const sheetData = exportRows.map((r, idx) => {
        const sub = Number(r.subtotal || 0);
        const laba = Number(r.labaRugi || 0);
        const margin = sub !== 0 ? ((laba / sub) * 100).toFixed(1) + "%" : "0%";
        return {
          No: idx + 1,
          Tanggal: formatDate(r.tanggal),
          Jam: r.jamBuat,
          "No Transaksi": r.noTransaksi,
          Outlet: r.outlet?.name || "-",
          Pelanggan: r.customer || "Pelanggan Umum",
          "Kode Barang": r.item?.code || "-",
          "Nama Produk": r.item?.name || "-",
          Kategori: r.item?.itemGroup || "-",
          Brand: r.item?.brand || "-",
          Qty: Number(r.qty || 0),
          Satuan: r.unit || "PCS",
          "Harga Jual": Number(r.hargaJual || 0),
          Diskon: Number(r.diskon || 0),
          Subtotal: sub,
          HPP: Number(r.hpp || 0),
          "Laba Kotor": laba,
          "Margin %": margin,
          Kasir: r.employee?.name || "-",
          Tipe: r.isRetur ? "RETUR" : "SALE",
          "File Sumber Import": r.import?.filename || "-",
        };
      });

      const wb = xlsx.utils.book_new();
      const ws = xlsx.utils.json_to_sheet(sheetData);
      xlsx.utils.book_append_sheet(wb, ws, "Analisa Data");
      const filename = `AnalisaData_${fromDate || "all"}_sd_${toDate || "all"}.xlsx`;
      xlsx.writeFile(wb, filename);
    } catch (err: any) {
      alert(err.message || "Gagal mengekspor file Excel");
    } finally {
      setIsExporting(false);
    }
  };

  const handleToggleSelect = (id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const handleSelectAll = () => {
    if (!rows || rows.length === 0) return;
    const allRowIds = rows.map((r: any) => r.id);
    const allSelected = allRowIds.every((id: number) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !allRowIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...allRowIds])));
    }
  };

  const handleDeleteSelected = () => {
    if (selectedIds.length === 0) return;
    if (
      confirm(
        `PERINGATAN MASTER:\nApakah Anda yakin ingin menghapus ${selectedIds.length} baris transaksi ini secara permanen dari database?\n\nTindakan ini tidak dapat dibatalkan.`
      )
    ) {
      deleteMutation.mutate(selectedIds);
    }
  };

  const handleDeleteSingle = (r: any) => {
    if (
      confirm(
        `PERINGATAN MASTER:\nApakah Anda yakin ingin menghapus transaksi No: "${r.noTransaksi}" (${r.item?.name})?`
      )
    ) {
      deleteMutation.mutate([r.id]);
    }
  };

  if (!isMaster) {
    return (
      <div className="bg-white p-8 rounded-2xl border border-rose-200 text-center space-y-3 shadow-xs">
        <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto">
          <AlertTriangle className="w-6 h-6" />
        </div>
        <h3 className="text-base font-bold text-slate-800">Akses Ditolak: Khusus Tingkat Master</h3>
        <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
          Fitur <strong>Analisa Data</strong> hanya dapat diakses oleh akun tingkat <strong>Master</strong>.
        </p>
      </div>
    );
  }

  const hasActiveFilters =
    search || typeFilter || anomalyFilter || outletFilter || employeeFilter || categoryFilter || importFilter;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
              <Search className="w-5 h-5 text-emerald-600" />
              Analisa Data Lengkap
            </h2>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
              Khusus Master
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Audit mendalam HPP, Margin, Diskon, Jam Sibuk, Kategori, Kasir, Pelanggan, hingga sumber file import
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <DateRangePicker
            fromDate={fromDate}
            toDate={toDate}
            onFromChange={(d) => {
              setFromDate(d);
              setPage(1);
            }}
            onToChange={(d) => {
              setToDate(d);
              setPage(1);
            }}
            onPreset={(p) => {
              setPreset(p);
              setPage(1);
            }}
          />
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={isExporting || total === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition-colors cursor-pointer disabled:opacity-50"
          >
            {isExporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            <span>{isExporting ? "Mengekspor..." : "Export Excel"}</span>
          </button>
        </div>
      </div>

      {/* 6 Enriched KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs card-hover animate-fade-up stagger-1">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
            <Receipt className="w-3 h-3 text-emerald-500" /> Total Omzet
          </span>
          <div className="text-base sm:text-lg font-black text-slate-900 mt-1.5 truncate">
            <AnimatedNumber value={summary?.totalOmzet} formatter={(v) => formatRupiah(Math.round(v))} />
          </div>
          <span className="text-[10px] text-slate-500 mt-1 block tabular-nums">
            {formatNumber(summary?.uniqueTransactions || 0)} struk • Avg {formatRupiah(summary?.avgBasketSize || 0)}
          </span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs card-hover animate-fade-up stagger-2">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
            <Tag className="w-3 h-3 text-slate-500" /> Total HPP
          </span>
          <div className="text-base sm:text-lg font-black text-slate-800 mt-1.5 truncate">
            <AnimatedNumber value={summary?.totalHpp} formatter={(v) => formatRupiah(Math.round(v))} />
          </div>
          <span className="text-[10px] text-slate-500 mt-1 block tabular-nums">
            Rasio HPP:{" "}
            {summary?.totalOmzet ? ((summary.totalHpp / summary.totalOmzet) * 100).toFixed(1) : "0.0"}%
          </span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs card-hover animate-fade-up stagger-3">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
            <TrendingUp className="w-3 h-3 text-emerald-500" /> Laba Kotor
          </span>
          <div className="text-base sm:text-lg font-black text-emerald-600 mt-1.5 truncate">
            <AnimatedNumber value={summary?.totalLaba} formatter={(v) => formatRupiah(Math.round(v))} />
          </div>
          <span className="text-[10px] font-bold text-emerald-700 mt-1 block tabular-nums">
            Margin: {(summary?.marginPct || 0).toFixed(1)}%
          </span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs card-hover animate-fade-up stagger-4">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
            <Layers className="w-3 h-3 text-blue-500" /> Qty & Baris
          </span>
          <div className="text-base sm:text-lg font-black text-slate-900 mt-1.5 truncate">
            <AnimatedNumber value={summary?.totalQty} formatter={(v) => formatNumber(Math.round(v))} />{" "}
            <span className="text-xs font-semibold text-slate-400">pcs</span>
          </div>
          <span className="text-[10px] text-slate-500 mt-1 block tabular-nums">
            {formatNumber(total)} baris item tercatat
          </span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs card-hover animate-fade-up stagger-5">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
            <Percent className="w-3 h-3 text-amber-500" /> Total Diskon
          </span>
          <div className="text-base sm:text-lg font-black text-amber-600 mt-1.5 truncate">
            <AnimatedNumber value={summary?.totalDiskon} formatter={(v) => formatRupiah(Math.round(v))} />
          </div>
          <span className="text-[10px] text-slate-500 mt-1 block tabular-nums">
            Potongan harga transaksi
          </span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs card-hover animate-fade-up stagger-5">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
            <AlertTriangle className="w-3 h-3 text-rose-500" /> Retur & Rugi
          </span>
          <div className="text-base sm:text-lg font-black text-rose-600 mt-1.5 truncate tabular-nums">
            {formatNumber(summary?.returCount || 0)} Retur
          </div>
          <span className="text-[10px] text-slate-500 mt-1 block tabular-nums">
            {formatRupiah(summary?.returValue || 0)} • {formatNumber(summary?.lossCount || 0)} item rugi
          </span>
        </div>
      </div>

      {/* Quick Anomaly Pills + Multi-Filter Toolbar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs space-y-3">
        {/* Quick Pills */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-[11px] font-bold text-slate-400 mr-1">Filter Cepat:</span>
            {[
              { key: "", label: "Semua Data" },
              { key: "SALE_ONLY", label: "Penjualan Normal" },
              { key: "RETUR", label: `Retur (${summary?.returCount || 0})` },
              { key: "LOSS", label: `Laba Minus / Rugi (${summary?.lossCount || 0})` },
              { key: "DISCOUNT", label: "Ada Diskon" },
            ].map((pill) => {
              const isActive =
                (pill.key === "" && !typeFilter && !anomalyFilter) ||
                (pill.key === "SALE_ONLY" && typeFilter === "SALE" && !anomalyFilter) ||
                (pill.key !== "" && pill.key !== "SALE_ONLY" && anomalyFilter === pill.key);
              return (
                <button
                  key={pill.key || "all"}
                  type="button"
                  onClick={() => {
                    if (pill.key === "") {
                      setTypeFilter("");
                      setAnomalyFilter("");
                    } else if (pill.key === "SALE_ONLY") {
                      setTypeFilter("SALE");
                      setAnomalyFilter("");
                    } else {
                      setTypeFilter("");
                      setAnomalyFilter(pill.key);
                    }
                    setPage(1);
                  }}
                  className={`px-3 py-1 rounded-full text-[11px] font-bold border transition-all cursor-pointer ${
                    isActive
                      ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                      : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600 hover:text-rose-700 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" /> Reset Semua Filter
            </button>
          )}
        </div>

        {/* Filter Dropdowns + Search */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
          <select
            value={outletFilter}
            onChange={(e) => {
              setOutletFilter(e.target.value);
              setPage(1);
            }}
            className="text-xs border border-slate-200 rounded-xl px-3 py-2 bg-slate-50 text-slate-700 font-semibold focus:outline-none focus:ring-1 focus:ring-emerald-500"
          >
            <option value="">Semua Outlet</option>
            {filterOptions?.outlets?.map((o: any) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>

          <select
            value={employeeFilter}
            onChange={(e) => {
              setEmployeeFilter(e.target.value);
              setPage(1);
            }}
            className="text-xs border border-slate-200 rounded-xl px-3 py-2 bg-slate-50 text-slate-700 font-semibold focus:outline-none focus:ring-1 focus:ring-emerald-500"
          >
            <option value="">Semua Kasir</option>
            {filterOptions?.employees?.map((emp: any) => (
              <option key={emp.id} value={emp.id}>
                {emp.name}
              </option>
            ))}
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
            className="text-xs border border-slate-200 rounded-xl px-3 py-2 bg-slate-50 text-slate-700 font-semibold focus:outline-none focus:ring-1 focus:ring-emerald-500"
          >
            <option value="">Semua Kategori</option>
            {filterOptions?.itemGroups?.map((g: string) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>

          <select
            value={importFilter}
            onChange={(e) => {
              setImportFilter(e.target.value);
              setPage(1);
            }}
            className="text-xs border border-slate-200 rounded-xl px-3 py-2 bg-slate-50 text-slate-700 font-semibold focus:outline-none focus:ring-1 focus:ring-emerald-500"
          >
            <option value="">Semua File Import</option>
            {filterOptions?.imports?.map((imp: any) => (
              <option key={imp.id} value={imp.id}>
                {imp.filename}
              </option>
            ))}
          </select>

          <select
            value={limit}
            onChange={(e) => {
              setLimit(Number(e.target.value));
              setPage(1);
            }}
            className="text-xs border border-slate-200 rounded-xl px-3 py-2 bg-slate-50 text-slate-700 font-semibold focus:outline-none focus:ring-1 focus:ring-emerald-500"
          >
            <option value={50}>50 baris / hal</option>
            <option value={100}>100 baris / hal</option>
            <option value={200}>200 baris / hal</option>
          </select>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Cari nota, produk, pelanggan..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="w-full text-xs border border-slate-200 rounded-xl pl-8 pr-3 py-2 focus:outline-none focus:ring-1 focus:ring-emerald-500 bg-slate-50"
            />
          </div>
        </div>
      </div>

      {/* View Mode Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 overflow-x-auto">
        {[
          { key: "table", label: `Data Transaksi (${formatNumber(total)})`, icon: Table2 },
          { key: "hours", label: "Analisa Jam Sibuk", icon: Clock },
          { key: "categories", label: `Per Kategori (${byCategory.length})`, icon: Layers },
          { key: "employees", label: `Per Kasir & Pelanggan`, icon: Users },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key as TabKey)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold border-b-2 transition-all cursor-pointer whitespace-nowrap ${
                active
                  ? "border-emerald-600 text-emerald-700"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Floating Action Bar when Master selects items */}
      {activeTab === "table" && selectedIds.length > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-xs animate-fade-in">
          <div className="flex items-center gap-2.5 text-xs text-red-900 font-bold">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            <span>
              Terpilih <strong>{selectedIds.length}</strong> baris transaksi yang akan dihapus
            </span>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <button
              onClick={() => setSelectedIds([])}
              className="px-3 py-1.5 rounded-xl border border-red-200 bg-white hover:bg-red-100/50 text-red-700 font-bold transition-colors cursor-pointer"
            >
              Batalkan Pilihan
            </button>
            <button
              disabled={deleteMutation.isPending}
              onClick={handleDeleteSelected}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold transition-colors cursor-pointer shadow-xs disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{deleteMutation.isPending ? "Menghapus..." : `Hapus ${selectedIds.length} Baris`}</span>
            </button>
          </div>
        </div>
      )}

      {/* TAB 1: FULL TRANSACTION TABLE */}
      {activeTab === "table" && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          {isLoading ? (
            <div className="p-12 text-center text-xs text-slate-400">Memuat analisa data lengkap...</div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-3 px-3 w-10 text-center">
                        <input
                          type="checkbox"
                          checked={rows.length > 0 && rows.every((r: any) => selectedIds.includes(r.id))}
                          onChange={handleSelectAll}
                          className="rounded border-slate-300 text-red-600 focus:ring-red-500 w-4 h-4 cursor-pointer"
                          title="Pilih semua data pada halaman ini"
                        />
                      </th>
                      <th
                        onClick={() => handleSort("tanggal")}
                        className="py-3 px-3 cursor-pointer hover:text-slate-800 whitespace-nowrap"
                      >
                        <span className="inline-flex items-center gap-1">
                          Tanggal & Jam <ArrowUpDown className="w-3 h-3" />
                        </span>
                      </th>
                      <th className="py-3 px-3">No. Nota & Pelanggan</th>
                      <th className="py-3 px-3">Outlet & Sumber</th>
                      <th className="py-3 px-3">Produk & Kategori</th>
                      <th
                        onClick={() => handleSort("qty")}
                        className="py-3 px-3 text-right cursor-pointer hover:text-slate-800 whitespace-nowrap"
                      >
                        <span className="inline-flex items-center gap-1">
                          Qty <ArrowUpDown className="w-3 h-3" />
                        </span>
                      </th>
                      <th
                        onClick={() => handleSort("diskon")}
                        className="py-3 px-3 text-right cursor-pointer hover:text-slate-800 whitespace-nowrap"
                      >
                        <span className="inline-flex items-center gap-1">
                          Harga & Diskon <ArrowUpDown className="w-3 h-3" />
                        </span>
                      </th>
                      <th
                        onClick={() => handleSort("hpp")}
                        className="py-3 px-3 text-right cursor-pointer hover:text-slate-800 whitespace-nowrap"
                      >
                        <span className="inline-flex items-center gap-1">
                          HPP <ArrowUpDown className="w-3 h-3" />
                        </span>
                      </th>
                      <th
                        onClick={() => handleSort("subtotal")}
                        className="py-3 px-3 text-right cursor-pointer hover:text-slate-800 whitespace-nowrap"
                      >
                        <span className="inline-flex items-center gap-1">
                          Subtotal <ArrowUpDown className="w-3 h-3" />
                        </span>
                      </th>
                      <th
                        onClick={() => handleSort("labaRugi")}
                        className="py-3 px-3 text-right cursor-pointer hover:text-slate-800 whitespace-nowrap"
                      >
                        <span className="inline-flex items-center gap-1">
                          Laba & Margin <ArrowUpDown className="w-3 h-3" />
                        </span>
                      </th>
                      <th className="py-3 px-3">Kasir</th>
                      <th className="py-3 px-3 text-center">Tipe</th>
                      <th className="py-3 px-3 text-center">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.length === 0 ? (
                      <tr>
                        <td colSpan={13} className="py-12 text-center text-slate-400">
                          Tidak ada data transaksi yang cocok dengan filter ini.
                        </td>
                      </tr>
                    ) : (
                      rows.map((r: any) => {
                        const isSelected = selectedIds.includes(r.id);
                        const sub = Number(r.subtotal || 0);
                        const laba = Number(r.labaRugi || 0);
                        const diskon = Number(r.diskon || 0);
                        const marginPct = sub !== 0 ? (laba / sub) * 100 : 0;

                        return (
                          <tr
                            key={r.id}
                            className={`hover:bg-slate-50/80 transition-colors ${
                              isSelected ? "bg-red-50/40" : ""
                            }`}
                          >
                            <td className="py-2.5 px-3 text-center">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => handleToggleSelect(r.id)}
                                className="rounded border-slate-300 text-red-600 focus:ring-red-500 w-4 h-4 cursor-pointer"
                              />
                            </td>
                            <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap tabular-nums">
                              <span className="font-semibold text-slate-800">{formatDate(r.tanggal)}</span>
                              <span className="text-[10px] text-slate-400 block">{r.jamBuat || "-"}</span>
                            </td>
                            <td className="py-2.5 px-3">
                              <span className="font-mono font-bold text-slate-800 block">{r.noTransaksi}</span>
                              <span className="text-[10px] text-slate-500 block truncate max-w-[140px]">
                                {r.customer || "Pelanggan Umum"}
                              </span>
                            </td>
                            <td className="py-2.5 px-3">
                              <span className="font-semibold text-slate-700 block">{r.outlet?.name}</span>
                              <span
                                className="text-[10px] text-slate-400 block truncate max-w-[130px]"
                                title={r.import?.filename}
                              >
                                {r.import?.filename || "-"}
                              </span>
                            </td>
                            <td className="py-2.5 px-3">
                              <span className="font-bold text-slate-800 block max-w-[200px] truncate" title={r.item?.name}>
                                {r.item?.name}
                              </span>
                              <span className="text-[10px] text-slate-400 font-mono block">
                                {r.item?.code} • {r.item?.itemGroup || "-"}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-right font-bold text-slate-700 whitespace-nowrap tabular-nums">
                              {formatNumber(r.qty)}{" "}
                              <span className="text-[10px] font-normal text-slate-400">{r.unit}</span>
                            </td>
                            <td className="py-2.5 px-3 text-right whitespace-nowrap tabular-nums">
                              <span className="font-semibold text-slate-700 block">{formatRupiah(r.hargaJual)}</span>
                              {diskon > 0 ? (
                                <span className="text-[10px] font-bold text-amber-600 block">
                                  Disc -{formatRupiah(diskon)}
                                </span>
                              ) : (
                                <span className="text-[10px] text-slate-400 block">Disc 0</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-right text-slate-600 whitespace-nowrap tabular-nums">
                              {formatRupiah(r.hpp)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-black text-slate-900 whitespace-nowrap tabular-nums">
                              {formatRupiah(sub)}
                            </td>
                            <td className="py-2.5 px-3 text-right whitespace-nowrap tabular-nums">
                              <span
                                className={`font-bold block ${
                                  laba < 0 ? "text-rose-600" : "text-emerald-600"
                                }`}
                              >
                                {formatRupiah(laba)}
                              </span>
                              <span
                                className={`text-[10px] font-semibold block ${
                                  marginPct < 0 ? "text-rose-500" : "text-slate-400"
                                }`}
                              >
                                {marginPct.toFixed(1)}%
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">{r.employee?.name}</td>
                            <td className="py-2.5 px-3 text-center">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  r.isRetur ? "bg-red-100 text-red-700" : "bg-emerald-100 text-emerald-800"
                                }`}
                              >
                                {r.isRetur ? "RETUR" : "SALE"}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-center whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => setDetailRow(r)}
                                  title="Lihat rincian lengkap"
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 transition-colors cursor-pointer"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteSingle(r)}
                                  title="Hapus baris transaksi ini"
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Pagination Controls */}
              <div className="p-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <div>
                  Halaman <strong>{page}</strong> dari <strong>{totalPages || 1}</strong> ({formatNumber(total)} total
                  baris)
                </div>
                <div className="flex gap-2">
                  <button
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-medium hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                  >
                    Sebelumnya
                  </button>
                  <button
                    disabled={page >= (totalPages || 1)}
                    onClick={() => setPage((p) => p + 1)}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-medium hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                  >
                    Selanjutnya
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 2: PEAK HOURS ANALYTICS */}
      {activeTab === "hours" && (
        <div className="space-y-6">
          <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs">
            <div className="mb-4">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Clock className="w-4 h-4 text-emerald-600" /> Distribusi Penjualan per Jam (Peak Hours)
              </h3>
              <p className="text-xs text-slate-500">
                Mengetahui jam paling ramai dan menghasilkan omzet terbesar sesuai filter aktif
              </p>
            </div>
            {byHour.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-400">Belum ada data jam transaksi.</div>
            ) : (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={byHour} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="hour" fontSize={11} stroke="#94a3b8" />
                    <YAxis
                      fontSize={11}
                      stroke="#94a3b8"
                      tickFormatter={(v) => (v >= 1000000 ? `${(v / 1000000).toFixed(1)}jt` : `${(v / 1000).toFixed(0)}rb`)}
                    />
                    <Tooltip
                      formatter={(val: any, name: any) =>
                        name === "omzet"
                          ? [formatRupiah(val), "Omzet"]
                          : name === "laba"
                          ? [formatRupiah(val), "Laba"]
                          : [val, name]
                      }
                      contentStyle={{ borderRadius: "12px", border: "1px solid #e2e8f0" }}
                    />
                    <Bar dataKey="omzet" fill="#10b981" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">Jam Operasional</th>
                    <th className="py-3 px-4 text-right">Jumlah Struk</th>
                    <th className="py-3 px-4 text-right">Qty Terjual</th>
                    <th className="py-3 px-4 text-right">Total Omzet</th>
                    <th className="py-3 px-4 text-right">Total Laba</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {byHour.map((h: any) => (
                    <tr key={h.hour} className="hover:bg-slate-50/80">
                      <td className="py-2.5 px-4 font-bold text-slate-800">{h.hour}</td>
                      <td className="py-2.5 px-4 text-right tabular-nums">{formatNumber(h.trxCount)} struk</td>
                      <td className="py-2.5 px-4 text-right tabular-nums">{formatNumber(h.qty)} pcs</td>
                      <td className="py-2.5 px-4 text-right font-bold text-slate-900 tabular-nums">
                        {formatRupiah(h.omzet)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-bold text-emerald-600 tabular-nums">
                        {formatRupiah(h.laba)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: CATEGORY BREAKDOWN */}
      {activeTab === "categories" && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-100">
            <h3 className="text-sm font-bold text-slate-900">Ringkasan Performa per Kategori Produk</h3>
            <p className="text-xs text-slate-500">Analisis omzet, HPP, laba kotor, dan margin tiap grup item</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">Kategori / Grup Item</th>
                  <th className="py-3 px-4 text-right">Baris Item</th>
                  <th className="py-3 px-4 text-right">Qty</th>
                  <th className="py-3 px-4 text-right">Total HPP</th>
                  <th className="py-3 px-4 text-right">Total Omzet</th>
                  <th className="py-3 px-4 text-right">Laba Kotor</th>
                  <th className="py-3 px-4 text-right">Margin %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {byCategory.map((c: any) => (
                  <tr key={c.category} className="hover:bg-slate-50/80">
                    <td className="py-2.5 px-4 font-bold text-slate-800">{c.category}</td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-slate-500">{formatNumber(c.rows)}</td>
                    <td className="py-2.5 px-4 text-right tabular-nums font-semibold">{formatNumber(c.qty)} pcs</td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-slate-600">{formatRupiah(c.hpp)}</td>
                    <td className="py-2.5 px-4 text-right tabular-nums font-bold text-slate-900">
                      {formatRupiah(c.omzet)}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums font-bold text-emerald-600">
                      {formatRupiah(c.laba)}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums font-bold text-blue-600">
                      {c.marginPct.toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: EMPLOYEES & CUSTOMERS */}
      {activeTab === "employees" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Kasir / Pegawai */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-100">
              <h3 className="text-sm font-bold text-slate-900">Ringkasan per Kasir / Pegawai</h3>
              <p className="text-xs text-slate-500">Kontribusi penjualan, laba, dan diskon yang diberikan</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">Nama Kasir</th>
                    <th className="py-3 px-3 text-right">Struk</th>
                    <th className="py-3 px-3 text-right">Diskon</th>
                    <th className="py-3 px-4 text-right">Omzet</th>
                    <th className="py-3 px-4 text-right">Laba</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {byEmployee.map((e: any) => (
                    <tr key={e.name} className="hover:bg-slate-50/80">
                      <td className="py-2.5 px-4 font-bold text-slate-800">{e.name}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{formatNumber(e.trxCount)}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-amber-600">
                        {formatRupiah(e.diskon)}
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums font-bold text-slate-900">
                        {formatRupiah(e.omzet)}
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums font-bold text-emerald-600">
                        {formatRupiah(e.laba)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Top 25 Pelanggan */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-100">
              <h3 className="text-sm font-bold text-slate-900">Top 25 Pelanggan</h3>
              <p className="text-xs text-slate-500">Pelanggan dengan nilai belanja tertinggi pada periode ini</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">Pelanggan</th>
                    <th className="py-3 px-3 text-right">Struk</th>
                    <th className="py-3 px-3 text-right">Qty</th>
                    <th className="py-3 px-4 text-right">Total Belanja</th>
                    <th className="py-3 px-4 text-right">Laba</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {byCustomer.map((c: any) => (
                    <tr key={c.customer} className="hover:bg-slate-50/80">
                      <td className="py-2.5 px-4 font-bold text-slate-800">{c.customer}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{formatNumber(c.trxCount)}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{formatNumber(c.qty)}</td>
                      <td className="py-2.5 px-4 text-right tabular-nums font-bold text-slate-900">
                        {formatRupiah(c.omzet)}
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums font-bold text-emerald-600">
                        {formatRupiah(c.laba)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Transaction Row Detail Modal */}
      {detailRow && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-backdrop-in"
          onClick={() => setDetailRow(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden animate-scale-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/80">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Rincian Baris Transaksi</h3>
                <p className="text-[11px] font-mono text-slate-500">{detailRow.noTransaksi}</p>
              </div>
              <button
                type="button"
                onClick={() => setDetailRow(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Tanggal & Jam</span>
                  <span className="font-semibold text-slate-800">
                    {formatDate(detailRow.tanggal)} • {detailRow.jamBuat || "-"}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Outlet & Kasir</span>
                  <span className="font-semibold text-slate-800">
                    {detailRow.outlet?.name} • {detailRow.employee?.name}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Pelanggan</span>
                  <span className="font-semibold text-slate-800">{detailRow.customer || "Pelanggan Umum"}</span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Tipe Transaksi</span>
                  <span
                    className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold mt-0.5 ${
                      detailRow.isRetur ? "bg-red-100 text-red-700" : "bg-emerald-100 text-emerald-800"
                    }`}
                  >
                    {detailRow.isRetur ? "RETUR PENJUALAN" : "PENJUALAN NORMAL"}
                  </span>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Informasi Produk</span>
                <div className="font-bold text-sm text-slate-900">{detailRow.item?.name}</div>
                <div className="text-[11px] text-slate-500 font-mono">
                  Kode: {detailRow.item?.code} • Kategori: {detailRow.item?.itemGroup || "-"} • Brand:{" "}
                  {detailRow.item?.brand || "-"}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 p-3.5 rounded-xl bg-emerald-50/50 border border-emerald-200/60 tabular-nums">
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Qty & Harga</span>
                  <span className="font-bold text-slate-800">
                    {formatNumber(detailRow.qty)} {detailRow.unit} × {formatRupiah(detailRow.hargaJual)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Diskon</span>
                  <span className="font-bold text-amber-600">{formatRupiah(detailRow.diskon)}</span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Subtotal</span>
                  <span className="font-black text-slate-900">{formatRupiah(detailRow.subtotal)}</span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">HPP</span>
                  <span className="font-bold text-slate-700">{formatRupiah(detailRow.hpp)}</span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Laba Kotor</span>
                  <span
                    className={`font-black ${
                      Number(detailRow.labaRugi) < 0 ? "text-rose-600" : "text-emerald-600"
                    }`}
                  >
                    {formatRupiah(detailRow.labaRugi)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Margin</span>
                  <span className="font-bold text-blue-600">
                    {Number(detailRow.subtotal) !== 0
                      ? ((Number(detailRow.labaRugi) / Number(detailRow.subtotal)) * 100).toFixed(1)
                      : "0.0"}
                    %
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 text-[11px] text-slate-500 pt-1 border-t border-slate-100">
                <FileSpreadsheet className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>
                  Sumber Import: <strong className="text-slate-700">{detailRow.import?.filename || "-"}</strong>
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
