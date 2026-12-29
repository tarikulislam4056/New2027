import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CompanySettings,
  InstallmentScheme,
  Party,
  Product,
  SaleInvoice,
  SalesOrder,
  SrDsrHistoryEntry,
  SrDsrMember,
  UserAccount,
} from '../../types';
import { buildDispatchRows } from '../../utils/srDsrDispatch';
import { getCustomerTotalDue } from '../../utils/dueHelpers';
import { isRouteMatch } from '../../utils/routeHelpers';
import {
  Printer,
  Download,
  FileText,
  Truck,
  Users,
  MapPin,
  Wallet,
  Clock,
  BarChart3,
  X,
  Calendar,
  AlertTriangle,
  Store,
} from 'lucide-react';

export type SrDsrReportKey =
  | 'load-sheet'
  | 'sr-report'
  | 'dsr-report'
  | 'route-report'
  | 'customer-due'
  | 'pending-delivery'
  | 'cash-ledger';

interface SrDsrReportsCenterProps {
  language: 'en' | 'bn';
  companySettings: CompanySettings;
  currentUser: UserAccount | null;
  srDsrMembers: SrDsrMember[];
  srDsrHistory: SrDsrHistoryEntry[];
  salesOrders: SalesOrder[];
  saleInvoices: SaleInvoice[];
  parties: Party[];
  products: Product[];
  installmentSchemes: InstallmentScheme[];
  savedRoutes: string[];
  formatCurrency: (val: number) => string;
  showToast: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
  initialReport?: SrDsrReportKey;
  initialDateFrom?: string;
  initialDateTo?: string;
  initialRoute?: string;
  initialMemberId?: string;
  autoOpenPrint?: boolean;
  onAutoPrintHandled?: () => void;
}

interface ReportColumn {
  key: string;
  label: string;
  align?: 'left' | 'center' | 'right';
  mono?: boolean;
}

interface ReportKpi {
  label: string;
  value: string;
  tone?: 'default' | 'emerald' | 'amber' | 'rose' | 'blue';
}

interface BuiltReport {
  title: string;
  subtitle: string;
  kpis: ReportKpi[];
  columns: ReportColumn[];
  rows: Array<Record<string, string | number>>;
  totals?: Record<string, string | number>;
  csvRows: Array<Array<string | number>>;
}

const escapeCsv = (val: string | number | undefined | null): string => {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
};

const getLocalToday = (): string => new Date().toISOString().split('T')[0];

const getDaysAgo = (days: number): string => {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().split('T')[0];
};

const getMonthStart = (): string => {
  const d = new Date();
  d.setDate(1);
  return d.toISOString().split('T')[0];
};

const diffDays = (fromDateStr: string, toDateStr: string): number => {
  const a = new Date(fromDateStr);
  const b = new Date(toDateStr);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return 0;
  return Math.max(0, Math.floor((b.getTime() - a.getTime()) / (1000 * 60 * 60 * 24)));
};

export const SrDsrReportsCenter: React.FC<SrDsrReportsCenterProps> = ({
  language,
  companySettings,
  currentUser,
  srDsrMembers,
  srDsrHistory,
  salesOrders,
  saleInvoices,
  parties,
  products,
  installmentSchemes,
  savedRoutes,
  formatCurrency,
  showToast,
  initialReport = 'load-sheet',
  initialDateFrom = '',
  initialDateTo = '',
  initialRoute = 'ALL',
  initialMemberId = 'ALL',
  autoOpenPrint = false,
  onAutoPrintHandled,
}) => {
  const bn = language === 'bn';
  const todayStr = getLocalToday();

  const [activeReport, setActiveReport] = useState<SrDsrReportKey>(initialReport);
  const [dateFrom, setDateFrom] = useState<string>(initialDateFrom);
  const [dateTo, setDateTo] = useState<string>(initialDateTo);
  const [routeFilter, setRouteFilter] = useState<string>(initialRoute);
  const [memberFilter, setMemberFilter] = useState<string>(initialMemberId);
  const [loadScope, setLoadScope] = useState<'PENDING' | 'ALL'>('PENDING');
  const [onlyWithDue, setOnlyWithDue] = useState<boolean>(false);
  const [isPrintPreviewOpen, setIsPrintPreviewOpen] = useState<boolean>(false);

  React.useEffect(() => {
    setActiveReport(initialReport);
  }, [initialReport]);

  React.useEffect(() => {
    if (autoOpenPrint) {
      setIsPrintPreviewOpen(true);
      onAutoPrintHandled?.();
    }
  }, [autoOpenPrint, onAutoPrintHandled]);

  const customers = useMemo(
    () => parties.filter(p => p.type === 'CUSTOMER'),
    [parties]
  );

  const productMap = useMemo(() => {
    const map = new Map<string, Product>();
    products.forEach(p => map.set(p.id, p));
    return map;
  }, [products]);

  const allRoutes = useMemo(() => {
    const set = new Set<string>();
    const add = (r?: string | null) => {
      const t = (r || '').trim();
      if (t) set.add(t);
    };
    savedRoutes.forEach(add);
    srDsrMembers.forEach(m => add(m.routeArea));
    customers.forEach(c => add(c.routeArea));
    salesOrders.forEach(o => add(o.routeArea));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [savedRoutes, srDsrMembers, customers, salesOrders]);

  const dispatchRows = useMemo(
    () =>
      buildDispatchRows({
        salesOrders,
        saleInvoices,
        srDsrHistory,
        srDsrMembers,
        customers,
        installmentSchemes,
      }),
    [salesOrders, saleInvoices, srDsrHistory, srDsrMembers, customers, installmentSchemes]
  );

  const matchesDate = (date?: string): boolean => {
    if (!date) return true;
    if (dateFrom && date < dateFrom) return false;
    if (dateTo && date > dateTo) return false;
    return true;
  };

  const matchesRoute = (route?: string | null): boolean => {
    if (routeFilter === 'ALL') return true;
    return isRouteMatch(route, routeFilter);
  };

  const dropdownMembers = useMemo(() => {
    if (activeReport === 'sr-report') {
      return srDsrMembers.filter(m => m.role === 'SR');
    }
    if (activeReport === 'dsr-report') {
      return srDsrMembers.filter(m => m.role === 'DSR');
    }
    return srDsrMembers;
  }, [activeReport, srDsrMembers]);

  React.useEffect(() => {
    if (memberFilter !== 'ALL' && !dropdownMembers.some(m => m.id === memberFilter)) {
      setMemberFilter('ALL');
    }
  }, [dropdownMembers, memberFilter]);

  const selectedMember = useMemo(
    () => (memberFilter !== 'ALL' ? dropdownMembers.find(m => m.id === memberFilter) || null : null),
    [memberFilter, dropdownMembers]
  );

  const reportMeta: Array<{
    key: SrDsrReportKey;
    labelBn: string;
    labelEn: string;
    descBn: string;
    descEn: string;
    icon: React.FC<{ className?: string }>;
  }> = [
    {
      key: 'load-sheet',
      labelBn: 'ভ্যান লোড শিট',
      labelEn: 'Product Load Sheet',
      descBn: 'অর্ডারকৃত পণ্যের মোট পরিমাণ ও স্টক তুলনা',
      descEn: 'Total ordered qty & stock check for loading',
      icon: Truck,
    },
    {
      key: 'sr-report',
      labelBn: 'SR সেলস রিপোর্ট',
      labelEn: 'SR Sales Report',
      descBn: 'অর্ডার, ডেলিভারি, কমিশন ও টার্গেট',
      descEn: 'Orders, delivery, commission & target',
      icon: Users,
    },
    {
      key: 'dsr-report',
      labelBn: 'DSR সেটেলমেন্ট',
      labelEn: 'DSR Settlement',
      descBn: 'ডেলিভারি, আদায়, খরচ ও জমাযোগ্য নগদ',
      descEn: 'Delivery, collection, expense & net cash',
      icon: Wallet,
    },
    {
      key: 'route-report',
      labelBn: 'রুট রিপোর্ট',
      labelEn: 'Route Report',
      descBn: 'এরিয়া ভিত্তিক দোকান, অর্ডার ও বাকি',
      descEn: 'Territory-wise shops, orders & due',
      icon: MapPin,
    },
    {
      key: 'customer-due',
      labelBn: 'দোকান বাকি তালিকা',
      labelEn: 'Shop Due List',
      descBn: 'কাস্টমার ভিত্তিক বিক্রি, আদায় ও বাকি',
      descEn: 'Shop-wise sales, paid, due & creator',
      icon: Store,
    },
    {
      key: 'pending-delivery',
      labelBn: 'ডেলিভারি বাকি',
      labelEn: 'Pending Delivery',
      descBn: 'অসমাপ্ত অর্ডার ও বকেয়া দিন সংখ্যা',
      descEn: 'Undelivered orders & aging days',
      icon: Clock,
    },
    {
      key: 'cash-ledger',
      labelBn: 'ক্যাশ ও হিস্টোরি লেজার',
      labelEn: 'Activity Ledger',
      descBn: 'সকল লেনদেন ও দৈনিক হিসাব বিবরণী',
      descEn: 'Chronological orders, deliveries & cash log',
      icon: BarChart3,
    },
  ];

  const builtReport = useMemo<BuiltReport>(() => {
    const filterSubtitleParts: string[] = [];
    if (dateFrom || dateTo) {
      filterSubtitleParts.push(
        `${bn ? 'তারিখ' : 'Date'}: ${dateFrom || (bn ? 'শুরু' : 'Start')} → ${dateTo || (bn ? 'আজ' : 'Today')}`
      );
    } else {
      filterSubtitleParts.push(bn ? 'সময়সীমা: সকল তারিখ' : 'Range: All Dates');
    }
    if (routeFilter !== 'ALL') {
      filterSubtitleParts.push(`${bn ? 'রুট' : 'Route'}: ${routeFilter}`);
    }
    if (selectedMember) {
      filterSubtitleParts.push(`${selectedMember.role}: ${selectedMember.name} (${selectedMember.code})`);
    }
    const baseSubtitle = filterSubtitleParts.join(' · ');

    // 1. PRODUCT LOAD SHEET (VAN SHEET)
    if (activeReport === 'load-sheet') {
      const relevantOrders = salesOrders.filter(ord => {
        if (ord.status === 'CANCELLED') return false;
        if (loadScope === 'PENDING' && (ord.status === 'DELIVERED' || ord.status === 'CONVERTED_TO_SALE')) {
          return false;
        }
        if (!matchesDate(ord.date)) return false;
        if (!matchesRoute(ord.routeArea)) return false;
        if (memberFilter !== 'ALL' && ord.srId !== memberFilter && ord.dsrId !== memberFilter) {
          return false;
        }
        return true;
      });

      const agg = new Map<
        string,
        {
          name: string;
          unit: string;
          qty: number;
          value: number;
          orderCount: number;
          stock: number;
        }
      >();

      relevantOrders.forEach(ord => {
        (ord.items || []).forEach(item => {
          const key = item.productId || `custom:${item.name.trim().toLowerCase()}`;
          const prod = item.productId ? productMap.get(item.productId) : undefined;
          const prev = agg.get(key) || {
            name: item.nameBn && bn ? item.nameBn : item.name,
            unit: item.unit || prod?.unit || 'Pcs',
            qty: 0,
            value: 0,
            orderCount: 0,
            stock: prod ? Number(prod.stock) || 0 : -1,
          };
          prev.qty += Number(item.quantity) || 0;
          prev.value += Number(item.total) || (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0);
          prev.orderCount += 1;
          agg.set(key, prev);
        });
      });

      const items = Array.from(agg.values()).sort((a, b) => b.qty - a.qty);
      const totalQty = items.reduce((s, i) => s + i.qty, 0);
      const totalVal = items.reduce((s, i) => s + i.value, 0);
      const shortageCount = items.filter(i => i.stock >= 0 && i.qty > i.stock).length;

      const columns: ReportColumn[] = [
        { key: 'sl', label: '#', align: 'center', mono: true },
        { key: 'name', label: bn ? 'পণ্যের নাম' : 'Product Name' },
        { key: 'unit', label: bn ? 'একক' : 'Unit', align: 'center' },
        { key: 'orders', label: bn ? 'অর্ডার সংখ্যা' : 'Order Lines', align: 'center', mono: true },
        { key: 'qty', label: bn ? 'মোট লোড পরিমাণ' : 'Total Qty to Load', align: 'right', mono: true },
        { key: 'stock', label: bn ? 'বর্তমান স্টক' : 'Current Stock', align: 'right', mono: true },
        { key: 'status', label: bn ? 'স্টক অবস্থা' : 'Stock Status', align: 'center' },
        { key: 'value', label: bn ? 'আনুমানিক মূল্য' : 'Est. Value', align: 'right', mono: true },
      ];

      const rows = items.map((item, idx) => {
        const shortage = item.stock >= 0 ? Math.max(0, item.qty - item.stock) : 0;
        const statusText =
          item.stock < 0
            ? (bn ? 'কাস্টম' : 'Custom')
            : shortage > 0
              ? (bn ? `ঘাটতি ${shortage}` : `Short ${shortage}`)
              : (bn ? 'পর্যাপ্ত' : 'OK');
        return {
          sl: idx + 1,
          name: item.name,
          unit: item.unit,
          orders: item.orderCount,
          qty: item.qty,
          stock: item.stock >= 0 ? item.stock : '—',
          status: statusText,
          value: formatCurrency(item.value),
        };
      });

      return {
        title: bn
          ? `দৈনিক পণ্য লোড শিট (${loadScope === 'PENDING' ? 'ডেলিভারি বাকি অর্ডার' : 'সকল অর্ডার'})`
          : `Daily Product Load Sheet (${loadScope === 'PENDING' ? 'Pending Orders' : 'All Orders'})`,
        subtitle: baseSubtitle,
        kpis: [
          { label: bn ? 'মোট অর্ডার' : 'Total Orders', value: String(relevantOrders.length) },
          { label: bn ? 'ভিন্ন পণ্য' : 'Unique Products', value: String(items.length), tone: 'blue' },
          { label: bn ? 'মোট লোড পরিমাণ' : 'Total Units', value: String(totalQty), tone: 'emerald' },
          {
            label: bn ? 'স্টক ঘাটতি পণ্য' : 'Stock Shortages',
            value: String(shortageCount),
            tone: shortageCount > 0 ? 'rose' : 'emerald',
          },
        ],
        columns,
        rows,
        totals: {
          sl: '',
          name: bn ? 'সর্বমোট' : 'TOTAL',
          unit: '',
          orders: items.reduce((s, i) => s + i.orderCount, 0),
          qty: totalQty,
          stock: '',
          status: '',
          value: formatCurrency(totalVal),
        },
        csvRows: [
          columns.map(c => c.label),
          ...items.map((item, idx) => [
            idx + 1,
            item.name,
            item.unit,
            item.orderCount,
            item.qty,
            item.stock >= 0 ? item.stock : '',
            item.stock < 0 ? 'Custom' : item.qty > item.stock ? `Short ${item.qty - item.stock}` : 'OK',
            item.value.toFixed(2),
          ]),
        ],
      };
    }

    // 2. SR PERFORMANCE REPORT
    if (activeReport === 'sr-report') {
      const srs = srDsrMembers.filter(m => {
        if (m.role !== 'SR') return false;
        if (memberFilter !== 'ALL' && m.id !== memberFilter) return false;
        if (routeFilter !== 'ALL' && m.routeArea && !isRouteMatch(m.routeArea, routeFilter)) return false;
        return true;
      });

      const stats = srs.map(sr => {
        const srDispatch = dispatchRows.filter(
          r => r.srId === sr.id && matchesDate(r.date) && matchesRoute(r.routeArea) && r.deliveryState !== 'CANCELLED'
        );
        const manualOrders = srDsrHistory.filter(
          h => h.memberId === sr.id && matchesDate(h.date) && matchesRoute(h.routeArea)
        );
        const shopSet = new Set(srDispatch.map(r => `${r.customerId}:${r.customerPhone}:${r.customerName}`));
        const orderAmt = srDispatch.reduce((s, r) => s + r.orderAmount, 0);
        const deliveredAmt = srDispatch
          .filter(r => r.deliveryState === 'DELIVERED')
          .reduce((s, r) => s + r.orderAmount, 0);
        const pendingAmt = Math.max(0, orderAmt - deliveredAmt);
        const collectedAmt =
          srDispatch.reduce((s, r) => s + r.paidAmount, 0) +
          manualOrders
            .filter(h => h.entryType === 'COLLECTION' || h.entryType === 'DUE_COLLECTION')
            .reduce((s, h) => s + (Number(h.collectedAmount) || 0), 0);
        const addedShops = customers.filter(c => c.srId === sr.id).length;
        const rate = Number(sr.commissionRate) || 0;
        const commission = rate > 0 ? (deliveredAmt * rate) / 100 : 0;
        const target = Number(sr.monthlyTarget) || 0;
        const targetPct = target > 0 ? Math.min(100, Math.round((deliveredAmt / target) * 100)) : 0;

        return {
          sr,
          orderCount: srDispatch.length,
          shopCount: shopSet.size,
          addedShops,
          orderAmt,
          deliveredAmt,
          pendingAmt,
          collectedAmt,
          commission,
          target,
          targetPct,
        };
      });

      const totalOrder = stats.reduce((s, x) => s + x.orderAmt, 0);
      const totalDelivered = stats.reduce((s, x) => s + x.deliveredAmt, 0);
      const totalPending = stats.reduce((s, x) => s + x.pendingAmt, 0);
      const totalCommission = stats.reduce((s, x) => s + x.commission, 0);

      const columns: ReportColumn[] = [
        { key: 'code', label: bn ? 'কোড' : 'Code', mono: true },
        { key: 'name', label: bn ? 'SR নাম ও পদবি' : 'SR Name' },
        { key: 'route', label: bn ? 'রুট' : 'Route' },
        { key: 'shops', label: bn ? 'দোকান (নতুন)' : 'Shops (New)', align: 'center', mono: true },
        { key: 'orders', label: bn ? 'অর্ডার সংখ্যা' : 'Orders', align: 'center', mono: true },
        { key: 'orderAmt', label: bn ? 'মোট অর্ডার' : 'Order Amt', align: 'right', mono: true },
        { key: 'deliveredAmt', label: bn ? 'ডেলিভারি সম্পন্ন' : 'Delivered', align: 'right', mono: true },
        { key: 'pendingAmt', label: bn ? 'বাকি ডেলিভারি' : 'Pending', align: 'right', mono: true },
        { key: 'commission', label: bn ? 'কমিশন' : 'Comm.', align: 'right', mono: true },
        { key: 'target', label: bn ? 'টার্গেট %' : 'Target %', align: 'right', mono: true },
      ];

      return {
        title: bn ? 'SR ভিত্তিক অর্ডার ও সেলস রিপোর্ট' : 'SR-wise Order & Sales Report',
        subtitle: baseSubtitle,
        kpis: [
          { label: bn ? 'মোট SR' : 'Total SRs', value: String(stats.length) },
          { label: bn ? 'মোট অর্ডার' : 'Total Orders', value: formatCurrency(totalOrder), tone: 'blue' },
          { label: bn ? 'ডেলিভারি সম্পন্ন' : 'Delivered Sales', value: formatCurrency(totalDelivered), tone: 'emerald' },
          { label: bn ? 'মোট কমিশন' : 'Total Commission', value: formatCurrency(totalCommission), tone: 'amber' },
        ],
        columns,
        rows: stats.map(x => ({
          code: x.sr.code,
          name: x.sr.name,
          route: x.sr.routeArea || '—',
          shops: `${x.shopCount} (${x.addedShops})`,
          orders: x.orderCount,
          orderAmt: formatCurrency(x.orderAmt),
          deliveredAmt: formatCurrency(x.deliveredAmt),
          pendingAmt: formatCurrency(x.pendingAmt),
          commission: formatCurrency(x.commission),
          target: x.target > 0 ? `${x.targetPct}%` : '—',
        })),
        totals: {
          code: '',
          name: bn ? 'সর্বমোট' : 'TOTAL',
          route: '',
          shops: `${stats.reduce((s, x) => s + x.shopCount, 0)} (${stats.reduce((s, x) => s + x.addedShops, 0)})`,
          orders: stats.reduce((s, x) => s + x.orderCount, 0),
          orderAmt: formatCurrency(totalOrder),
          deliveredAmt: formatCurrency(totalDelivered),
          pendingAmt: formatCurrency(totalPending),
          commission: formatCurrency(totalCommission),
          target: '',
        },
        csvRows: [
          columns.map(c => c.label),
          ...stats.map(x => [
            x.sr.code,
            x.sr.name,
            x.sr.routeArea || '',
            `${x.shopCount} (${x.addedShops})`,
            x.orderCount,
            x.orderAmt.toFixed(2),
            x.deliveredAmt.toFixed(2),
            x.pendingAmt.toFixed(2),
            x.commission.toFixed(2),
            x.target > 0 ? `${x.targetPct}%` : '',
          ]),
        ],
      };
    }

    // 3. DSR DELIVERY & CASH SETTLEMENT REPORT
    if (activeReport === 'dsr-report') {
      const dsrs = srDsrMembers.filter(m => {
        if (m.role !== 'DSR') return false;
        if (memberFilter !== 'ALL' && m.id !== memberFilter) return false;
        if (routeFilter !== 'ALL' && m.routeArea && !isRouteMatch(m.routeArea, routeFilter)) return false;
        return true;
      });

      const stats = dsrs.map(dsr => {
        const dsrDispatch = dispatchRows.filter(
          r => r.dsrId === dsr.id && matchesDate(r.date) && matchesRoute(r.routeArea) && r.deliveryState !== 'CANCELLED'
        );
        const manualEntries = srDsrHistory.filter(
          h => h.memberId === dsr.id && matchesDate(h.date) && matchesRoute(h.routeArea)
        );
        const assignedCount = dsrDispatch.length;
        const deliveredRows = dsrDispatch.filter(r => r.deliveryState === 'DELIVERED');
        const pendingRows = dsrDispatch.filter(r => r.deliveryState === 'PENDING_DELIVERY');
        const deliveredAmt = deliveredRows.reduce((s, r) => s + r.orderAmount, 0);
        const pendingAmt = pendingRows.reduce((s, r) => s + r.orderAmount, 0);
        const orderCollected = deliveredRows.reduce((s, r) => s + r.paidAmount, 0);
        const dueCollected = manualEntries
          .filter(h => h.entryType === 'DUE_COLLECTION' || h.entryType === 'COLLECTION')
          .reduce((s, h) => s + (Number(h.collectedAmount) || 0), 0);
        const returnAmt = manualEntries.reduce((s, h) => s + (Number(h.returnAmount) || 0), 0);
        const expenseAmt = manualEntries.reduce((s, h) => s + (Number(h.expenseAmount) || 0), 0);
        const totalCollected = orderCollected + dueCollected;
        const netHandIn = totalCollected - expenseAmt;

        return {
          dsr,
          assignedCount,
          deliveredCount: deliveredRows.length,
          pendingCount: pendingRows.length,
          deliveredAmt,
          pendingAmt,
          orderCollected,
          dueCollected,
          totalCollected,
          returnAmt,
          expenseAmt,
          netHandIn,
        };
      });

      const totalDelivered = stats.reduce((s, x) => s + x.deliveredAmt, 0);
      const totalCollected = stats.reduce((s, x) => s + x.totalCollected, 0);
      const totalExpense = stats.reduce((s, x) => s + x.expenseAmt, 0);
      const totalNet = stats.reduce((s, x) => s + x.netHandIn, 0);

      const columns: ReportColumn[] = [
        { key: 'code', label: bn ? 'কোড' : 'Code', mono: true },
        { key: 'name', label: bn ? 'DSR নাম' : 'DSR Name' },
        { key: 'route', label: bn ? 'রুট' : 'Route' },
        { key: 'delivCount', label: bn ? 'ডেলি./মোট' : 'Deliv/Total', align: 'center', mono: true },
        { key: 'deliveredAmt', label: bn ? 'ডেলিভারি মূল্য' : 'Delivered Amt', align: 'right', mono: true },
        { key: 'pendingAmt', label: bn ? 'বাকি ডেলিভারি' : 'Pending Amt', align: 'right', mono: true },
        { key: 'collected', label: bn ? 'মোট আদায়' : 'Total Collected', align: 'right', mono: true },
        { key: 'returnAmt', label: bn ? 'রিটার্ন' : 'Return', align: 'right', mono: true },
        { key: 'expenseAmt', label: bn ? 'খরচ' : 'Expense', align: 'right', mono: true },
        { key: 'netHandIn', label: bn ? 'জমাযোগ্য নগদ' : 'Net Cash In', align: 'right', mono: true },
      ];

      return {
        title: bn ? 'DSR ডেলিভারি ও ক্যাশ সেটেলমেন্ট রিপোর্ট' : 'DSR Delivery & Cash Settlement Report',
        subtitle: baseSubtitle,
        kpis: [
          { label: bn ? 'ডেলিভারি মূল্য' : 'Delivered Value', value: formatCurrency(totalDelivered), tone: 'blue' },
          { label: bn ? 'মোট নগদ আদায়' : 'Total Collected', value: formatCurrency(totalCollected), tone: 'emerald' },
          { label: bn ? 'মোট খরচ' : 'Total Expense', value: formatCurrency(totalExpense), tone: 'amber' },
          { label: bn ? 'মোট জমাযোগ্য নগদ' : 'Net Cash Hand-in', value: formatCurrency(totalNet), tone: 'emerald' },
        ],
        columns,
        rows: stats.map(x => ({
          code: x.dsr.code,
          name: x.dsr.name,
          route: x.dsr.routeArea || '—',
          delivCount: `${x.deliveredCount}/${x.assignedCount}`,
          deliveredAmt: formatCurrency(x.deliveredAmt),
          pendingAmt: formatCurrency(x.pendingAmt),
          collected: formatCurrency(x.totalCollected),
          returnAmt: formatCurrency(x.returnAmt),
          expenseAmt: formatCurrency(x.expenseAmt),
          netHandIn: formatCurrency(x.netHandIn),
        })),
        totals: {
          code: '',
          name: bn ? 'সর্বমোট' : 'TOTAL',
          route: '',
          delivCount: `${stats.reduce((s, x) => s + x.deliveredCount, 0)}/${stats.reduce((s, x) => s + x.assignedCount, 0)}`,
          deliveredAmt: formatCurrency(totalDelivered),
          pendingAmt: formatCurrency(stats.reduce((s, x) => s + x.pendingAmt, 0)),
          collected: formatCurrency(totalCollected),
          returnAmt: formatCurrency(stats.reduce((s, x) => s + x.returnAmt, 0)),
          expenseAmt: formatCurrency(totalExpense),
          netHandIn: formatCurrency(totalNet),
        },
        csvRows: [
          columns.map(c => c.label),
          ...stats.map(x => [
            x.dsr.code,
            x.dsr.name,
            x.dsr.routeArea || '',
            `${x.deliveredCount}/${x.assignedCount}`,
            x.deliveredAmt.toFixed(2),
            x.pendingAmt.toFixed(2),
            x.totalCollected.toFixed(2),
            x.returnAmt.toFixed(2),
            x.expenseAmt.toFixed(2),
            x.netHandIn.toFixed(2),
          ]),
        ],
      };
    }

    // 4. ROUTE / TERRITORY REPORT
    if (activeReport === 'route-report') {
      const targetRoutes = routeFilter !== 'ALL' ? [routeFilter] : allRoutes;
      const stats = targetRoutes.map(rt => {
        const rtCustomers = customers.filter(c => isRouteMatch(c.routeArea, rt));
        const rtMembers = srDsrMembers.filter(m => isRouteMatch(m.routeArea, rt));
        const rtRows = dispatchRows.filter(
          r => isRouteMatch(r.routeArea, rt) && matchesDate(r.date) && r.deliveryState !== 'CANCELLED'
        );
        const orderAmt = rtRows.reduce((s, r) => s + r.orderAmount, 0);
        const deliveredAmt = rtRows
          .filter(r => r.deliveryState === 'DELIVERED')
          .reduce((s, r) => s + r.orderAmount, 0);
        const pendingAmt = Math.max(0, orderAmt - deliveredAmt);
        const totalDue = rtCustomers.reduce((s, c) => s + getCustomerTotalDue(c, installmentSchemes), 0);
        const totalCollected = rtRows.reduce((s, r) => s + r.paidAmount, 0);

        return {
          route: rt,
          shops: rtCustomers.length,
          members: rtMembers.length,
          orders: rtRows.length,
          orderAmt,
          deliveredAmt,
          pendingAmt,
          collected: totalCollected,
          due: totalDue,
        };
      });

      const totalDue = stats.reduce((s, x) => s + x.due, 0);
      const totalOrder = stats.reduce((s, x) => s + x.orderAmt, 0);
      const totalDelivered = stats.reduce((s, x) => s + x.deliveredAmt, 0);

      const columns: ReportColumn[] = [
        { key: 'route', label: bn ? 'রুট / এরিয়া' : 'Route / Territory' },
        { key: 'shops', label: bn ? 'দোকান সংখ্যা' : 'Shops', align: 'center', mono: true },
        { key: 'members', label: bn ? 'SR/DSR' : 'SR/DSR', align: 'center', mono: true },
        { key: 'orders', label: bn ? 'অর্ডার' : 'Orders', align: 'center', mono: true },
        { key: 'orderAmt', label: bn ? 'মোট অর্ডার' : 'Order Amt', align: 'right', mono: true },
        { key: 'deliveredAmt', label: bn ? 'ডেলিভারি' : 'Delivered', align: 'right', mono: true },
        { key: 'pendingAmt', label: bn ? 'ডেলি. বাকি' : 'Pending', align: 'right', mono: true },
        { key: 'collected', label: bn ? 'আদায়' : 'Collected', align: 'right', mono: true },
        { key: 'due', label: bn ? 'মোট বাজার বাকি' : 'Total Shop Due', align: 'right', mono: true },
      ];

      return {
        title: bn ? 'রুট / টেরিটরি ভিত্তিক পূর্ণাঙ্গ রিপোর্ট' : 'Route / Territory Performance Report',
        subtitle: baseSubtitle,
        kpis: [
          { label: bn ? 'মোট রুট' : 'Routes', value: String(stats.length) },
          { label: bn ? 'মোট অর্ডার' : 'Total Orders', value: formatCurrency(totalOrder), tone: 'blue' },
          { label: bn ? 'মোট ডেলিভারি' : 'Delivered', value: formatCurrency(totalDelivered), tone: 'emerald' },
          { label: bn ? 'মোট বাজার বাকি' : 'Total Market Due', value: formatCurrency(totalDue), tone: 'rose' },
        ],
        columns,
        rows: stats.map(x => ({
          route: x.route,
          shops: x.shops,
          members: x.members,
          orders: x.orders,
          orderAmt: formatCurrency(x.orderAmt),
          deliveredAmt: formatCurrency(x.deliveredAmt),
          pendingAmt: formatCurrency(x.pendingAmt),
          collected: formatCurrency(x.collected),
          due: formatCurrency(x.due),
        })),
        totals: {
          route: bn ? 'সর্বমোট' : 'TOTAL',
          shops: stats.reduce((s, x) => s + x.shops, 0),
          members: stats.reduce((s, x) => s + x.members, 0),
          orders: stats.reduce((s, x) => s + x.orders, 0),
          orderAmt: formatCurrency(totalOrder),
          deliveredAmt: formatCurrency(totalDelivered),
          pendingAmt: formatCurrency(stats.reduce((s, x) => s + x.pendingAmt, 0)),
          collected: formatCurrency(stats.reduce((s, x) => s + x.collected, 0)),
          due: formatCurrency(totalDue),
        },
        csvRows: [
          columns.map(c => c.label),
          ...stats.map(x => [
            x.route,
            x.shops,
            x.members,
            x.orders,
            x.orderAmt.toFixed(2),
            x.deliveredAmt.toFixed(2),
            x.pendingAmt.toFixed(2),
            x.collected.toFixed(2),
            x.due.toFixed(2),
          ]),
        ],
      };
    }

    // 5. SHOP / CUSTOMER DUE STATEMENT
    if (activeReport === 'customer-due') {
      const scoped = customers
        .filter(c => {
          if (!matchesRoute(c.routeArea)) return false;
          if (memberFilter !== 'ALL' && c.srId !== memberFilter) {
            // Also include if member had an order/invoice for this customer? Strictly check creator when filtered by member
            const hadTxn = dispatchRows.some(
              r => r.customerId === c.id && (r.srId === memberFilter || r.dsrId === memberFilter)
            );
            if (!hadTxn) return false;
          }
          return true;
        })
        .map(c => {
          const cInv = saleInvoices.filter(inv => inv.customerId === c.id && matchesDate(inv.date));
          const cOrd = salesOrders.filter(o => o.customerId === c.id && o.status !== 'CANCELLED' && matchesDate(o.date));
          const sold = cInv.reduce((s, i) => s + (Number(i.grandTotal) || 0), 0);
          const paid = cInv.reduce((s, i) => s + (Number(i.paidAmount) || 0), 0);
          const due = getCustomerTotalDue(c, installmentSchemes);
          return {
            c,
            orderCount: cOrd.length,
            sold,
            paid,
            due,
          };
        })
        .filter(x => !onlyWithDue || x.due > 0)
        .sort((a, b) => b.due - a.due);

      const totalSold = scoped.reduce((s, x) => s + x.sold, 0);
      const totalPaid = scoped.reduce((s, x) => s + x.paid, 0);
      const totalDue = scoped.reduce((s, x) => s + x.due, 0);

      const columns: ReportColumn[] = [
        { key: 'sl', label: '#', align: 'center', mono: true },
        { key: 'name', label: bn ? 'দোকান / কাস্টমার' : 'Shop / Customer' },
        { key: 'phone', label: bn ? 'মোবাইল' : 'Phone', mono: true },
        { key: 'route', label: bn ? 'রুট' : 'Route' },
        { key: 'creator', label: bn ? 'যুক্ত করেছেন' : 'Added By' },
        { key: 'orders', label: bn ? 'অর্ডার' : 'Orders', align: 'center', mono: true },
        { key: 'sold', label: bn ? 'মোট বিল' : 'Total Billed', align: 'right', mono: true },
        { key: 'paid', label: bn ? 'মোট আদায়' : 'Total Paid', align: 'right', mono: true },
        { key: 'due', label: bn ? 'বর্তমান বাকি' : 'Current Due', align: 'right', mono: true },
      ];

      return {
        title: bn ? 'কাস্টমার ও দোকান বাকি স্টেটমেন্ট' : 'Customer & Shop Due Statement',
        subtitle: baseSubtitle,
        kpis: [
          { label: bn ? 'মোট দোকান' : 'Total Shops', value: String(scoped.length) },
          { label: bn ? 'মোট বিল' : 'Total Billed', value: formatCurrency(totalSold), tone: 'blue' },
          { label: bn ? 'মোট আদায়' : 'Total Paid', value: formatCurrency(totalPaid), tone: 'emerald' },
          { label: bn ? 'মোট বাকি' : 'Total Due', value: formatCurrency(totalDue), tone: 'rose' },
        ],
        columns,
        rows: scoped.map((x, idx) => ({
          sl: idx + 1,
          name: x.c.name,
          phone: x.c.phone,
          route: x.c.routeArea || '—',
          creator: x.c.srName || (bn ? 'এডমিন' : 'Admin'),
          orders: x.orderCount,
          sold: formatCurrency(x.sold),
          paid: formatCurrency(x.paid),
          due: formatCurrency(x.due),
        })),
        totals: {
          sl: '',
          name: bn ? 'সর্বমোট' : 'TOTAL',
          phone: '',
          route: '',
          creator: '',
          orders: scoped.reduce((s, x) => s + x.orderCount, 0),
          sold: formatCurrency(totalSold),
          paid: formatCurrency(totalPaid),
          due: formatCurrency(totalDue),
        },
        csvRows: [
          columns.map(c => c.label),
          ...scoped.map((x, idx) => [
            idx + 1,
            x.c.name,
            x.c.phone,
            x.c.routeArea || '',
            x.c.srName || 'Admin',
            x.orderCount,
            x.sold.toFixed(2),
            x.paid.toFixed(2),
            x.due.toFixed(2),
          ]),
        ],
      };
    }

    // 6. PENDING / BACKLOG DELIVERY SHEET
    if (activeReport === 'pending-delivery') {
      const pending = dispatchRows
        .filter(r => {
          if (r.deliveryState !== 'PENDING_DELIVERY') return false;
          if (!matchesDate(r.date)) return false;
          if (!matchesRoute(r.routeArea)) return false;
          if (memberFilter !== 'ALL' && r.srId !== memberFilter && r.dsrId !== memberFilter) return false;
          return true;
        })
        .sort((a, b) => a.date.localeCompare(b.date));

      const totalAmt = pending.reduce((s, r) => s + r.orderAmount, 0);
      const totalDue = pending.reduce((s, r) => s + r.shopTotalDue, 0);
      const unassignedCount = pending.filter(r => !r.dsrId).length;

      const columns: ReportColumn[] = [
        { key: 'ref', label: bn ? 'অর্ডার নং' : 'Order Ref', mono: true },
        { key: 'date', label: bn ? 'তারিখ' : 'Order Date', mono: true },
        { key: 'days', label: bn ? 'বকেয়া দিন' : 'Days', align: 'center', mono: true },
        { key: 'shop', label: bn ? 'দোকান ও ঠিকানা' : 'Shop & Address' },
        { key: 'phone', label: bn ? 'মোবাইল' : 'Phone', mono: true },
        { key: 'route', label: bn ? 'রুট' : 'Route' },
        { key: 'sr', label: 'SR' },
        { key: 'dsr', label: 'DSR' },
        { key: 'orderAmt', label: bn ? 'অর্ডার টাকা' : 'Order Amt', align: 'right', mono: true },
        { key: 'shopDue', label: bn ? 'দোকানের বাকি' : 'Shop Due', align: 'right', mono: true },
      ];

      return {
        title: bn ? 'ডেলিভারি বাকি / ব্যাকলগ অর্ডার রিপোর্ট' : 'Pending Delivery & Backlog Report',
        subtitle: baseSubtitle,
        kpis: [
          { label: bn ? 'বাকি অর্ডার' : 'Pending Orders', value: String(pending.length), tone: 'amber' },
          { label: bn ? 'DSR অনির্ধারিত' : 'Unassigned DSR', value: String(unassignedCount), tone: unassignedCount > 0 ? 'rose' : 'emerald' },
          { label: bn ? 'মোট অর্ডার মূল্য' : 'Pending Value', value: formatCurrency(totalAmt), tone: 'blue' },
          { label: bn ? 'সংশ্লিষ্ট দোকান বাকি' : 'Related Shop Due', value: formatCurrency(totalDue), tone: 'rose' },
        ],
        columns,
        rows: pending.map(r => ({
          ref: r.referenceNo,
          date: r.date,
          days: diffDays(r.date, todayStr),
          shop: r.customerAddress ? `${r.customerName} (${r.customerAddress})` : r.customerName,
          phone: r.customerPhone || '—',
          route: r.routeArea || '—',
          sr: r.srName || '—',
          dsr: r.dsrName || (bn ? 'অনির্ধারিত' : 'Unassigned'),
          orderAmt: formatCurrency(r.orderAmount),
          shopDue: formatCurrency(r.shopTotalDue),
        })),
        totals: {
          ref: '',
          date: '',
          days: '',
          shop: bn ? 'সর্বমোট' : 'TOTAL',
          phone: '',
          route: '',
          sr: '',
          dsr: `${pending.length} ${bn ? 'টি' : 'ord'}`,
          orderAmt: formatCurrency(totalAmt),
          shopDue: formatCurrency(totalDue),
        },
        csvRows: [
          columns.map(c => c.label),
          ...pending.map(r => [
            r.referenceNo,
            r.date,
            diffDays(r.date, todayStr),
            r.customerName,
            r.customerPhone || '',
            r.routeArea || '',
            r.srName || '',
            r.dsrName || 'Unassigned',
            r.orderAmount.toFixed(2),
            r.shopTotalDue.toFixed(2),
          ]),
        ],
      };
    }

    // 7. ACTIVITY & CASH SETTLEMENT LEDGER
    const ledger = srDsrHistory
      .filter(h => {
        if (!matchesDate(h.date)) return false;
        if (!matchesRoute(h.routeArea)) return false;
        if (memberFilter !== 'ALL' && h.memberId !== memberFilter) return false;
        return true;
      })
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

    const tOrder = ledger.reduce((s, h) => s + (Number(h.orderAmount) || 0), 0);
    const tDeliv = ledger.reduce((s, h) => s + (Number(h.deliveredAmount) || 0), 0);
    const tColl = ledger.reduce((s, h) => s + (Number(h.collectedAmount) || 0), 0);
    const tExp = ledger.reduce((s, h) => s + (Number(h.expenseAmount) || 0), 0);
    const tRet = ledger.reduce((s, h) => s + (Number(h.returnAmount) || 0), 0);

    const columns: ReportColumn[] = [
      { key: 'date', label: bn ? 'তারিখ' : 'Date', mono: true },
      { key: 'member', label: bn ? 'SR/DSR' : 'Member' },
      { key: 'type', label: bn ? 'ধরন' : 'Type' },
      { key: 'party', label: bn ? 'কাস্টমার / রেফ' : 'Customer / Ref' },
      { key: 'route', label: bn ? 'রুট' : 'Route' },
      { key: 'orderAmt', label: bn ? 'অর্ডার' : 'Order', align: 'right', mono: true },
      { key: 'delivAmt', label: bn ? 'ডেলিভারি' : 'Delivered', align: 'right', mono: true },
      { key: 'collAmt', label: bn ? 'আদায়' : 'Collected', align: 'right', mono: true },
      { key: 'retAmt', label: bn ? 'রিটার্ন' : 'Return', align: 'right', mono: true },
      { key: 'expAmt', label: bn ? 'খরচ' : 'Expense', align: 'right', mono: true },
    ];

    return {
      title: bn ? 'দৈনিক হিস্টোরি ও ক্যাশ সেটেলমেন্ট লেজার' : 'Daily Activity & Cash Reconciliation Ledger',
      subtitle: baseSubtitle,
      kpis: [
        { label: bn ? 'মোট এন্ট্রি' : 'Entries', value: String(ledger.length) },
        { label: bn ? 'মোট আদায়' : 'Collected', value: formatCurrency(tColl), tone: 'emerald' },
        { label: bn ? 'মোট খরচ' : 'Expense', value: formatCurrency(tExp), tone: 'amber' },
        { label: bn ? 'নেট জমাযোগ্য নগদ' : 'Net Cash', value: formatCurrency(tColl - tExp), tone: 'blue' },
      ],
      columns,
      rows: ledger.map(h => ({
        date: h.date,
        member: `${h.memberName} (${h.memberRole})`,
        type: h.entryType,
        party: [h.partyName, h.referenceNo].filter(Boolean).join(' · ') || '—',
        route: h.routeArea || '—',
        orderAmt: formatCurrency(Number(h.orderAmount) || 0),
        delivAmt: formatCurrency(Number(h.deliveredAmount) || 0),
        collAmt: formatCurrency(Number(h.collectedAmount) || 0),
        retAmt: formatCurrency(Number(h.returnAmount) || 0),
        expAmt: formatCurrency(Number(h.expenseAmount) || 0),
      })),
      totals: {
        date: '',
        member: bn ? 'সর্বমোট' : 'TOTAL',
        type: '',
        party: `${ledger.length} ${bn ? 'টি' : 'rows'}`,
        route: '',
        orderAmt: formatCurrency(tOrder),
        delivAmt: formatCurrency(tDeliv),
        collAmt: formatCurrency(tColl),
        retAmt: formatCurrency(tRet),
        expAmt: formatCurrency(tExp),
      },
      csvRows: [
        columns.map(c => c.label),
        ...ledger.map(h => [
          h.date,
          `${h.memberName} (${h.memberRole})`,
          h.entryType,
          [h.partyName, h.referenceNo].filter(Boolean).join(' · '),
          h.routeArea || '',
          (Number(h.orderAmount) || 0).toFixed(2),
          (Number(h.deliveredAmount) || 0).toFixed(2),
          (Number(h.collectedAmount) || 0).toFixed(2),
          (Number(h.returnAmount) || 0).toFixed(2),
          (Number(h.expenseAmount) || 0).toFixed(2),
        ]),
      ],
    };
  }, [
    activeReport,
    bn,
    dateFrom,
    dateTo,
    routeFilter,
    memberFilter,
    selectedMember,
    loadScope,
    onlyWithDue,
    salesOrders,
    saleInvoices,
    srDsrHistory,
    srDsrMembers,
    customers,
    productMap,
    dispatchRows,
    allRoutes,
    installmentSchemes,
    formatCurrency,
    todayStr,
  ]);

  const handleExportCsv = () => {
    const csvContent = builtReport.csvRows.map(row => row.map(escapeCsv).join(',')).join('\n');
    const blob = new Blob([`\uFEFF${csvContent}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `sr-dsr-${activeReport}-${todayStr}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast(bn ? 'রিপোর্ট CSV ডাউনলোড হয়েছে' : 'Report CSV exported', 'success');
  };

  const applyPreset = (preset: 'TODAY' | 'WEEK' | 'MONTH' | 'ALL') => {
    if (preset === 'TODAY') {
      setDateFrom(todayStr);
      setDateTo(todayStr);
    } else if (preset === 'WEEK') {
      setDateFrom(getDaysAgo(6));
      setDateTo(todayStr);
    } else if (preset === 'MONTH') {
      setDateFrom(getMonthStart());
      setDateTo(todayStr);
    } else {
      setDateFrom('');
      setDateTo('');
    }
  };

  const kpiColorClass = (tone?: ReportKpi['tone']) => {
    if (tone === 'emerald') return 'text-emerald-700 dark:text-emerald-400';
    if (tone === 'amber') return 'text-amber-700 dark:text-amber-400';
    if (tone === 'rose') return 'text-rose-700 dark:text-rose-400';
    if (tone === 'blue') return 'text-blue-700 dark:text-blue-400';
    return 'text-slate-900 dark:text-white';
  };

  const generatedAt = new Date().toLocaleString(bn ? 'bn-BD' : 'en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  // Dedicated Print Portal rendered directly under document.body so it bypasses App.tsx <main className="print:hidden">
  const printPortal = isPrintPreviewOpen
    ? createPortal(
        <div className="fixed inset-0 z-[100] bg-slate-950/75 backdrop-blur-xs overflow-y-auto p-4 sm:p-6 flex flex-col items-center">
          {/* Toolbar (hidden in print) */}
          <div className="no-print print:hidden w-full max-w-5xl mb-3 flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5 shadow-lg">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <FileText className="w-4 h-4 text-blue-600" />
              <span>{bn ? 'প্রিন্ট প্রিভিউ' : 'Print Preview'}: {builtReport.title}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>CSV</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold rounded-lg bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{bn ? 'এখনই প্রিন্ট করুন' : 'Print Now'}</span>
              </button>
              <button
                type="button"
                onClick={() => setIsPrintPreviewOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="Close print preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Crisp A4 White Report Sheet */}
          <div className="printable-report w-full max-w-5xl bg-white text-slate-900 rounded-xl shadow-2xl border border-slate-200 p-6 sm:p-8 space-y-5">
            {/* Company Letterhead */}
            <div className="border-b-2 border-slate-900 pb-4 flex flex-col sm:flex-row sm:items-end justify-between gap-2">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                  {companySettings?.name || 'Distribution ERP'}
                </h1>
                {companySettings?.address && (
                  <p className="text-xs text-slate-600 mt-0.5">{companySettings.address}</p>
                )}
                {companySettings?.phone && (
                  <p className="text-xs text-slate-600 font-mono">
                    {bn ? 'ফোন' : 'Phone'}: {companySettings.phone}
                  </p>
                )}
              </div>
              <div className="sm:text-right">
                <h2 className="text-base sm:text-lg font-bold text-slate-900">
                  {builtReport.title}
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">{builtReport.subtitle}</p>
                <p className="text-[11px] text-slate-500 font-mono mt-0.5">
                  {bn ? 'প্রস্তুতির সময়' : 'Generated'}: {generatedAt}
                </p>
              </div>
            </div>

            {/* Print KPI Summary Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 border border-slate-300 divide-x divide-y sm:divide-y-0 divide-slate-300">
              {builtReport.kpis.map(k => (
                <div key={k.label} className="p-3">
                  <p className="text-[11px] font-medium text-slate-600">{k.label}</p>
                  <p className="text-sm sm:text-base font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                    {k.value}
                  </p>
                </div>
              ))}
            </div>

            {/* Print Table */}
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100 border-y border-slate-900">
                  {builtReport.columns.map(col => (
                    <th
                      key={col.key}
                      className={`px-2.5 py-2 font-bold text-slate-900 border border-slate-300 ${
                        col.align === 'right'
                          ? 'text-right'
                          : col.align === 'center'
                            ? 'text-center'
                            : 'text-left'
                      }`}
                    >
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {builtReport.rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={builtReport.columns.length}
                      className="px-4 py-8 text-center text-slate-500 border border-slate-300"
                    >
                      {bn ? 'নির্বাচিত ফিল্টারে কোনো তথ্য নেই' : 'No records found for selected filters'}
                    </td>
                  </tr>
                ) : (
                  builtReport.rows.map((row, idx) => (
                    <tr key={idx} className={idx % 2 === 1 ? 'bg-slate-50/70' : ''}>
                      {builtReport.columns.map(col => (
                        <td
                          key={col.key}
                          className={`px-2.5 py-1.5 border border-slate-300 text-slate-900 ${
                            col.align === 'right'
                              ? 'text-right'
                              : col.align === 'center'
                                ? 'text-center'
                                : 'text-left'
                          } ${col.mono ? 'font-mono tabular-nums whitespace-nowrap' : ''}`}
                        >
                          {row[col.key]}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
              {builtReport.totals && builtReport.rows.length > 0 && (
                <tfoot>
                  <tr className="bg-slate-100 font-bold">
                    {builtReport.columns.map(col => (
                      <td
                        key={col.key}
                        className={`px-2.5 py-2 border border-slate-900 text-slate-900 ${
                          col.align === 'right'
                            ? 'text-right'
                            : col.align === 'center'
                              ? 'text-center'
                              : 'text-left'
                        } ${col.mono ? 'font-mono tabular-nums whitespace-nowrap' : ''}`}
                      >
                        {builtReport.totals?.[col.key] ?? ''}
                      </td>
                    ))}
                  </tr>
                </tfoot>
              )}
            </table>

            {/* Formal Signature Footer */}
            <div className="pt-10 grid grid-cols-3 gap-6 text-center text-xs text-slate-700">
              <div>
                <div className="border-t border-slate-500 pt-1.5 font-semibold">
                  {bn ? 'প্রস্তুতকারী' : 'Prepared By'}
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">{currentUser?.fullName || ''}</p>
              </div>
              <div>
                <div className="border-t border-slate-500 pt-1.5 font-semibold">
                  {bn ? 'SR / DSR স্বাক্ষর' : 'SR / DSR Signature'}
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">{selectedMember?.name || ''}</p>
              </div>
              <div>
                <div className="border-t border-slate-500 pt-1.5 font-semibold">
                  {bn ? 'ম্যানেজার / অনুমোদনকারী' : 'Manager / Approved By'}
                </div>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )
    : null;

  return (
    <div className="space-y-4">
      {/* Report Type Selector Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
        {reportMeta.map(meta => {
          const Icon = meta.icon;
          const active = activeReport === meta.key;
          return (
            <button
              key={meta.key}
              type="button"
              onClick={() => setActiveReport(meta.key)}
              className={`text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                active
                  ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white'
                  : 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className={`w-4 h-4 mb-1.5 ${active ? 'text-blue-400 dark:text-blue-600' : 'text-slate-500 dark:text-slate-400'}`} />
              <p className="text-xs font-bold leading-snug">{bn ? meta.labelBn : meta.labelEn}</p>
              <p className={`text-[10px] mt-0.5 line-clamp-2 ${active ? 'text-slate-300 dark:text-slate-600' : 'text-slate-500 dark:text-slate-400'}`}>
                {bn ? meta.descBn : meta.descEn}
              </p>
            </button>
          );
        })}
      </div>

      {/* Report Filter & Action Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {builtReport.title}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {builtReport.subtitle}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{bn ? 'CSV ডাউনলোড' : 'Export CSV'}</span>
            </button>
            <button
              type="button"
              onClick={() => setIsPrintPreviewOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-lg bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{bn ? 'প্রিন্ট প্রিভিউ / প্রিন্ট' : 'Print Preview & Print'}</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg text-xs">
            <Calendar className="w-3.5 h-3.5 text-slate-400 mx-1.5" />
            <button type="button" onClick={() => applyPreset('TODAY')} className="px-2 py-1 rounded hover:bg-white dark:hover:bg-slate-700 font-semibold cursor-pointer">
              {bn ? 'আজ' : 'Today'}
            </button>
            <button type="button" onClick={() => applyPreset('WEEK')} className="px-2 py-1 rounded hover:bg-white dark:hover:bg-slate-700 font-semibold cursor-pointer">
              {bn ? '৭ দিন' : '7d'}
            </button>
            <button type="button" onClick={() => applyPreset('MONTH')} className="px-2 py-1 rounded hover:bg-white dark:hover:bg-slate-700 font-semibold cursor-pointer">
              {bn ? 'এই মাস' : 'Month'}
            </button>
            <button type="button" onClick={() => applyPreset('ALL')} className="px-2 py-1 rounded hover:bg-white dark:hover:bg-slate-700 font-semibold cursor-pointer">
              {bn ? 'সব' : 'All'}
            </button>
          </div>

          <input
            type="date"
            value={dateFrom}
            onChange={e => setDateFrom(e.target.value)}
            className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
            aria-label="Date from"
          />
          <input
            type="date"
            value={dateTo}
            onChange={e => setDateTo(e.target.value)}
            className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
            aria-label="Date to"
          />

          <select
            value={routeFilter}
            onChange={e => setRouteFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
          >
            <option value="ALL">{bn ? 'সকল রুট' : 'All Routes'}</option>
            {allRoutes.map(r => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>

          <select
            value={memberFilter}
            onChange={e => setMemberFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
          >
            <option value="ALL">
              {activeReport === 'sr-report'
                ? (bn ? 'সকল SR' : 'All SRs')
                : activeReport === 'dsr-report'
                  ? (bn ? 'সকল DSR' : 'All DSRs')
                  : (bn ? 'সকল SR ও DSR' : 'All SR & DSR')}
            </option>
            {dropdownMembers.map(m => (
              <option key={m.id} value={m.id}>
                {m.name} ({m.role})
              </option>
            ))}
          </select>

          {activeReport === 'load-sheet' && (
            <select
              value={loadScope}
              onChange={e => setLoadScope(e.target.value as 'PENDING' | 'ALL')}
              className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-semibold"
            >
              <option value="PENDING">{bn ? 'শুধু ডেলিভারি বাকি অর্ডার' : 'Pending Orders Only'}</option>
              <option value="ALL">{bn ? 'সকল অর্ডার' : 'All Orders'}</option>
            </select>
          )}

          {activeReport === 'customer-due' && (
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer ml-1">
              <input
                type="checkbox"
                checked={onlyWithDue}
                onChange={e => setOnlyWithDue(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>{bn ? 'শুধু বাকি আছে' : 'Only with due'}</span>
            </label>
          )}
        </div>
      </div>

      {/* Live Report KPIs */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-slate-200 dark:divide-slate-800">
          {builtReport.kpis.map(k => (
            <div key={k.label} className="p-4">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{k.label}</p>
              <p className={`mt-1 text-lg sm:text-xl font-bold font-mono tabular-nums ${kpiColorClass(k.tone)}`}>
                {k.value}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Live Report Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {builtReport.rows.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <AlertTriangle className="w-7 h-7 text-slate-400 mx-auto" />
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
              {bn ? 'নির্বাচিত ফিল্টারে কোনো তথ্য পাওয়া যায়নি' : 'No data available for the selected filters'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {bn ? 'তারিখ, রুট বা SR/DSR ফিল্টার পরিবর্তন করে দেখুন।' : 'Try adjusting date, route, or member filters.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 font-semibold">
                <tr>
                  {builtReport.columns.map(col => (
                    <th
                      key={col.key}
                      className={`px-3.5 py-3 whitespace-nowrap ${
                        col.align === 'right'
                          ? 'text-right'
                          : col.align === 'center'
                            ? 'text-center'
                            : 'text-left'
                      }`}
                    >
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {builtReport.rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    {builtReport.columns.map(col => (
                      <td
                        key={col.key}
                        className={`px-3.5 py-2.5 text-slate-800 dark:text-slate-200 ${
                          col.align === 'right'
                            ? 'text-right'
                            : col.align === 'center'
                              ? 'text-center'
                              : 'text-left'
                        } ${col.mono ? 'font-mono tabular-nums whitespace-nowrap' : ''}`}
                      >
                        {row[col.key]}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
              {builtReport.totals && (
                <tfoot className="bg-slate-50 dark:bg-slate-800/80 border-t border-slate-300 dark:border-slate-700 font-bold text-slate-900 dark:text-white">
                  <tr>
                    {builtReport.columns.map(col => (
                      <td
                        key={col.key}
                        className={`px-3.5 py-3 ${
                          col.align === 'right'
                            ? 'text-right'
                            : col.align === 'center'
                              ? 'text-center'
                              : 'text-left'
                        } ${col.mono ? 'font-mono tabular-nums whitespace-nowrap' : ''}`}
                      >
                        {builtReport.totals?.[col.key] ?? ''}
                      </td>
                    ))}
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        )}
      </div>

      {printPortal}
    </div>
  );
};
