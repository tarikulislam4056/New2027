import React, { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import {
  Party,
  SalesOrderItem,
  SrDsrHistoryStatus,
  SrDsrHistoryType,
  SrDsrRole,
} from '../../types';
import {
  canUserExportSrDsr,
  hasPermission,
} from '../../utils/permissions';
import {
  getLinkedSrDsrMember,
  getRestrictedRoutesForUser,
  isCustomerVisibleToMember,
  isRouteMatch,
} from '../../utils/routeHelpers';
import { getCustomerTotalDue } from '../../utils/dueHelpers';
import {
  buildDispatchRows,
  DispatchRow,
  filterDispatchRowsForMember,
  getShopKey,
  summarizeDispatchRows,
} from '../../utils/srDsrDispatch';
import {
  LayoutGrid,
  ShoppingBag,
  Users,
  History,
  LogOut,
  Search,
  Plus,
  Download,
  Printer,
  Phone,
  MapPin,
  Sun,
  Moon,
  Globe,
  X,
  ArrowRight,
  AlertTriangle,
  CheckCircle2,
  AlertCircle,
  Info,
  Menu,
  Truck,
  Clock,
  Wallet,
  Store,
  ClipboardCheck,
  Trash2,
  UserPlus,
} from 'lucide-react';

type PortalTab = 'overview' | 'orders' | 'customers' | 'history';

interface OrderSaleRow {
  id: string;
  source: 'INVOICE' | 'ORDER' | 'MANUAL_ORDER' | 'MANUAL_DELIVERY';
  sourceId: string;
  date: string;
  referenceNo: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  routeArea: string;
  srName?: string;
  dsrName?: string;
  totalAmount: number;
  paidAmount: number;
  dueAmount: number;
  shopTotalDue: number;
  status: string;
  deliveryState: 'DELIVERED' | 'PENDING_DELIVERY' | 'CANCELLED';
  notes?: string;
  dispatchRow?: DispatchRow;
}

interface HistoryRow {
  id: string;
  date: string;
  time?: string;
  entryType: string;
  partyName: string;
  routeArea: string;
  referenceNo: string;
  orderAmount: number;
  deliveredAmount: number;
  collectedAmount: number;
  dueAmount: number;
  returnAmount: number;
  expenseAmount: number;
  status: SrDsrHistoryStatus;
  notes?: string;
}

export const SrDsrPortal: React.FC = () => {
  const {
    currentUser,
    companySettings,
    language,
    setLanguage,
    theme,
    toggleTheme,
    logout,
    srDsrMembers,
    srDsrHistory,
    addSrDsrHistoryEntry,
    updateSrDsrHistoryEntry,
    saleInvoices,
    salesOrders,
    addSalesOrder,
    updateSalesOrder,
    convertSalesOrderToSale,
    products,
    parties,
    addParty,
    getNextPartySerialNumber,
    installmentSchemes,
    wallets,
    recordPaymentIn,
    formatCurrency,
    showToast,
    toastMessage,
  } = useApp();

  const bn = language === 'bn';
  const todayStr = new Date().toISOString().split('T')[0];

  const [activePortalTab, setActivePortalTab] = useState<PortalTab>('overview');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRouteFilter, setSelectedRouteFilter] = useState('ALL');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState('ALL');
  const [selectedTypeFilter, setSelectedTypeFilter] = useState('ALL');
  const [customerDueFilter, setCustomerDueFilter] = useState<'ALL' | 'DUE' | 'CLEAR'>('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Dashboard Dispatch Tracker Controls
  const [dispatchDate, setDispatchDate] = useState<string>(todayStr);
  const [dispatchRangeMode, setDispatchRangeMode] = useState<'DATE' | 'ALL_PENDING'>('DATE');
  const [dispatchFilter, setDispatchFilter] = useState<'ALL' | 'PENDING_DELIVERY' | 'DELIVERED'>('ALL');
  const [duePanelMode, setDuePanelMode] = useState<'ALL_DUE' | 'TODAY_ORDERED'>('ALL_DUE');

  // Orders tab quick delivery filter
  const [ordersDeliveryFilter, setOrdersDeliveryFilter] = useState<'ALL' | 'TODAY' | 'PENDING_DELIVERY' | 'DELIVERED'>('ALL');

  // Quick History Entry Modal State
  const [isEntryModalOpen, setIsEntryModalOpen] = useState(false);
  const [entryForm, setEntryForm] = useState({
    date: todayStr,
    time: new Date().toTimeString().slice(0, 5),
    entryType: 'ORDER' as SrDsrHistoryType,
    partyId: '',
    partyName: '',
    referenceNo: '',
    orderAmount: '',
    deliveredAmount: '',
    collectedAmount: '',
    dueAmount: '',
    returnAmount: '',
    expenseAmount: '',
    walletId: wallets[0]?.id || '',
    status: 'PENDING' as SrDsrHistoryStatus,
    notes: '',
  });

  // Shop Order Modal State (creates real SalesOrder)
  const [isShopOrderModalOpen, setIsShopOrderModalOpen] = useState(false);
  const [shopOrderForm, setShopOrderForm] = useState({
    date: todayStr,
    deliveryDate: todayStr,
    customerId: '',
    dsrId: '',
    quickItemName: '',
    quickAmount: '',
    paidAmount: '',
    notes: '',
  });
  const [shopOrderItems, setShopOrderItems] = useState<SalesOrderItem[]>([]);
  const [pickerProductId, setPickerProductId] = useState('');
  const [pickerQty, setPickerQty] = useState<number>(1);
  const [pickerPrice, setPickerPrice] = useState<number>(0);

  // Confirm Delivery Modal State (DSR Master Action)
  const [deliveringRow, setDeliveringRow] = useState<DispatchRow | null>(null);
  const [deliveryForm, setDeliveryForm] = useState({
    collectedOnOrder: '',
    notes: '',
  });

  // Shop Due Collection Modal State
  const [dueCollectionTarget, setDueCollectionTarget] = useState<{
    customer: Party;
    totalDue: number;
  } | null>(null);
  const [dueCollectionForm, setDueCollectionForm] = useState({
    amount: '',
    walletId: wallets[0]?.id || '',
    date: todayStr,
    remarks: '',
  });

  // Add Customer / Shop Modal State (strictly owned by logged-in SR/DSR)
  const [isAddCustomerModalOpen, setIsAddCustomerModalOpen] = useState(false);
  const [returnToOrderAfterCustomerAdd, setReturnToOrderAfterCustomerAdd] = useState(false);
  const [newCustomerForm, setNewCustomerForm] = useState({
    name: '',
    companyName: '',
    phone: '',
    address: '',
    routeArea: '',
    openingBalance: '',
    creditLimit: '',
  });

  const linkedMember = useMemo(
    () => getLinkedSrDsrMember(currentUser, srDsrMembers),
    [currentUser, srDsrMembers]
  );

  const restrictedRoutes = useMemo(
    () => getRestrictedRoutesForUser(currentUser, srDsrMembers),
    [currentUser, srDsrMembers]
  );

  const effectiveRole: SrDsrRole =
    linkedMember?.role === 'SR_DSR' || currentUser.role === 'SR_DSR'
      ? 'SR_DSR'
      : linkedMember?.role ||
        (currentUser.role === 'DSR' ? 'DSR' : 'SR');
  const isSrRole = effectiveRole === 'SR' || effectiveRole === 'SR_DSR';
  const isDsrRole = effectiveRole === 'DSR' || effectiveRole === 'SR_DSR';
  // Only DSR or dual-role SR & DSR (SR_DSR) can collect due payments; pure SR cannot collect due
  const canCollectDue = isDsrRole;

  const canAdd =
    hasPermission(currentUser, 'SR_DSR_ADD') || hasPermission(currentUser, 'SR_DSR');
  const canExport = canUserExportSrDsr(currentUser);

  const allCustomers = useMemo(
    () => parties.filter(p => p.type === 'CUSTOMER'),
    [parties]
  );

  const availableDsrMembers = useMemo(() => {
    const activeDsrs = srDsrMembers.filter(
      m => m.status === 'ACTIVE' && (m.role === 'DSR' || m.role === 'SR_DSR')
    );
    if (restrictedRoutes.length === 0) return activeDsrs;
    // Strict route filter: DSR must match at least one of the SR's restricted routes
    return activeDsrs.filter(dsr => {
      if (!dsr.routeArea) return true; // allow unassigned DSRs as fallback
      return restrictedRoutes.some(r => isRouteMatch(dsr.routeArea, r));
    });
  }, [srDsrMembers, restrictedRoutes]);

  const getRoleText = (role?: SrDsrRole | string) => {
    if (role === 'SR') return bn ? 'এসআর (Sales Rep)' : 'SR (Sales Rep)';
    if (role === 'DSR') return bn ? 'ডিএসআর (Delivery Rep)' : 'DSR (Delivery Rep)';
    if (role === 'SR_DSR') return bn ? 'এসআর ও ডিএসআর' : 'SR & DSR';
    return role || '';
  };

  const getEntryTypeText = (type: string) => {
    switch (type) {
      case 'INVOICE': return bn ? 'বিক্রি চালান' : 'Sale Invoice';
      case 'SALES_ORDER': return bn ? 'সেলস অর্ডার' : 'Sales Order';
      case 'ORDER': return bn ? 'অর্ডার এন্ট্রি' : 'Order Entry';
      case 'DELIVERY': return bn ? 'ডেলিভারি' : 'Delivery';
      case 'COLLECTION': return bn ? 'কালেকশন' : 'Collection';
      case 'DUE_COLLECTION': return bn ? 'বাকি আদায়' : 'Due Collection';
      case 'RETURN': return bn ? 'রিটার্ন' : 'Return';
      case 'VISIT': return bn ? 'দোকান ভিজিট' : 'Shop Visit';
      case 'EXPENSE': return bn ? 'খরচ' : 'Expense';
      case 'NOTE': return bn ? 'নোট' : 'Note';
      default: return type;
    }
  };

  const getStatusText = (status: string) => {
    const s = (status || '').toUpperCase();
    if (s === 'COMPLETED' || s === 'PAID' || s === 'DELIVERED' || s === 'CONVERTED_TO_SALE') {
      return bn ? 'ডেলিভারি সম্পন্ন' : 'Delivered';
    }
    if (s === 'CANCELLED') {
      return bn ? 'বাতিল' : 'Cancelled';
    }
    if (s === 'DISPATCHED') {
      return bn ? 'ডিসপ্যাচড (পথে)' : 'Dispatched';
    }
    if (s === 'PROCESSING') {
      return bn ? 'প্রসেসিং' : 'Processing';
    }
    if (s === 'APPROVED') {
      return bn ? 'অনুমোদিত (ডেলিভারি বাকি)' : 'Approved (Pending)';
    }
    if (s === 'PARTIAL') {
      return bn ? 'আংশিক' : 'Partial';
    }
    return bn ? 'ডেলিভারি বাকি' : 'Pending Delivery';
  };

  const getStatusColorClass = (status: string) => {
    const s = (status || '').toUpperCase();
    if (s === 'COMPLETED' || s === 'PAID' || s === 'DELIVERED' || s === 'CONVERTED_TO_SALE') {
      return 'text-emerald-700 dark:text-emerald-400';
    }
    if (s === 'CANCELLED') {
      return 'text-rose-700 dark:text-rose-400';
    }
    return 'text-amber-700 dark:text-amber-400';
  };

  // Master SR ↔ DSR Dispatch Data
  const allDispatchRows = useMemo(
    () =>
      buildDispatchRows({
        salesOrders,
        saleInvoices,
        srDsrHistory,
        srDsrMembers,
        customers: allCustomers,
        installmentSchemes,
      }),
    [salesOrders, saleInvoices, srDsrHistory, srDsrMembers, allCustomers, installmentSchemes]
  );

  const scopedDispatchRows = useMemo(
    () => filterDispatchRowsForMember(allDispatchRows, linkedMember, restrictedRoutes),
    [allDispatchRows, linkedMember, restrictedRoutes]
  );

  const dispatchSummary = useMemo(
    () => summarizeDispatchRows(scopedDispatchRows, dispatchDate),
    [scopedDispatchRows, dispatchDate]
  );

  const todayDispatchSummary = useMemo(
    () => summarizeDispatchRows(scopedDispatchRows, todayStr),
    [scopedDispatchRows, todayStr]
  );

  const dateFilteredDispatchRows = useMemo(() => {
    if (dispatchRangeMode === 'ALL_PENDING') {
      return scopedDispatchRows.filter(r => r.deliveryState === 'PENDING_DELIVERY');
    }
    return scopedDispatchRows.filter(
      r => r.date === dispatchDate && r.deliveryState !== 'CANCELLED'
    );
  }, [scopedDispatchRows, dispatchRangeMode, dispatchDate]);

  const displayedDispatchRows = useMemo(() => {
    if (dispatchRangeMode === 'ALL_PENDING' || dispatchFilter === 'ALL') {
      return dateFilteredDispatchRows;
    }
    return dateFilteredDispatchRows.filter(r => r.deliveryState === dispatchFilter);
  }, [dateFilteredDispatchRows, dispatchRangeMode, dispatchFilter]);

  // All shops awaiting delivery across all dates
  const pendingDeliveryRows = useMemo(
    () => scopedDispatchRows.filter(r => r.deliveryState === 'PENDING_DELIVERY'),
    [scopedDispatchRows]
  );

  const todayOrderedShopKeys = useMemo(() => {
    const keys = new Set<string>();
    scopedDispatchRows
      .filter(r => r.date === todayStr && r.deliveryState !== 'CANCELLED')
      .forEach(r => keys.add(getShopKey(r.customerId, r.customerName, r.customerPhone)));
    return keys;
  }, [scopedDispatchRows, todayStr]);

  // 1. Orders & Sales (synced with SR/DSR Dispatch scope so DSR sees route SR orders too)
  const allOrdersAndSales = useMemo<OrderSaleRow[]>(() => {
    if (!linkedMember) return [];
    const memberId = linkedMember.id;
    const customerMap = new Map<string, Party>(allCustomers.map(c => [c.id, c]));
    const dispatchByOrderId = new Map<string, DispatchRow>();
    const dispatchByHistoryId = new Map<string, DispatchRow>();
    scopedDispatchRows.forEach(d => {
      if (d.source === 'SALES_ORDER') dispatchByOrderId.set(d.sourceId, d);
      if (d.source === 'HISTORY_ORDER') dispatchByHistoryId.set(d.sourceId, d);
    });

    const rows: OrderSaleRow[] = [];
    const representedInvoiceIds = new Set<string>();

    // Sales orders visible to this SR/DSR (includes CONVERTED_TO_SALE with delivery correlation)
    scopedDispatchRows.forEach(d => {
      if (d.source === 'SALES_ORDER') {
        const ord = salesOrders.find(o => o.id === d.sourceId);
        if (ord?.convertedSaleInvoiceId) representedInvoiceIds.add(ord.convertedSaleInvoiceId);
        rows.push({
          id: `ord-${d.sourceId}`,
          source: 'ORDER',
          sourceId: d.sourceId,
          date: d.date,
          referenceNo: d.referenceNo,
          customerId: d.customerId,
          customerName: d.customerName,
          customerPhone: d.customerPhone,
          routeArea: d.routeArea,
          srName: d.srName,
          dsrName: d.dsrName,
          totalAmount: d.orderAmount,
          paidAmount: d.paidAmount,
          dueAmount: d.orderDueAmount,
          shopTotalDue: d.shopTotalDue,
          status: d.rawStatus,
          deliveryState: d.deliveryState,
          notes: d.notes,
          dispatchRow: d,
        });
      }
    });

    // Standalone Sale Invoices linked directly to this SR/DSR
    saleInvoices.forEach(inv => {
      if (representedInvoiceIds.has(inv.id)) return;
      if (inv.srId !== memberId && inv.dsrId !== memberId) return;
      const cust = customerMap.get(inv.customerId);
      const total = Number(inv.grandTotal) || 0;
      const paid = Number(inv.paidAmount) || 0;
      const due = inv.dueAmount !== undefined ? Number(inv.dueAmount) : Math.max(0, total - paid);
      rows.push({
        id: `inv-${inv.id}`,
        source: 'INVOICE',
        sourceId: inv.id,
        date: inv.date,
        referenceNo: inv.invoiceNumber,
        customerId: cust?.id || inv.customerId,
        customerName: inv.customerName || cust?.name || (bn ? 'কাস্টমার' : 'Customer'),
        customerPhone: inv.customerPhone || cust?.phone || '',
        routeArea: cust?.routeArea || linkedMember.routeArea || '',
        srName: inv.srName,
        dsrName: inv.dsrName,
        totalAmount: total,
        paidAmount: paid,
        dueAmount: due,
        shopTotalDue: cust ? getCustomerTotalDue(cust, installmentSchemes) : due,
        status: inv.status || 'COMPLETED',
        deliveryState: 'DELIVERED',
        notes: inv.notes,
      });
    });

    // Manual SR/DSR history ORDER / DELIVERY entries visible to this member (including route SR orders for DSR)
    const seenHistoryIds = new Set<string>();
    scopedDispatchRows.forEach(d => {
      if (d.source !== 'HISTORY_ORDER') return;
      seenHistoryIds.add(d.sourceId);
      rows.push({
        id: `man-${d.sourceId}`,
        source: 'MANUAL_ORDER',
        sourceId: d.sourceId,
        date: d.date,
        referenceNo: d.referenceNo,
        customerId: d.customerId,
        customerName: d.customerName,
        customerPhone: d.customerPhone,
        routeArea: d.routeArea,
        srName: d.srName,
        dsrName: d.dsrName,
        totalAmount: d.orderAmount,
        paidAmount: d.paidAmount,
        dueAmount: d.orderDueAmount,
        shopTotalDue: d.shopTotalDue,
        status: d.rawStatus,
        deliveryState: d.deliveryState,
        notes: d.notes,
        dispatchRow: d,
      });
    });

    srDsrHistory.forEach(entry => {
      if (seenHistoryIds.has(entry.id)) return;
      if (entry.memberId !== memberId) return;
      if (entry.entryType !== 'ORDER' && entry.entryType !== 'DELIVERY') return;
      const cust = entry.partyId ? customerMap.get(entry.partyId) : undefined;
      const total = entry.entryType === 'ORDER'
        ? (Number(entry.orderAmount) || Number(entry.deliveredAmount) || 0)
        : (Number(entry.deliveredAmount) || Number(entry.orderAmount) || 0);
      const paid = Number(entry.collectedAmount) || 0;
      const due = entry.dueAmount !== undefined ? Number(entry.dueAmount) : Math.max(0, total - paid);
      const d = dispatchByHistoryId.get(entry.id);
      rows.push({
        id: `man-${entry.id}`,
        source: entry.entryType === 'ORDER' ? 'MANUAL_ORDER' : 'MANUAL_DELIVERY',
        sourceId: entry.id,
        date: entry.date,
        referenceNo: entry.referenceNo || '—',
        customerId: cust?.id || entry.partyId || '',
        customerName: entry.partyName || cust?.name || (bn ? 'কাস্টমার' : 'Customer'),
        customerPhone: cust?.phone || '',
        routeArea: entry.routeArea || cust?.routeArea || linkedMember.routeArea || '',
        srName: entry.entryType === 'ORDER' ? entry.memberName : undefined,
        dsrName: entry.entryType === 'DELIVERY' ? entry.memberName : d?.dsrName,
        totalAmount: total,
        paidAmount: paid,
        dueAmount: due,
        shopTotalDue: cust ? getCustomerTotalDue(cust, installmentSchemes) : due,
        status: entry.status,
        deliveryState:
          entry.status === 'CANCELLED'
            ? 'CANCELLED'
            : entry.entryType === 'DELIVERY' || entry.status === 'COMPLETED'
            ? 'DELIVERED'
            : 'PENDING_DELIVERY',
        notes: entry.notes,
        dispatchRow: d,
      });
    });

    rows.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    return rows;
  }, [
    linkedMember,
    allCustomers,
    scopedDispatchRows,
    salesOrders,
    saleInvoices,
    srDsrHistory,
    installmentSchemes,
    bn,
  ]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allOrdersAndSales.filter(r => {
      if (selectedRouteFilter !== 'ALL' && r.routeArea.trim().toLowerCase() !== selectedRouteFilter.trim().toLowerCase()) return false;
      if (ordersDeliveryFilter === 'TODAY' && r.date !== todayStr) return false;
      if (ordersDeliveryFilter === 'PENDING_DELIVERY' && r.deliveryState !== 'PENDING_DELIVERY') return false;
      if (ordersDeliveryFilter === 'DELIVERED' && r.deliveryState !== 'DELIVERED') return false;
      if (selectedStatusFilter !== 'ALL') {
        if (selectedStatusFilter === 'COMPLETED' && r.deliveryState !== 'DELIVERED') return false;
        if (selectedStatusFilter === 'PENDING' && r.deliveryState !== 'PENDING_DELIVERY') return false;
        if (selectedStatusFilter === 'CANCELLED' && r.deliveryState !== 'CANCELLED') return false;
      }
      if (dateFrom && r.date < dateFrom) return false;
      if (dateTo && r.date > dateTo) return false;
      if (q) {
        const hay = [r.referenceNo, r.customerName, r.customerPhone, r.routeArea, r.srName, r.dsrName, r.notes].filter(Boolean).join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allOrdersAndSales, selectedRouteFilter, ordersDeliveryFilter, todayStr, selectedStatusFilter, dateFrom, dateTo, searchQuery]);

  // 2. Customers strictly scoped to this SR/DSR: own created shops (srId === linkedMember.id) + shared route shops (no srId)
  const allRouteCustomers = useMemo(() => {
    const scoped = allCustomers.filter(c =>
      isCustomerVisibleToMember(c, linkedMember, restrictedRoutes)
    );
    return scoped.map(customer => {
      const custInvoices = saleInvoices.filter(inv =>
        inv.customerId === customer.id &&
        (!dateFrom || inv.date >= dateFrom) &&
        (!dateTo || inv.date <= dateTo)
      );
      const custOrders = salesOrders.filter(ord =>
        ord.customerId === customer.id &&
        ord.status !== 'CANCELLED' &&
        (!dateFrom || ord.date >= dateFrom) &&
        (!dateTo || ord.date <= dateTo)
      );
      const totalSold = custInvoices.reduce((s, inv) => s + (Number(inv.grandTotal) || 0), 0);
      const totalPaid = custInvoices.reduce((s, inv) => s + (Number(inv.paidAmount) || 0), 0);
      const totalDue = getCustomerTotalDue(customer, installmentSchemes);
      const hasOrderToday = todayOrderedShopKeys.has(getShopKey(customer.id, customer.name, customer.phone));
      return {
        customer,
        totalSold,
        totalPaid,
        totalDue,
        invoiceCount: custInvoices.length,
        orderCount: custOrders.length,
        hasOrderToday,
      };
    });
  }, [linkedMember, restrictedRoutes, allCustomers, saleInvoices, salesOrders, installmentSchemes, dateFrom, dateTo, todayOrderedShopKeys]);

  const filteredCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allRouteCustomers.filter(row => {
      const { customer, totalDue } = row;
      if (selectedRouteFilter !== 'ALL' && (customer.routeArea || '').trim().toLowerCase() !== selectedRouteFilter.trim().toLowerCase()) return false;
      if (customerDueFilter === 'DUE' && totalDue <= 0) return false;
      if (customerDueFilter === 'CLEAR' && totalDue > 0) return false;
      if (q) {
        const hay = [customer.name, customer.nameBn, customer.serialNumber, customer.phone, customer.address, customer.companyName, customer.routeArea]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allRouteCustomers, selectedRouteFilter, customerDueFilter, searchQuery]);

  // 3. Complete Personal History log strictly for linkedMember
  const allHistoryRows = useMemo<HistoryRow[]>(() => {
    if (!linkedMember) return [];
    const memberId = linkedMember.id;
    const rows: HistoryRow[] = [];

    srDsrHistory.forEach(entry => {
      if (entry.memberId !== memberId) return;
      rows.push({
        id: `h-${entry.id}`,
        date: entry.date,
        time: entry.time,
        entryType: entry.entryType,
        partyName: entry.partyName || '—',
        routeArea: entry.routeArea || linkedMember.routeArea || '',
        referenceNo: entry.referenceNo || '—',
        orderAmount: Number(entry.orderAmount) || 0,
        deliveredAmount: Number(entry.deliveredAmount) || 0,
        collectedAmount: Number(entry.collectedAmount) || 0,
        dueAmount: Number(entry.dueAmount) || 0,
        returnAmount: Number(entry.returnAmount) || 0,
        expenseAmount: Number(entry.expenseAmount) || 0,
        status: entry.status,
        notes: entry.notes,
      });
    });

    saleInvoices.forEach(inv => {
      if (inv.srId !== memberId && inv.dsrId !== memberId) return;
      rows.push({
        id: `hi-${inv.id}`,
        date: inv.date,
        entryType: inv.srId === memberId ? 'INVOICE' : 'DELIVERY',
        partyName: inv.customerName || '—',
        routeArea: linkedMember.routeArea || '',
        referenceNo: inv.invoiceNumber,
        orderAmount: inv.srId === memberId ? Number(inv.grandTotal) || 0 : 0,
        deliveredAmount: Number(inv.grandTotal) || 0,
        collectedAmount: Number(inv.paidAmount) || 0,
        dueAmount: Number(inv.dueAmount) || 0,
        returnAmount: 0,
        expenseAmount: 0,
        status: 'COMPLETED',
        notes: inv.notes,
      });
    });

    salesOrders.forEach(ord => {
      if (ord.status === 'CONVERTED_TO_SALE') return;
      if (ord.srId !== memberId && ord.dsrId !== memberId) return;
      rows.push({
        id: `ho-${ord.id}`,
        date: ord.date,
        entryType: ord.srId === memberId ? 'SALES_ORDER' : 'DELIVERY',
        partyName: ord.customerName || '—',
        routeArea: linkedMember.routeArea || '',
        referenceNo: ord.orderNumber,
        orderAmount: ord.srId === memberId ? Number(ord.grandTotal) || 0 : 0,
        deliveredAmount: ord.status === 'DELIVERED' ? Number(ord.grandTotal) || 0 : 0,
        collectedAmount: Number(ord.paidAmount) || 0,
        dueAmount: Math.max(0, (Number(ord.grandTotal) || 0) - (Number(ord.paidAmount) || 0)),
        returnAmount: 0,
        expenseAmount: 0,
        status: ord.status === 'CANCELLED' ? 'CANCELLED' : ord.status === 'DELIVERED' ? 'COMPLETED' : 'PENDING',
        notes: ord.notes,
      });
    });

    rows.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    return rows;
  }, [linkedMember, srDsrHistory, saleInvoices, salesOrders]);

  const filteredHistory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allHistoryRows.filter(r => {
      if (selectedTypeFilter !== 'ALL' && r.entryType !== selectedTypeFilter) return false;
      if (selectedStatusFilter !== 'ALL' && r.status !== selectedStatusFilter) return false;
      if (selectedRouteFilter !== 'ALL' && r.routeArea.trim().toLowerCase() !== selectedRouteFilter.trim().toLowerCase()) return false;
      if (dateFrom && r.date < dateFrom) return false;
      if (dateTo && r.date > dateTo) return false;
      if (q) {
        const hay = [r.partyName, r.referenceNo, r.routeArea, r.notes, getEntryTypeText(r.entryType)].filter(Boolean).join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allHistoryRows, selectedTypeFilter, selectedStatusFilter, selectedRouteFilter, dateFrom, dateTo, searchQuery]);

  // Summary Metrics
  const summary = useMemo(() => {
    const orderTotalSales = filteredOrders.reduce((s, r) => s + r.totalAmount, 0);
    const orderTotalPaid = filteredOrders.reduce((s, r) => s + r.paidAmount, 0);
    const orderTotalDue = filteredOrders.reduce((s, r) => s + r.dueAmount, 0);
    const orderCountOnly = filteredOrders.filter(r => r.source === 'ORDER' || r.source === 'MANUAL_ORDER').length;
    const invoiceCountOnly = filteredOrders.filter(r => r.source === 'INVOICE' || r.source === 'MANUAL_DELIVERY').length;

    const historyCollected = filteredHistory.reduce((s, r) => s + r.collectedAmount, 0);
    const historyDelivered = filteredHistory.reduce((s, r) => s + r.deliveredAmount, 0);
    const historyReturn = filteredHistory.reduce((s, r) => s + r.returnAmount, 0);
    const historyExpense = filteredHistory.reduce((s, r) => s + r.expenseAmount, 0);

    const routeCustSold = filteredCustomers.reduce((s, r) => s + r.totalSold, 0);
    const routeCustPaid = filteredCustomers.reduce((s, r) => s + r.totalPaid, 0);
    const routeCustDue = filteredCustomers.reduce((s, r) => s + r.totalDue, 0);
    const routeDueCustomers = filteredCustomers.filter(r => r.totalDue > 0).length;

    const baseForComm = Math.max(0, (historyDelivered || orderTotalSales) - historyReturn);
    const commission = linkedMember?.commissionRate
      ? Number(((baseForComm * linkedMember.commissionRate) / 100).toFixed(2))
      : 0;
    const targetProgress = linkedMember?.monthlyTarget && linkedMember.monthlyTarget > 0
      ? Math.min(100, Math.round(((historyDelivered || orderTotalSales) / linkedMember.monthlyTarget) * 100))
      : 0;

    return {
      orderTotalSales,
      orderTotalPaid,
      orderTotalDue,
      orderCountOnly,
      invoiceCountOnly,
      totalCollected: Math.max(orderTotalPaid, historyCollected),
      historyReturn,
      historyExpense,
      routeCustSold,
      routeCustPaid,
      routeCustDue,
      routeDueCustomers,
      commission,
      targetProgress,
    };
  }, [filteredOrders, filteredHistory, filteredCustomers, linkedMember]);

  const shopDueList = useMemo(() => {
    const dueList = allRouteCustomers.filter(c => c.totalDue > 0);
    const filtered = duePanelMode === 'TODAY_ORDERED'
      ? dueList.filter(c => c.hasOrderToday)
      : dueList;
    return [...filtered].sort((a, b) => {
      if (a.hasOrderToday !== b.hasOrderToday) return a.hasOrderToday ? -1 : 1;
      return b.totalDue - a.totalDue;
    });
  }, [allRouteCustomers, duePanelMode]);

  const resetFilters = () => {
    setSearchQuery('');
    setSelectedRouteFilter('ALL');
    setSelectedStatusFilter('ALL');
    setSelectedTypeFilter('ALL');
    setCustomerDueFilter('ALL');
    setOrdersDeliveryFilter('ALL');
    setDateFrom('');
    setDateTo('');
  };

  // --- Quick History Entry Modal ---
  const handleOpenAddEntry = (defaultType?: SrDsrHistoryType) => {
    if (!linkedMember) {
      showToast(
        bn
          ? 'আপনার অ্যাকাউন্টে এখনো কোনো SR/DSR প্রোফাইল লিংক করা হয়নি।'
          : 'No SR/DSR profile linked to your account yet.',
        'warning'
      );
      return;
    }
    setEntryForm({
      date: todayStr,
      time: new Date().toTimeString().slice(0, 5),
      entryType: defaultType || (linkedMember.role === 'DSR' ? 'DELIVERY' : 'ORDER'),
      partyId: '',
      partyName: '',
      referenceNo: '',
      orderAmount: '',
      deliveredAmount: '',
      collectedAmount: '',
      dueAmount: '',
      returnAmount: '',
      expenseAmount: '',
      walletId: wallets[0]?.id || '',
      status: defaultType === 'ORDER' ? 'PENDING' : 'COMPLETED',
      notes: '',
    });
    setIsEntryModalOpen(true);
  };

  const handleSaveEntry = (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkedMember) return;
    if (!canCollectDue && (entryForm.entryType === 'COLLECTION' || entryForm.entryType === 'DUE_COLLECTION' || entryForm.entryType === 'DELIVERY')) {
      showToast(
        bn
          ? 'শুধুমাত্র DSR অথবা SR & DSR রোলধারীরাই ডেলিভারি ও বাকি আদায় এন্ট্রি করতে পারবেন।'
          : 'Only DSR or SR & DSR roles can record deliveries or due collections.',
        'warning'
      );
      return;
    }
    const cust = entryForm.partyId
      ? allCustomers.find(c => c.id === entryForm.partyId)
      : undefined;
    if (cust && !isCustomerVisibleToMember(cust, linkedMember, restrictedRoutes)) {
      showToast(
        bn
          ? 'আপনি শুধুমাত্র আপনার নিজের যুক্ত করা অথবা নির্ধারিত রুটের কাস্টমারের এন্ট্রি করতে পারবেন।'
          : 'You can only record entries for your own customers or shared customers in your assigned route.',
        'error'
      );
      return;
    }
    const wallet = wallets.find(w => w.id === entryForm.walletId);
    addSrDsrHistoryEntry({
      date: entryForm.date,
      time: entryForm.time || undefined,
      memberId: linkedMember.id,
      memberName: linkedMember.name,
      memberRole: linkedMember.role,
      entryType: entryForm.entryType,
      routeArea: cust?.routeArea || linkedMember.routeArea || restrictedRoutes[0] || undefined,
      partyId: cust?.id,
      partyName: cust?.name || entryForm.partyName.trim() || undefined,
      referenceNo: entryForm.referenceNo.trim() || undefined,
      orderAmount: Number(entryForm.orderAmount) || 0,
      deliveredAmount: canCollectDue ? (Number(entryForm.deliveredAmount) || 0) : 0,
      collectedAmount: canCollectDue ? (Number(entryForm.collectedAmount) || 0) : 0,
      dueAmount: Number(entryForm.dueAmount) || 0,
      returnAmount: Number(entryForm.returnAmount) || 0,
      expenseAmount: Number(entryForm.expenseAmount) || 0,
      walletId: wallet?.id,
      walletName: wallet?.name,
      status: entryForm.status,
      notes: entryForm.notes.trim() || undefined,
    });
    setIsEntryModalOpen(false);
  };

  // --- Add New Customer / Shop Modal (Owned strictly by logged-in SR/DSR) ---
  const handleOpenAddCustomerModal = (returnToOrder = false) => {
    if (!linkedMember) {
      showToast(
        bn
          ? 'আপনার অ্যাকাউন্টে এখনো কোনো SR/DSR প্রোফাইল লিংক করা হয়নি।'
          : 'No SR/DSR profile linked to your account yet.',
        'warning'
      );
      return;
    }
    setReturnToOrderAfterCustomerAdd(returnToOrder);
    setNewCustomerForm({
      name: '',
      companyName: '',
      phone: '',
      address: '',
      routeArea: restrictedRoutes[0] || linkedMember.routeArea || '',
      openingBalance: '',
      creditLimit: '',
    });
    setIsAddCustomerModalOpen(true);
  };

  const handleSaveNewCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkedMember) return;

    const cleanName = newCustomerForm.name.trim();
    const cleanPhone = newCustomerForm.phone.trim();
    if (!cleanName || !cleanPhone) {
      showToast(
        bn ? 'দোকান/কাস্টমারের নাম ও মোবাইল নম্বর দিন।' : 'Please enter shop/customer name and phone number.',
        'warning'
      );
      return;
    }

    const chosenRoute =
      restrictedRoutes.length > 0
        ? (restrictedRoutes.find(r => isRouteMatch(r, newCustomerForm.routeArea)) || restrictedRoutes[0])
        : (newCustomerForm.routeArea.trim() || linkedMember.routeArea || undefined);

    const existingSamePhone = allCustomers.find(
      c => c.srId === linkedMember.id && (c.phone || '').trim() === cleanPhone
    );
    if (existingSamePhone) {
      showToast(
        bn
          ? `এই মোবাইল নম্বরটি ইতিমধ্যে আপনার তালিকায় "${existingSamePhone.name}" নামে যুক্ত আছে।`
          : `This phone number is already in your list under "${existingSamePhone.name}".`,
        'warning'
      );
      return;
    }

    const created = addParty({
      type: 'CUSTOMER',
      serialNumber: getNextPartySerialNumber('CUSTOMER'),
      name: cleanName,
      companyName: newCustomerForm.companyName.trim() || undefined,
      phone: cleanPhone,
      address: newCustomerForm.address.trim() || undefined,
      routeArea: chosenRoute,
      openingBalance: Math.max(0, Number(newCustomerForm.openingBalance) || 0),
      creditLimit: Math.max(0, Number(newCustomerForm.creditLimit) || 0),
      status: 'ACTIVE',
      srId: linkedMember.id,
      srName: linkedMember.name,
    });

    setIsAddCustomerModalOpen(false);
    if (returnToOrderAfterCustomerAdd) {
      setShopOrderForm(prev => ({ ...prev, customerId: created.id }));
      setIsShopOrderModalOpen(true);
      setReturnToOrderAfterCustomerAdd(false);
    } else if (activePortalTab !== 'customers') {
      setActivePortalTab('customers');
    }
  };

  // --- Create Real Shop Order Modal (SR Master Feature) ---
  const handleOpenShopOrderModal = () => {
    if (!linkedMember) {
      showToast(
        bn
          ? 'আপনার অ্যাকাউন্টে এখনো কোনো SR/DSR প্রোফাইল লিংক করা হয়নি।'
          : 'No SR/DSR profile linked to your account yet.',
        'warning'
      );
      return;
    }
    if (allRouteCustomers.length === 0) {
      showToast(
        bn
          ? 'প্রথমে একটি নতুন কাস্টমার/দোকান যুক্ত করুন, তারপর অর্ডার নিন।'
          : 'Add a customer/shop first, then create an order.',
        'info'
      );
      handleOpenAddCustomerModal(true);
      return;
    }
    const defaultDsr = availableDsrMembers.find(
      m => m.routeArea && restrictedRoutes.length > 0 && restrictedRoutes.some(r => isRouteMatch(m.routeArea, r))
    );
    setShopOrderForm({
      date: todayStr,
      deliveryDate: todayStr,
      customerId: allRouteCustomers[0]?.customer.id || '',
      dsrId: defaultDsr?.id || '',
      quickItemName: '',
      quickAmount: '',
      paidAmount: '',
      notes: '',
    });
    setShopOrderItems([]);
    setPickerProductId('');
    setPickerQty(1);
    setPickerPrice(0);
    setIsShopOrderModalOpen(true);
  };

  const handleAddProductToShopOrder = () => {
    const prod = products.find(p => p.id === pickerProductId);
    if (!prod) {
      showToast(bn ? 'একটি পণ্য নির্বাচন করুন।' : 'Please select a product.', 'warning');
      return;
    }
    const qty = Math.max(1, Number(pickerQty) || 1);
    const price = pickerPrice > 0 ? pickerPrice : Number(prod.salesPrice) || 0;
    const total = Number((qty * price).toFixed(2));
    setShopOrderItems(prev => {
      const existingIdx = prev.findIndex(i => i.productId === prod.id && i.unitPrice === price);
      if (existingIdx >= 0) {
        const next = [...prev];
        const newQty = next[existingIdx].quantity + qty;
        next[existingIdx] = {
          ...next[existingIdx],
          quantity: newQty,
          total: Number((newQty * price).toFixed(2)),
        };
        return next;
      }
      return [
        ...prev,
        {
          productId: prod.id,
          name: prod.name,
          nameBn: prod.nameBn || prod.name,
          unit: prod.unit || 'Pcs',
          unitPrice: price,
          quantity: qty,
          discount: 0,
          discountType: 'flat',
          taxPercent: 0,
          total,
        },
      ];
    });
    setPickerProductId('');
    setPickerQty(1);
    setPickerPrice(0);
  };

  const handleSaveShopOrder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkedMember) return;
    const custRow = allRouteCustomers.find(r => r.customer.id === shopOrderForm.customerId);
    const cust = custRow?.customer;
    if (!cust) {
      showToast(bn ? 'অনুগ্রহ করে দোকান / কাস্টমার নির্বাচন করুন।' : 'Please select a shop/customer.', 'error');
      return;
    }
    if (!isCustomerVisibleToMember(cust, linkedMember, restrictedRoutes)) {
      showToast(
        bn
          ? 'আপনি শুধুমাত্র আপনার নিজের যুক্ত করা অথবা নির্ধারিত রুটের দোকানে অর্ডার নিতে পারবেন।'
          : 'You can only take orders for your own shops or shared shops in your assigned route.',
        'error'
      );
      return;
    }

    let finalItems = [...shopOrderItems];
    if (finalItems.length === 0) {
      const quickAmt = Number(shopOrderForm.quickAmount) || 0;
      if (quickAmt <= 0) {
        showToast(
          bn ? 'কমপক্ষে একটি পণ্য যোগ করুন অথবা অর্ডারের মোট টাকা লিখুন।' : 'Add at least one product or enter the order total.',
          'error'
        );
        return;
      }
      finalItems = [
        {
          productId: `quick-${Date.now()}`,
          name: shopOrderForm.quickItemName.trim() || (bn ? 'শপ অর্ডার প্যাকেজ' : 'Shop Order Package'),
          nameBn: shopOrderForm.quickItemName.trim() || 'শপ অর্ডার প্যাকেজ',
          unit: 'Pcs',
          unitPrice: quickAmt,
          quantity: 1,
          discount: 0,
          discountType: 'flat',
          taxPercent: 0,
          total: quickAmt,
        },
      ];
    }

    const subtotal = finalItems.reduce((s, item) => s + (Number(item.total) || 0), 0);
    const paid = Math.min(subtotal, Math.max(0, Number(shopOrderForm.paidAmount) || 0));
    const selectedDsr = shopOrderForm.dsrId
      ? srDsrMembers.find(m => m.id === shopOrderForm.dsrId)
      : undefined;

    addSalesOrder({
      date: shopOrderForm.date || todayStr,
      deliveryDate: shopOrderForm.deliveryDate || shopOrderForm.date || todayStr,
      customerId: cust.id,
      customerName: cust.name,
      customerPhone: cust.phone,
      customerAddress: cust.address,
      items: finalItems,
      subtotal,
      discount: 0,
      discountType: 'flat',
      taxAmount: 0,
      grandTotal: subtotal,
      status: 'PENDING',
      paidAmount: paid,
      srId: linkedMember.id,
      srName: linkedMember.name,
      dsrId: selectedDsr?.id,
      dsrName: selectedDsr?.name,
      notes: shopOrderForm.notes.trim() || undefined,
    });

    setDispatchDate(shopOrderForm.date || todayStr);
    setDispatchRangeMode('DATE');
    setIsShopOrderModalOpen(false);
  };

  // --- DSR Confirm Delivery Action ---
  const handleOpenDeliveryConfirm = (row: DispatchRow) => {
    if (!linkedMember) return;
    setDeliveringRow(row);
    setDeliveryForm({
      collectedOnOrder: row.paidAmount > 0 ? String(row.paidAmount) : '',
      notes: '',
    });
  };

  const handleConfirmDelivery = (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkedMember || !deliveringRow) return;
    const collected = deliveryForm.collectedOnOrder !== ''
      ? Math.min(deliveringRow.orderAmount, Math.max(0, Number(deliveryForm.collectedOnOrder) || 0))
      : deliveringRow.paidAmount;

    if (deliveringRow.source === 'SALES_ORDER') {
      const existingOrd = salesOrders.find(o => o.id === deliveringRow.sourceId);
      if (existingOrd && existingOrd.status !== 'CONVERTED_TO_SALE') {
        const defaultWalletId = wallets[0]?.id || 'w-cash';
        convertSalesOrderToSale(
          deliveringRow.sourceId,
          collected,
          defaultWalletId,
          'CASH'
        );
      }
      const mergedNote = [existingOrd?.notes, deliveryForm.notes.trim()].filter(Boolean).join(' · ');
      updateSalesOrder(deliveringRow.sourceId, {
        status: 'DELIVERED',
        deliveryDate: todayStr,
        dsrId: linkedMember.id,
        dsrName: linkedMember.name,
        paidAmount: collected,
        notes: mergedNote || undefined,
      });
    } else if (deliveringRow.source === 'HISTORY_ORDER') {
      updateSrDsrHistoryEntry(deliveringRow.sourceId, {
        status: 'COMPLETED',
        deliveredAmount: deliveringRow.orderAmount,
        collectedAmount: collected,
        dueAmount: Math.max(0, deliveringRow.orderAmount - collected),
        notes: [deliveringRow.notes, deliveryForm.notes.trim()].filter(Boolean).join(' · ') || undefined,
      });
      if (deliveringRow.srId !== linkedMember.id) {
        addSrDsrHistoryEntry({
          date: todayStr,
          time: new Date().toTimeString().slice(0, 5),
          memberId: linkedMember.id,
          memberName: linkedMember.name,
          memberRole: linkedMember.role,
          entryType: 'DELIVERY',
          routeArea: deliveringRow.routeArea || linkedMember.routeArea,
          partyId: deliveringRow.customerId || undefined,
          partyName: deliveringRow.customerName,
          referenceNo: deliveringRow.referenceNo,
          orderAmount: 0,
          deliveredAmount: deliveringRow.orderAmount,
          collectedAmount: collected,
          dueAmount: Math.max(0, deliveringRow.orderAmount - collected),
          status: 'COMPLETED',
          notes: deliveryForm.notes.trim() || (bn ? 'SR অর্ডার ডেলিভারি সম্পন্ন' : 'SR order delivered'),
        });
      }
    }

    setDeliveringRow(null);
  };

  // --- Due Collection Modal Action (updates customer due + wallet + daybook + SR/DSR history) ---
  const handleOpenDueCollection = (customer: Party, totalDue: number) => {
    if (!linkedMember) return;
    if (!canCollectDue) {
      showToast(
        bn
          ? 'শুধুমাত্র DSR অথবা SR & DSR রোলধারীরাই বাকি আদায় করতে পারবেন।'
          : 'Only DSR or SR & DSR roles can collect due payments.',
        'warning'
      );
      return;
    }
    setDueCollectionTarget({ customer, totalDue });
    setDueCollectionForm({
      amount: String(totalDue),
      walletId: wallets[0]?.id || '',
      date: todayStr,
      remarks: '',
    });
  };

  const handleSaveDueCollection = (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkedMember || !dueCollectionTarget || !canCollectDue) return;
    const amt = Number(dueCollectionForm.amount) || 0;
    const wallet = wallets.find(w => w.id === dueCollectionForm.walletId);
    const remarks =
      dueCollectionForm.remarks.trim() ||
      (bn
        ? `${linkedMember.name} কর্তৃক বাকি আদায় (${dueCollectionTarget.customer.name})`
        : `Due collected by ${linkedMember.name} from ${dueCollectionTarget.customer.name}`);

    const ok = recordPaymentIn({
      partyId: dueCollectionTarget.customer.id,
      amount: amt,
      walletId: dueCollectionForm.walletId,
      date: dueCollectionForm.date || todayStr,
      remarks,
    });

    if (ok) {
      addSrDsrHistoryEntry({
        date: dueCollectionForm.date || todayStr,
        time: new Date().toTimeString().slice(0, 5),
        memberId: linkedMember.id,
        memberName: linkedMember.name,
        memberRole: linkedMember.role,
        entryType: 'DUE_COLLECTION',
        routeArea: dueCollectionTarget.customer.routeArea || linkedMember.routeArea,
        partyId: dueCollectionTarget.customer.id,
        partyName: dueCollectionTarget.customer.name,
        referenceNo: `DUE-${dueCollectionTarget.customer.serialNumber || dueCollectionTarget.customer.id.slice(-4)}`,
        collectedAmount: amt,
        dueAmount: Math.max(0, dueCollectionTarget.totalDue - amt),
        walletId: wallet?.id,
        walletName: wallet?.name,
        status: 'COMPLETED',
        notes: remarks,
      });
      setDueCollectionTarget(null);
    }
  };

  const handleExportCsv = () => {
    const csvRows: string[][] = [];
    if (activePortalTab === 'customers') {
      csvRows.push(['Code', 'Customer', 'Phone', 'Address', 'Route', 'Orders', 'Invoices', 'Total Sales', 'Total Paid', 'Current Due']);
      filteredCustomers.forEach(r => {
        csvRows.push([
          r.customer.serialNumber || '',
          r.customer.name,
          r.customer.phone,
          r.customer.address,
          r.customer.routeArea || '',
          String(r.orderCount),
          String(r.invoiceCount),
          String(r.totalSold),
          String(r.totalPaid),
          String(r.totalDue),
        ]);
      });
    } else if (activePortalTab === 'history') {
      csvRows.push(['Date', 'Type', 'Customer', 'Route', 'Ref', 'Order', 'Delivered', 'Collected', 'Due', 'Return', 'Expense', 'Status', 'Notes']);
      filteredHistory.forEach(r => {
        csvRows.push([
          r.date,
          getEntryTypeText(r.entryType),
          r.partyName,
          r.routeArea,
          r.referenceNo,
          String(r.orderAmount),
          String(r.deliveredAmount),
          String(r.collectedAmount),
          String(r.dueAmount),
          String(r.returnAmount),
          String(r.expenseAmount),
          r.status,
          r.notes || '',
        ]);
      });
    } else {
      csvRows.push(['Date', 'Ref No', 'Customer', 'Phone', 'Route', 'SR', 'DSR', 'Order Amount', 'Paid', 'Shop Total Due', 'Delivery Status', 'Notes']);
      filteredOrders.forEach(r => {
        csvRows.push([
          r.date,
          r.referenceNo,
          r.customerName,
          r.customerPhone,
          r.routeArea,
          r.srName || '',
          r.dsrName || '',
          String(r.totalAmount),
          String(r.paidAmount),
          String(r.shopTotalDue),
          getStatusText(r.status),
          r.notes || '',
        ]);
      });
    }
    const content = csvRows
      .map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob(['\uFEFF' + content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `sr_dsr_${activePortalTab}_${todayStr}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast(bn ? 'CSV ডাউনলোড সম্পন্ন হয়েছে।' : 'CSV downloaded.', 'success');
  };

  const navItems: Array<{
    id: PortalTab;
    labelBn: string;
    labelEn: string;
    shortBn: string;
    shortEn: string;
    count?: number;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'overview', labelBn: 'ড্যাশবোর্ড', labelEn: 'Dashboard', shortBn: 'হোম', shortEn: 'Home', icon: LayoutGrid },
    { id: 'orders', labelBn: 'অর্ডার ও বিক্রি', labelEn: 'Orders & Sales', shortBn: 'অর্ডার', shortEn: 'Orders', count: allOrdersAndSales.length, icon: ShoppingBag },
    { id: 'customers', labelBn: 'রুটের কাস্টমার', labelEn: 'Route Customers', shortBn: 'কাস্টমার', shortEn: 'Customers', count: allRouteCustomers.length, icon: Users },
    { id: 'history', labelBn: 'আমার হিস্টোরি', labelEn: 'My History', shortBn: 'হিস্টোরি', shortEn: 'History', count: allHistoryRows.length, icon: History },
  ];

  const activeNavItem = navItems.find(item => item.id === activePortalTab) || navItems[0];

  const handleSelectNav = (tab: PortalTab) => {
    setActivePortalTab(tab);
    setIsSidebarOpen(false);
  };

  const hasActiveFilters = Boolean(
    searchQuery ||
      selectedRouteFilter !== 'ALL' ||
      selectedStatusFilter !== 'ALL' ||
      selectedTypeFilter !== 'ALL' ||
      customerDueFilter !== 'ALL' ||
      ordersDeliveryFilter !== 'ALL' ||
      dateFrom ||
      dateTo
  );

  const selectedShopOrderCustomer = allRouteCustomers.find(
    r => r.customer.id === shopOrderForm.customerId
  );
  const shopOrderItemsSubtotal = shopOrderItems.reduce((s, i) => s + (Number(i.total) || 0), 0);
  const shopOrderPreviewTotal =
    shopOrderItems.length > 0 ? shopOrderItemsSubtotal : Number(shopOrderForm.quickAmount) || 0;

  return (
    <div className="min-h-screen w-full srdsr-3d-portal text-slate-900 dark:text-slate-100 flex">
      {/* Mobile Sidebar Backdrop */}
      {isSidebarOpen && (
        <div
          onClick={() => setIsSidebarOpen(false)}
          className="fixed inset-0 z-40 bg-slate-950/60 md:hidden print:hidden"
          aria-hidden="true"
        />
      )}

      {/* Left Sidebar Navigation */}
      <aside
        aria-label="SR & DSR Sidebar Navigation"
        className={`fixed md:sticky top-0 left-0 z-50 md:z-30 h-screen w-64 shrink-0 srdsr-3d-sidebar border-r border-slate-200/80 dark:border-slate-800/80 flex flex-col transition-transform duration-200 ease-out print:hidden ${
          isSidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        <div className="h-14 md:h-16 px-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={() => handleSelectNav('overview')}
            className="text-base font-bold tracking-tight text-slate-900 dark:text-white truncate text-left cursor-pointer"
            title={companySettings.name || (bn ? 'এসআর ও ডিএসআর পোর্টাল' : 'SR & DSR Portal')}
          >
            {companySettings.name || (bn ? 'এসআর ও ডিএসআর পোর্টাল' : 'SR & DSR Portal')}
          </button>
          <button
            type="button"
            onClick={() => setIsSidebarOpen(false)}
            className="md:hidden p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            aria-label={bn ? 'মেনু বন্ধ করুন' : 'Close sidebar'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {navItems.map(item => {
            const Icon = item.icon;
            const active = activePortalTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectNav(item.id)}
                className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors duration-75 cursor-pointer whitespace-nowrap ${
                  active
                    ? 'portal-3d-nav-active font-semibold'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-white/80 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-slate-500 dark:text-slate-400'}`} />
                  <span className="truncate">{bn ? item.labelBn : item.labelEn}</span>
                </span>
                {typeof item.count === 'number' && (
                  <span className={`font-mono tabular-nums text-xs shrink-0 ${active ? 'text-blue-100' : 'text-slate-400 dark:text-slate-500'}`}>
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3 shrink-0">
          <div className="min-w-0 space-y-0.5">
            <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
              {linkedMember ? linkedMember.name : currentUser.fullName}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {getRoleText(effectiveRole)}
              {restrictedRoutes.length > 0 ? ` · ${restrictedRoutes.join(', ')}` : ''}
            </p>
          </div>

          <button
            type="button"
            onClick={logout}
            className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-xl portal-3d-btn-secondary text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-4 h-4" />
            <span>{bn ? 'লগআউট' : 'Log Out'}</span>
          </button>
        </div>
      </aside>

      {/* Right Workspace Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 h-14 md:h-16 srdsr-3d-header print:hidden">
          <div className="h-full w-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setIsSidebarOpen(true)}
                className="md:hidden p-2 -ml-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                aria-label={bn ? 'মেনু খুলুন' : 'Open navigation menu'}
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="flex items-center gap-2 text-sm min-w-0">
                <span className="hidden sm:inline text-slate-500 dark:text-slate-400 truncate">
                  {bn ? 'এসআর ও ডিএসআর পোর্টাল' : 'SR & DSR Portal'}
                </span>
                <span className="hidden sm:inline text-slate-300 dark:text-slate-700" aria-hidden="true">/</span>
                <span className="font-semibold text-slate-900 dark:text-white truncate">
                  {bn ? activeNavItem.labelBn : activeNavItem.labelEn}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {pendingDeliveryRows.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setActivePortalTab('overview');
                    setDispatchRangeMode('ALL_PENDING');
                  }}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-950/70 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span className="font-mono tabular-nums">
                    {bn
                      ? `ডেলিভারি বাকি: ${pendingDeliveryRows.length}`
                      : `Pending: ${pendingDeliveryRows.length}`}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={logout}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl portal-3d-btn-secondary text-slate-800 dark:text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>{bn ? 'লগআউট' : 'Log Out'}</span>
              </button>
            </div>
          </div>
        </header>

        {/* Print-only Header */}
        <div className="hidden print:block p-6 border-b border-slate-300 text-center">
          <h1 className="text-xl font-bold text-slate-900">{companySettings.name || 'Company'}</h1>
          <p className="text-sm text-slate-700 mt-1">
            {linkedMember
              ? `${linkedMember.name} · ${getRoleText(linkedMember.role)} · ${restrictedRoutes.join(', ')}`
              : currentUser.fullName}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">
            {bn
              ? (activePortalTab === 'customers' ? 'রুটের কাস্টমার ও বাকির তালিকা' : activePortalTab === 'history' ? 'ব্যক্তিগত হিস্টোরি রিপোর্ট' : 'অর্ডার, ডেলিভারি ও বিক্রির রিপোর্ট')
              : (activePortalTab === 'customers' ? 'Route Customers & Due Report' : activePortalTab === 'history' ? 'Personal History Report' : 'Orders, Delivery & Sales Report')}
          </p>
        </div>

        <main className="flex-1 w-full px-4 sm:px-6 lg:px-8 pt-6 pb-24 md:pb-12 space-y-6">
          {/* 3D Hero Identity & Command Deck */}
          <section className="portal-3d-hero rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5 text-white print:hidden relative overflow-hidden">
            <div className="flex items-center gap-4 min-w-0 relative z-10">
              <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl portal-3d-emblem flex items-center justify-center shrink-0 select-none">
                <span className="text-2xl sm:text-3xl font-black tracking-tight text-white drop-shadow-sm">
                  {(linkedMember ? linkedMember.name : currentUser.fullName).trim().charAt(0).toUpperCase()}
                </span>
              </div>
              <div className="space-y-1.5 min-w-0">
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white text-balance">
                  {linkedMember ? linkedMember.name : currentUser.fullName}
                </h1>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:text-sm text-slate-300">
                  <span className="text-blue-200 font-semibold">{getRoleText(effectiveRole)}</span>
                  {linkedMember?.code && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums text-slate-200">{linkedMember.code}</span>
                    </>
                  )}
                  {linkedMember?.phone && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums text-slate-200">{linkedMember.phone}</span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span className="text-emerald-300 font-medium">
                    {restrictedRoutes.length > 0
                      ? `${bn ? 'রুট' : 'Route'}: ${restrictedRoutes.join(', ')}`
                      : (bn ? 'রুট নির্ধারিত হয়নি' : 'No route assigned')}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0 relative z-10">
              <button
                type="button"
                onClick={() => setLanguage(language === 'en' ? 'bn' : 'en')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white shadow-[0_3px_0_rgba(2,6,23,0.45)] active:translate-y-0.5 transition-transform duration-75 cursor-pointer whitespace-nowrap"
              >
                <Globe className="w-3.5 h-3.5" />
                <span>{language === 'en' ? 'বাংলা' : 'English'}</span>
              </button>
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                className="inline-flex items-center justify-center p-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white shadow-[0_3px_0_rgba(2,6,23,0.45)] active:translate-y-0.5 transition-transform duration-75 cursor-pointer"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
              {canExport && (
                <>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white shadow-[0_3px_0_rgba(2,6,23,0.45)] active:translate-y-0.5 transition-transform duration-75 cursor-pointer whitespace-nowrap"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>{bn ? 'প্রিন্ট' : 'Print'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white shadow-[0_3px_0_rgba(2,6,23,0.45)] active:translate-y-0.5 transition-transform duration-75 cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>CSV</span>
                  </button>
                </>
              )}
              {linkedMember && (
                <button
                  type="button"
                  onClick={() => handleOpenAddCustomerModal(false)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl bg-white text-slate-900 hover:bg-slate-100 border border-white/80 shadow-[0_3px_0_rgba(148,163,184,0.65)] active:translate-y-0.5 transition-transform duration-75 cursor-pointer whitespace-nowrap"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>{bn ? 'নতুন কাস্টমার' : 'Add Customer'}</span>
                </button>
              )}
              {canAdd && linkedMember && isSrRole && (
                <button
                  type="button"
                  onClick={handleOpenShopOrderModal}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-xl portal-3d-btn-primary text-white cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{bn ? 'নতুন শপ অর্ডার' : 'New Shop Order'}</span>
                </button>
              )}
            </div>
          </section>

          {/* Unlinked Profile Notice */}
          {!linkedMember && (
            <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/80 flex items-start gap-3 text-sm text-amber-900 dark:text-amber-200">
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              <div>
                <p className="font-semibold">
                  {bn ? 'আপনার আইডির সাথে কোনো SR/DSR প্রোফাইল যুক্ত করা হয়নি' : 'No SR/DSR profile linked to your login'}
                </p>
                <p className="text-xs text-amber-800 dark:text-amber-300 mt-0.5">
                  {bn
                    ? 'আপনার অর্ডার, ডেলিভারি ও বাকি দেখার জন্য অনুগ্রহ করে এডমিনের সাথে যোগাযোগ করুন।'
                    : 'Please contact an Admin to link your SR/DSR member profile to this login.'}
                </p>
              </div>
            </div>
          )}

          {/* Top 3D Floating KPI Depth Tiles */}
          <section className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
            <div className="portal-3d-kpi p-4 sm:p-5 overflow-hidden">
              <div className="h-1 w-full bg-gradient-to-r from-blue-500 to-cyan-400 rounded-t-md absolute top-0 left-0" />
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {bn ? 'আজ অর্ডারকৃত দোকান' : 'Shops Ordered Today'}
              </p>
              <p className="mt-2 text-2xl sm:text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {todayDispatchSummary.uniqueShops}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {bn
                  ? `আজ অর্ডার: ${todayDispatchSummary.totalOrders} টি`
                  : `${todayDispatchSummary.totalOrders} orders today`}
              </p>
            </div>

            <div className="portal-3d-kpi p-4 sm:p-5 overflow-hidden">
              <div className="h-1 w-full bg-gradient-to-r from-emerald-500 to-teal-400 rounded-t-md absolute top-0 left-0" />
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {bn ? 'আজ ডেলিভারি সম্পন্ন' : 'Delivered Today'}
              </p>
              <p className="mt-2 text-2xl sm:text-3xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                {todayDispatchSummary.deliveredShops}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums truncate">
                {formatCurrency(todayDispatchSummary.deliveredAmount)}
              </p>
            </div>

            <div className="portal-3d-kpi p-4 sm:p-5 overflow-hidden">
              <div className={`h-1 w-full rounded-t-md absolute top-0 left-0 ${todayDispatchSummary.allPendingShops > 0 ? 'bg-gradient-to-r from-amber-500 to-orange-400' : 'bg-gradient-to-r from-emerald-500 to-teal-400'}`} />
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {bn ? 'ডেলিভারি বাকি দোকান' : 'Pending Delivery'}
              </p>
              <p className={`mt-2 text-2xl sm:text-3xl font-bold font-mono tabular-nums ${
                todayDispatchSummary.allPendingShops > 0
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-emerald-700 dark:text-emerald-400'
              }`}>
                {todayDispatchSummary.allPendingShops}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums truncate">
                {bn
                  ? `${todayDispatchSummary.allPendingOrders} অর্ডার · ${formatCurrency(todayDispatchSummary.allPendingAmount)}`
                  : `${todayDispatchSummary.allPendingOrders} orders · ${formatCurrency(todayDispatchSummary.allPendingAmount)}`}
              </p>
            </div>

            <div className="portal-3d-kpi p-4 sm:p-5 overflow-hidden">
              <div className="h-1 w-full bg-gradient-to-r from-indigo-500 to-blue-400 rounded-t-md absolute top-0 left-0" />
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {bn ? 'মোট বিক্রি ও অর্ডার' : 'Total Sales'}
              </p>
              <p className="mt-2 text-2xl sm:text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-white truncate">
                {formatCurrency(summary.orderTotalSales)}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums truncate">
                {bn ? `আদায়: ${formatCurrency(summary.totalCollected)}` : `Paid: ${formatCurrency(summary.totalCollected)}`}
              </p>
            </div>

            <div className="portal-3d-kpi p-4 sm:p-5 overflow-hidden">
              <div className="h-1 w-full bg-gradient-to-r from-rose-500 to-red-400 rounded-t-md absolute top-0 left-0" />
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {bn ? 'দোকানগুলোতে মোট বাকি' : 'Total Shop Due'}
              </p>
              <p className="mt-2 text-2xl sm:text-3xl font-bold font-mono tabular-nums text-rose-700 dark:text-rose-400 truncate">
                {formatCurrency(summary.routeCustDue)}
              </p>
              <p className="mt-1 text-[11px] text-rose-600 dark:text-rose-400 tabular-nums truncate">
                {bn ? `বাকি আছে: ${summary.routeDueCustomers} টি দোকান` : `${summary.routeDueCustomers} shops due`}
              </p>
            </div>

            <div className="portal-3d-kpi p-4 sm:p-5 overflow-hidden">
              <div className="h-1 w-full bg-gradient-to-r from-slate-600 to-slate-400 rounded-t-md absolute top-0 left-0" />
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {linkedMember?.monthlyTarget ? (bn ? 'মাসিক টার্গেট' : 'Monthly Target') : (bn ? 'রুটের দোকান ও কমিশন' : 'Shops & Comm.')}
              </p>
              <p className="mt-2 text-2xl sm:text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-white truncate">
                {linkedMember?.monthlyTarget ? `${summary.targetProgress}%` : `${allRouteCustomers.length}`}
              </p>
              {linkedMember?.monthlyTarget ? (
                <div className="mt-2 h-1.5 w-full bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-blue-600 to-cyan-500 rounded-full"
                    style={{ width: `${summary.targetProgress}%` }}
                  />
                </div>
              ) : (
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums truncate">
                  {linkedMember?.commissionRate
                    ? `${bn ? 'কমিশন' : 'Comm.'}: ${formatCurrency(summary.commission)}`
                    : (bn ? 'রুটের মোট কাস্টমার' : 'Total route shops')}
                </p>
              )}
            </div>
          </section>

          {/* Shared Filters Bar (Shown on Orders / Customers / History) */}
          {activePortalTab !== 'overview' && (
            <section className="flex flex-wrap items-center gap-2.5 print:hidden">
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder={
                    activePortalTab === 'customers'
                      ? (bn ? 'দোকান, ফোন বা ঠিকানা খুঁজুন...' : 'Search shop, phone, address...')
                      : (bn ? 'নম্বর, দোকান, SR/DSR বা নোট খুঁজুন...' : 'Search ref, shop, SR/DSR, note...')
                  }
                  className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                />
              </div>

              {restrictedRoutes.length > 1 && (
                <select
                  value={selectedRouteFilter}
                  onChange={e => setSelectedRouteFilter(e.target.value)}
                  className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200"
                >
                  <option value="ALL">{bn ? 'সকল নির্ধারিত রুট' : 'All Assigned Routes'}</option>
                  {restrictedRoutes.map(r => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              )}

              {activePortalTab === 'orders' && (
                <div className="flex items-center p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg">
                  {([
                    { id: 'ALL', bn: 'সকল', en: 'All' },
                    { id: 'TODAY', bn: 'আজকের', en: 'Today' },
                    { id: 'PENDING_DELIVERY', bn: 'ডেলিভারি বাকি', en: 'Pending' },
                    { id: 'DELIVERED', bn: 'ডেলিভারি সম্পন্ন', en: 'Delivered' },
                  ] as const).map(mode => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => setOrdersDeliveryFilter(mode.id)}
                      className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                        ordersDeliveryFilter === mode.id
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {bn ? mode.bn : mode.en}
                    </button>
                  ))}
                </div>
              )}

              {activePortalTab === 'customers' && (
                <div className="flex flex-wrap items-center gap-2 ml-auto">
                  <div className="flex items-center p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg">
                    {(['ALL', 'DUE', 'CLEAR'] as const).map(mode => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setCustomerDueFilter(mode)}
                        className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                          customerDueFilter === mode
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {mode === 'ALL' ? (bn ? 'সকল' : 'All') : mode === 'DUE' ? (bn ? 'বাকি আছে' : 'With Due') : (bn ? 'পরিশোধিত' : 'Clear')}
                      </button>
                    ))}
                  </div>
                  {linkedMember && (
                    <button
                      type="button"
                      onClick={() => handleOpenAddCustomerModal(false)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>{bn ? 'নতুন কাস্টমার যোগ' : 'Add Customer'}</span>
                    </button>
                  )}
                </div>
              )}

              {activePortalTab === 'history' && (
                <select
                  value={selectedTypeFilter}
                  onChange={e => setSelectedTypeFilter(e.target.value)}
                  className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200"
                >
                  <option value="ALL">{bn ? 'সকল ধরন' : 'All Types'}</option>
                  {['ORDER', 'SALES_ORDER', 'INVOICE', 'DELIVERY', 'COLLECTION', 'DUE_COLLECTION', 'RETURN', 'VISIT', 'EXPENSE', 'NOTE'].map(t => (
                    <option key={t} value={t}>{getEntryTypeText(t)}</option>
                  ))}
                </select>
              )}

              {(activePortalTab === 'orders' || activePortalTab === 'history') && (
                <select
                  value={selectedStatusFilter}
                  onChange={e => setSelectedStatusFilter(e.target.value)}
                  className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200"
                >
                  <option value="ALL">{bn ? 'সকল স্ট্যাটাস' : 'All Status'}</option>
                  <option value="COMPLETED">{bn ? 'ডেলিভারি সম্পন্ন' : 'Delivered'}</option>
                  <option value="PENDING">{bn ? 'ডেলিভারি বাকি' : 'Pending Delivery'}</option>
                  <option value="CANCELLED">{bn ? 'বাতিল' : 'Cancelled'}</option>
                </select>
              )}

              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  value={dateFrom}
                  onChange={e => setDateFrom(e.target.value)}
                  className="px-2.5 py-2 text-xs sm:text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200"
                />
                <span className="text-slate-400 text-xs">–</span>
                <input
                  type="date"
                  value={dateTo}
                  onChange={e => setDateTo(e.target.value)}
                  className="px-2.5 py-2 text-xs sm:text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200"
                />
              </div>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="px-2.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer whitespace-nowrap"
                >
                  {bn ? 'রিসেট' : 'Reset'}
                </button>
              )}
            </section>
          )}

          {/* TAB 1: MASTER SR & DSR OVERVIEW DASHBOARD */}
          {activePortalTab === 'overview' && (
            <div className="space-y-6">
              {/* Primary Daily SR <-> DSR Master Coordination Panel */}
              <section className="portal-3d-surface overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <Truck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                      <span>
                        {effectiveRole === 'DSR'
                          ? (bn ? 'SR-এর আজকের অর্ডার, ডেলিভারি ও দোকানের বাকি' : "SR's Shop Orders, Pending Deliveries & Shop Dues")
                          : effectiveRole === 'SR_DSR'
                          ? (bn ? 'আজকের শপ অর্ডার, DSR ডেলিভারি ও দোকানের বাকি' : "Today's Shop Orders, Deliveries & Shop Dues")
                          : (bn ? 'আজকের অর্ডারকৃত দোকান ও DSR ডেলিভারি স্ট্যাটাস' : "Today's Ordered Shops & DSR Delivery Status")}
                      </span>
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                      {dispatchRangeMode === 'ALL_PENDING'
                        ? (bn
                            ? `সব তারিখের ডেলিভারি বাকি: ${dispatchSummary.allPendingShops} টি দোকান (${dispatchSummary.allPendingOrders} টি অর্ডার)`
                            : `All pending deliveries: ${dispatchSummary.allPendingShops} shops (${dispatchSummary.allPendingOrders} orders)`)
                        : (bn
                            ? `${dispatchDate === todayStr ? 'আজ' : dispatchDate}: মোট ${dispatchSummary.uniqueShops} টি দোকানে ${dispatchSummary.totalOrders} টি অর্ডার · সম্পন্ন ${dispatchSummary.deliveredShops} টি · ডেলিভারি বাকি ${dispatchSummary.pendingShops} টি`
                            : `${dispatchDate === todayStr ? 'Today' : dispatchDate}: ${dispatchSummary.uniqueShops} shops (${dispatchSummary.totalOrders} orders) · ${dispatchSummary.deliveredShops} delivered · ${dispatchSummary.pendingShops} pending`)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                      <button
                        type="button"
                        onClick={() => {
                          setDispatchRangeMode('DATE');
                          setDispatchDate(todayStr);
                        }}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                          dispatchRangeMode === 'DATE' && dispatchDate === todayStr
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {bn ? 'আজ' : 'Today'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDispatchRangeMode('ALL_PENDING')}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                          dispatchRangeMode === 'ALL_PENDING'
                            ? 'bg-white dark:bg-slate-900 text-amber-700 dark:text-amber-400 shadow-xs font-semibold'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {bn ? `সব বাকি (${pendingDeliveryRows.length})` : `All Pending (${pendingDeliveryRows.length})`}
                      </button>
                    </div>

                    <input
                      type="date"
                      value={dispatchDate}
                      onChange={e => {
                        setDispatchDate(e.target.value || todayStr);
                        setDispatchRangeMode('DATE');
                      }}
                      className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 font-mono"
                    />
                  </div>
                </div>

                {/* Role-Focused 4-Column 3D Dispatch Sub-Tiles */}
                <div className="p-4 grid grid-cols-2 lg:grid-cols-4 gap-3 bg-slate-100/60 dark:bg-slate-950/40 border-b border-slate-200/80 dark:border-slate-800">
                  <div className="portal-3d-subtile px-4 py-3.5">
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {effectiveRole === 'DSR'
                        ? (bn ? 'SR আজ অর্ডার করছে' : 'SR Ordered Shops')
                        : (bn ? 'আজ অর্ডারকৃত দোকান' : 'Shops Ordered')}
                    </p>
                    <p className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                      {bn ? `${dispatchSummary.uniqueShops} টি দোকান` : `${dispatchSummary.uniqueShops} shops`}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      {bn ? `${dispatchSummary.totalOrders} অর্ডার · ${formatCurrency(dispatchSummary.totalOrderAmount)}` : `${dispatchSummary.totalOrders} orders · ${formatCurrency(dispatchSummary.totalOrderAmount)}`}
                    </p>
                  </div>

                  <div className="portal-3d-subtile px-4 py-3.5">
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {effectiveRole === 'SR'
                        ? (bn ? 'DSR ডেলিভারি দিয়েছে' : 'Delivered by DSR')
                        : (bn ? 'ডেলিভারি সম্পন্ন' : 'Delivered')}
                    </p>
                    <p className="mt-1 text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      {bn ? `${dispatchSummary.deliveredShops} টি দোকান` : `${dispatchSummary.deliveredShops} shops`}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      {bn ? `${dispatchSummary.deliveredOrders} অর্ডার · ${formatCurrency(dispatchSummary.deliveredAmount)}` : `${dispatchSummary.deliveredOrders} orders · ${formatCurrency(dispatchSummary.deliveredAmount)}`}
                    </p>
                  </div>

                  <div className="portal-3d-subtile px-4 py-3.5">
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {bn ? 'ডেলিভারি দেওয়া বাকি' : 'Pending Delivery'}
                    </p>
                    <p className={`mt-1 text-lg font-bold font-mono tabular-nums ${
                      dispatchSummary.pendingShops > 0
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-emerald-700 dark:text-emerald-400'
                    }`}>
                      {bn ? `${dispatchSummary.pendingShops} টি দোকান` : `${dispatchSummary.pendingShops} shops`}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      {bn ? `${dispatchSummary.pendingOrders} অর্ডার · ${formatCurrency(dispatchSummary.pendingAmount)}` : `${dispatchSummary.pendingOrders} orders · ${formatCurrency(dispatchSummary.pendingAmount)}`}
                    </p>
                  </div>

                  <div className="portal-3d-subtile px-4 py-3.5">
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {bn ? 'বাকি থাকা রুটের দোকান' : 'Route Shops Due'}
                    </p>
                    <p className="mt-1 text-lg font-bold font-mono tabular-nums text-rose-700 dark:text-rose-400">
                      {formatCurrency(summary.routeCustDue)}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      {bn ? `${summary.routeDueCustomers} টি দোকানে টাকা বাকি` : `${summary.routeDueCustomers} shops with due`}
                    </p>
                  </div>
                </div>

                {/* Inline Delivery State Sub-Filter Bar */}
                {dispatchRangeMode === 'DATE' && (
                  <div className="px-5 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-1.5">
                      {([
                        { id: 'ALL', label: bn ? `সব (${dateFilteredDispatchRows.length})` : `All (${dateFilteredDispatchRows.length})` },
                        { id: 'PENDING_DELIVERY', label: bn ? `ডেলিভারি বাকি (${dispatchSummary.pendingOrders})` : `Pending (${dispatchSummary.pendingOrders})` },
                        { id: 'DELIVERED', label: bn ? `ডেলিভারি সম্পন্ন (${dispatchSummary.deliveredOrders})` : `Delivered (${dispatchSummary.deliveredOrders})` },
                      ] as const).map(tab => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setDispatchFilter(tab.id)}
                          className={`px-3 py-1.5 rounded-lg font-medium transition-colors cursor-pointer whitespace-nowrap ${
                            dispatchFilter === tab.id
                              ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 font-semibold'
                              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => setActivePortalTab('orders')}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer whitespace-nowrap"
                    >
                      <span>{bn ? 'সব অর্ডার দেখুন' : 'View all orders'}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {/* Dispatch Table */}
                {displayedDispatchRows.length === 0 ? (
                  <div className="p-8 text-center space-y-2">
                    <Store className="w-7 h-7 text-slate-400 mx-auto" />
                    <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                      {dispatchRangeMode === 'ALL_PENDING'
                        ? (bn ? 'এই মুহূর্তে কোনো দোকানে ডেলিভারি দেওয়া বাকি নেই' : 'No shops currently have pending deliveries')
                        : dispatchFilter === 'PENDING_DELIVERY'
                        ? (bn ? 'এই তারিখে কোনো দোকানে ডেলিভারি বাকি নেই' : 'No pending deliveries for this date')
                        : (bn ? 'এই তারিখে এখনো কোনো শপ অর্ডার পাওয়া যায়নি' : 'No shop orders recorded for this date')}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {isSrRole && canAdd
                        ? (bn ? 'উপরের "নতুন শপ অর্ডার" বাটনে ক্লিক করে দোকানের অর্ডার নিন।' : 'Click "New Shop Order" above to record an order.')
                        : (bn ? 'SR কোনো দোকানে অর্ডার করলে সাথে সাথে এখানে দেখা যাবে।' : 'Orders placed by SRs on your route appear here automatically.')}
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs font-semibold text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                        <tr>
                          <th className="px-5 py-2.5">{bn ? 'দোকান ও রুট' : 'Shop & Route'}</th>
                          <th className="px-3 py-2.5">{bn ? 'অর্ডার ও তারিখ' : 'Order & Date'}</th>
                          <th className="px-3 py-2.5">{bn ? 'SR / DSR' : 'SR / DSR'}</th>
                          <th className="px-3 py-2.5 text-right">{bn ? 'অর্ডার টাকা' : 'Order Amt'}</th>
                          <th className="px-3 py-2.5 text-right">{bn ? 'দোকানের বাকি' : 'Shop Due'}</th>
                          <th className="px-3 py-2.5 text-right">{bn ? 'ডেলিভারি অবস্থা' : 'Delivery Status'}</th>
                          <th className="px-5 py-2.5 text-right print:hidden">{bn ? 'অ্যাকশন' : 'Action'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {displayedDispatchRows.map(row => {
                          const matchedParty = allCustomers.find(c => c.id === row.customerId);
                          return (
                            <tr key={row.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                              <td className="px-5 py-3">
                                <p className="font-semibold text-slate-900 dark:text-white leading-snug">
                                  {row.customerName}
                                </p>
                                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-1.5">
                                  {row.customerPhone && (
                                    <a href={`tel:${row.customerPhone}`} className="font-mono tabular-nums hover:text-blue-600 dark:hover:text-blue-400 hover:underline">
                                      {row.customerPhone}
                                    </a>
                                  )}
                                  {row.customerPhone && row.routeArea && <span aria-hidden="true">·</span>}
                                  {row.routeArea && <span>{row.routeArea}</span>}
                                </p>
                              </td>
                              <td className="px-3 py-3">
                                <p className="font-mono tabular-nums font-medium text-slate-900 dark:text-white text-xs sm:text-sm">
                                  {row.referenceNo}
                                  {row.convertedInvoiceNo && (
                                    <span className="text-slate-400 dark:text-slate-500 font-normal"> → {row.convertedInvoiceNo}</span>
                                  )}
                                </p>
                                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                                  {row.date}
                                  {row.itemsSummary ? ` · ${row.itemsSummary}` : ''}
                                </p>
                              </td>
                              <td className="px-3 py-3 text-xs">
                                <p className="text-slate-700 dark:text-slate-300">
                                  <span className="text-slate-400 dark:text-slate-500">SR: </span>
                                  {row.srName || '—'}
                                </p>
                                <p className="text-slate-600 dark:text-slate-400 mt-0.5">
                                  <span className="text-slate-400 dark:text-slate-500">DSR: </span>
                                  {row.dsrName || (bn ? 'অনির্ধারিত' : 'Unassigned')}
                                </p>
                              </td>
                              <td className="px-3 py-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                                {formatCurrency(row.orderAmount)}
                              </td>
                              <td className={`px-3 py-3 text-right font-mono tabular-nums font-bold whitespace-nowrap ${
                                row.shopTotalDue > 0 ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'
                              }`}>
                                {formatCurrency(row.shopTotalDue)}
                              </td>
                              <td className="px-3 py-3 text-right whitespace-nowrap">
                                {row.deliveryState === 'DELIVERED' ? (
                                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    <span>{bn ? 'ডেলিভারি সম্পন্ন' : 'Delivered'}</span>
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-400">
                                    <Clock className="w-3.5 h-3.5" />
                                    <span>{bn ? 'ডেলিভারি বাকি' : 'Pending Delivery'}</span>
                                  </span>
                                )}
                              </td>
                              <td className="px-5 py-3 text-right whitespace-nowrap print:hidden">
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  {isDsrRole && row.deliveryState === 'PENDING_DELIVERY' && row.source !== 'INVOICE' && (
                                    <button
                                      type="button"
                                      onClick={() => handleOpenDeliveryConfirm(row)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer"
                                    >
                                      <ClipboardCheck className="w-3.5 h-3.5" />
                                      <span>{bn ? 'ডেলিভারি সম্পন্ন' : 'Deliver'}</span>
                                    </button>
                                  )}
                                  {canCollectDue && matchedParty && row.shopTotalDue > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => handleOpenDueCollection(matchedParty, row.shopTotalDue)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                                    >
                                      <Wallet className="w-3.5 h-3.5" />
                                      <span>{bn ? 'বাকি আদায়' : 'Collect Due'}</span>
                                    </button>
                                  )}
                                  {!((isDsrRole && row.deliveryState === 'PENDING_DELIVERY' && row.source !== 'INVOICE') || (canCollectDue && matchedParty && row.shopTotalDue > 0)) && (
                                    <span className="text-xs text-slate-400 dark:text-slate-500">—</span>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Bottom Two-Column Master Split: Pending Delivery Shops Backlog + Shop-by-Shop Due Breakdown */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Left 7 Cols: Pending Delivery Shops Backlog */}
                <section className="lg:col-span-7 portal-3d-surface overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
                    <div>
                      <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                        {bn ? 'কোন দোকানে ডেলিভারি দেওয়া বাকি আছে' : 'Shops Pending Delivery'}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                        {pendingDeliveryRows.length > 0
                          ? (bn
                              ? `মোট ${todayDispatchSummary.allPendingShops} টি দোকানে ${pendingDeliveryRows.length} টি অর্ডার ডেলিভারি বাকি (${formatCurrency(todayDispatchSummary.allPendingAmount)})`
                              : `${todayDispatchSummary.allPendingShops} shops awaiting delivery (${formatCurrency(todayDispatchSummary.allPendingAmount)})`)
                          : (bn ? 'সকল অর্ডারের ডেলিভারি সম্পন্ন হয়েছে' : 'All orders have been delivered')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setOrdersDeliveryFilter('PENDING_DELIVERY');
                        setActivePortalTab('orders');
                      }}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer whitespace-nowrap"
                    >
                      <span>{bn ? 'তালিকা দেখুন' : 'Full list'}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {pendingDeliveryRows.length === 0 ? (
                    <div className="p-8 text-center space-y-1.5">
                      <CheckCircle2 className="w-7 h-7 text-emerald-600 dark:text-emerald-400 mx-auto" />
                      <p className="text-sm font-medium text-emerald-700 dark:text-emerald-400">
                        {bn ? 'কোনো দোকানে ডেলিভারি বাকি নেই' : 'Zero pending shop deliveries'}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {bn ? 'সব অর্ডারকৃত দোকানে পণ্য পৌঁছে গেছে।' : 'Every ordered shop has received its delivery.'}
                      </p>
                    </div>
                  ) : (
                    <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                      {pendingDeliveryRows.slice(0, 8).map(row => (
                        <li key={row.id} className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                                {row.customerName}
                              </p>
                              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                {row.referenceNo} · {row.date}
                              </span>
                            </div>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                              {[
                                row.routeArea,
                                row.srName ? `SR: ${row.srName}` : null,
                                row.dsrName ? `DSR: ${row.dsrName}` : (bn ? 'DSR অনির্ধারিত' : 'DSR unassigned'),
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          </div>

                          <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                            <div className="text-left sm:text-right">
                              <p className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                                {formatCurrency(row.orderAmount)}
                              </p>
                              <p className={`text-[11px] font-mono tabular-nums ${
                                row.shopTotalDue > 0 ? 'text-rose-700 dark:text-rose-400 font-semibold' : 'text-slate-500 dark:text-slate-400'
                              }`}>
                                {bn ? `দোকান বাকি: ${formatCurrency(row.shopTotalDue)}` : `Shop due: ${formatCurrency(row.shopTotalDue)}`}
                              </p>
                            </div>
                            {isDsrRole && row.source !== 'INVOICE' && (
                              <button
                                type="button"
                                onClick={() => handleOpenDeliveryConfirm(row)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer whitespace-nowrap"
                              >
                                <ClipboardCheck className="w-3.5 h-3.5" />
                                <span>{bn ? 'ডেলিভারি দিন' : 'Mark Delivered'}</span>
                              </button>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                {/* Right 5 Cols: Shop-by-Shop Due Breakdown */}
                <section className="lg:col-span-5 portal-3d-surface overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                        {bn ? 'কোন দোকানে কত টাকা বাকি আছে' : 'Due Amount by Shop'}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                        {restrictedRoutes.length > 0
                          ? (bn ? `রুটে মোট বাকি: ${formatCurrency(summary.routeCustDue)}` : `Total route due: ${formatCurrency(summary.routeCustDue)}`)
                          : (bn ? 'রুট নির্ধারিত হয়নি' : 'No route assigned')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setCustomerDueFilter('DUE');
                        setActivePortalTab('customers');
                      }}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer whitespace-nowrap"
                    >
                      <span>{bn ? 'সব দোকান' : 'All'}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {restrictedRoutes.length > 0 && (
                    <div className="px-5 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1.5 text-xs">
                      <button
                        type="button"
                        onClick={() => setDuePanelMode('ALL_DUE')}
                        className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          duePanelMode === 'ALL_DUE'
                            ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                            : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        {bn ? 'সব বাকি দোকান' : 'All Shops with Due'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDuePanelMode('TODAY_ORDERED')}
                        className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          duePanelMode === 'TODAY_ORDERED'
                            ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                            : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        {bn ? 'আজ অর্ডারকৃত দোকান' : 'Ordered Today'}
                      </button>
                    </div>
                  )}

                  {restrictedRoutes.length === 0 ? (
                    <div className="p-8 text-center space-y-1.5">
                      <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                        {bn ? 'আপনার জন্য কোনো রুট নির্ধারিত হয়নি' : 'No route assigned yet'}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {bn ? 'এডমিনের কাছ থেকে রুট নির্ধারণ করে নিন।' : 'Ask Admin to assign your route.'}
                      </p>
                    </div>
                  ) : shopDueList.length === 0 ? (
                    <div className="p-8 text-center space-y-1.5">
                      <p className="text-sm font-medium text-emerald-700 dark:text-emerald-400">
                        {duePanelMode === 'TODAY_ORDERED'
                          ? (bn ? 'আজ অর্ডার করা দোকানগুলোতে কোনো বাকি নেই' : 'No dues for shops ordered today')
                          : (bn ? 'এই রুটে কোনো দোকানের টাকা বাকি নেই' : 'No pending dues on your route')}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {bn ? `রুটে মোট ${allRouteCustomers.length} টি দোকান যুক্ত আছে।` : `${allRouteCustomers.length} route shops assigned.`}
                      </p>
                    </div>
                  ) : (
                    <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                      {shopDueList.slice(0, 8).map(({ customer, totalDue, totalSold, hasOrderToday }) => (
                        <li key={customer.id} className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-x-2">
                              <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                                {customer.name}
                              </p>
                              {hasOrderToday && (
                                <span className="text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                                  · {bn ? 'আজ অর্ডার আছে' : 'Ordered today'}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                              <a href={`tel:${customer.phone}`} className="font-mono tabular-nums hover:text-blue-600 dark:hover:text-blue-400 hover:underline">
                                {customer.phone}
                              </a>
                              <span aria-hidden="true">·</span>
                              <span className="truncate">{bn ? `বিক্রি ${formatCurrency(totalSold)}` : `Sales ${formatCurrency(totalSold)}`}</span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2.5 shrink-0">
                            <span className="font-mono tabular-nums text-sm font-bold text-rose-700 dark:text-rose-400">
                              {formatCurrency(totalDue)}
                            </span>
                            {canCollectDue && linkedMember && (
                              <button
                                type="button"
                                onClick={() => handleOpenDueCollection(customer, totalDue)}
                                className="px-2.5 py-1 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
                              >
                                {bn ? 'আদায়' : 'Collect'}
                              </button>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            </div>
          )}

          {/* TAB 2: ORDERS & SALES */}
          {activePortalTab === 'orders' && (
            <section className="portal-3d-surface overflow-hidden">
              {filteredOrders.length === 0 ? (
                <div className="p-10 text-center space-y-2">
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                    {bn ? 'কোনো অর্ডার বা বিক্রির তথ্য পাওয়া যায়নি' : 'No orders or sales found'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {bn ? 'ফিল্টার পরিবর্তন করুন অথবা নতুন অর্ডার/এন্ট্রি যোগ করুন।' : 'Adjust your filters or add a new order/entry.'}
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead className="bg-slate-50 dark:bg-slate-800/70 text-xs font-semibold text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="px-4 py-3">{bn ? 'তারিখ ও নং' : 'Date & Ref'}</th>
                        <th className="px-4 py-3">{bn ? 'দোকান ও রুট' : 'Shop & Route'}</th>
                        <th className="px-4 py-3">{bn ? 'SR / DSR' : 'SR / DSR'}</th>
                        <th className="px-4 py-3 text-right">{bn ? 'মোট অর্ডার' : 'Total Sale'}</th>
                        <th className="px-4 py-3 text-right">{bn ? 'আদায়' : 'Paid'}</th>
                        <th className="px-4 py-3 text-right">{bn ? 'দোকানের বাকি' : 'Shop Due'}</th>
                        <th className="px-4 py-3 text-right">{bn ? 'ডেলিভারি অবস্থা' : 'Delivery Status'}</th>
                        <th className="px-4 py-3 text-right print:hidden">{bn ? 'অ্যাকশন' : 'Action'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredOrders.map(item => (
                        <tr key={item.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                          <td className="px-4 py-3 whitespace-nowrap">
                            <p className="font-mono tabular-nums font-medium text-slate-900 dark:text-white">
                              {item.referenceNo}
                            </p>
                            <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                              {item.date} · {getEntryTypeText(item.source === 'MANUAL_ORDER' ? 'ORDER' : item.source === 'MANUAL_DELIVERY' ? 'DELIVERY' : item.source)}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium text-slate-900 dark:text-white">{item.customerName}</p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {[item.customerPhone, item.routeArea].filter(Boolean).join(' · ') || '—'}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                            <p>SR: {item.srName || '—'}</p>
                            <p className="text-slate-500 dark:text-slate-400">DSR: {item.dsrName || (bn ? 'অনির্ধারিত' : 'Unassigned')}</p>
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                            {formatCurrency(item.totalAmount)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                            {formatCurrency(item.paidAmount)}
                          </td>
                          <td className={`px-4 py-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                            item.shopTotalDue > 0 ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'
                          }`}>
                            {formatCurrency(item.shopTotalDue)}
                          </td>
                          <td className={`px-4 py-3 text-right text-xs font-semibold whitespace-nowrap ${getStatusColorClass(item.status)}`}>
                            {getStatusText(item.status)}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap print:hidden">
                            {isDsrRole && item.deliveryState === 'PENDING_DELIVERY' && item.dispatchRow && item.dispatchRow.source !== 'INVOICE' ? (
                              <button
                                type="button"
                                onClick={() => handleOpenDeliveryConfirm(item.dispatchRow!)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer"
                              >
                                <ClipboardCheck className="w-3.5 h-3.5" />
                                <span>{bn ? 'ডেলিভারি দিন' : 'Deliver'}</span>
                              </button>
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="bg-slate-50 dark:bg-slate-800/70 border-t border-slate-200 dark:border-slate-700 font-semibold">
                      <tr>
                        <td colSpan={3} className="px-4 py-3 text-slate-800 dark:text-slate-100">
                          {bn ? `মোট (${filteredOrders.length} টি এন্ট্রি)` : `Total (${filteredOrders.length} records)`}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900 dark:text-white whitespace-nowrap">
                          {formatCurrency(summary.orderTotalSales)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                          {formatCurrency(summary.orderTotalPaid)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-rose-700 dark:text-rose-400 whitespace-nowrap">
                          {formatCurrency(summary.orderTotalDue)}
                        </td>
                        <td colSpan={2} />
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* TAB 3: ROUTE & PERSONAL CUSTOMERS */}
          {activePortalTab === 'customers' && (
            <section className="portal-3d-surface overflow-hidden">
              {restrictedRoutes.length === 0 && allRouteCustomers.length === 0 ? (
                <div className="p-10 text-center space-y-3">
                  <MapPin className="w-8 h-8 text-amber-500 mx-auto" />
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                    {bn ? 'আপনার আইডিতে এখনো কোনো কাস্টমার বা রুট যুক্ত নেই' : 'No customers or route assigned yet'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                    {bn
                      ? 'আপনি সরাসরি এখান থেকে নতুন কাস্টমার/দোকান যুক্ত করতে পারেন অথবা এডমিনের কাছ থেকে রুট নির্ধারণ করিয়ে নিন।'
                      : 'Add a new shop/customer directly here or contact Admin to assign your Route / Territory.'}
                  </p>
                  {linkedMember && (
                    <button
                      type="button"
                      onClick={() => handleOpenAddCustomerModal(false)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors cursor-pointer"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>{bn ? 'নতুন কাস্টমার যুক্ত করুন' : 'Add New Customer'}</span>
                    </button>
                  )}
                </div>
              ) : filteredCustomers.length === 0 ? (
                <div className="p-10 text-center space-y-3">
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                    {bn ? 'কোনো কাস্টমার পাওয়া যায়নি' : 'No customers found'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {bn ? 'অন্য নাম/ফোন দিয়ে খুঁজুন অথবা নতুন কাস্টমার যুক্ত করুন।' : 'Try another search term or add a new customer.'}
                  </p>
                  {linkedMember && (
                    <button
                      type="button"
                      onClick={() => handleOpenAddCustomerModal(false)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors cursor-pointer"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>{bn ? 'নতুন কাস্টমার যুক্ত করুন' : 'Add New Customer'}</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead className="bg-slate-50 dark:bg-slate-800/70 text-xs font-semibold text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="px-4 py-3">{bn ? 'দোকান / কাস্টমার' : 'Shop / Customer'}</th>
                        <th className="px-4 py-3">{bn ? 'মোবাইল ও ঠিকানা' : 'Phone & Address'}</th>
                        <th className="px-4 py-3">{bn ? 'রুট' : 'Route'}</th>
                        <th className="px-4 py-3 text-center">{bn ? 'অর্ডার / বিল' : 'Orders / Bills'}</th>
                        <th className="px-4 py-3 text-right">{bn ? 'মোট বিক্রি' : 'Total Sales'}</th>
                        <th className="px-4 py-3 text-right">{bn ? 'মোট আদায়' : 'Total Paid'}</th>
                        <th className="px-4 py-3 text-right">{bn ? 'বর্তমান বাকি' : 'Current Due'}</th>
                        <th className="px-4 py-3 text-right print:hidden">{bn ? 'অ্যাকশন' : 'Action'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredCustomers.map(({ customer, orderCount, invoiceCount, totalSold, totalPaid, totalDue, hasOrderToday }) => (
                        <tr key={customer.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                          <td className="px-4 py-3">
                            <p className="font-medium text-slate-900 dark:text-white">
                              {customer.name}
                              {hasOrderToday && (
                                <span className="ml-1.5 text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                                  · {bn ? 'আজ অর্ডার' : 'Today'}
                                </span>
                              )}
                              {customer.srId && customer.srId === linkedMember?.id && (
                                <span className="ml-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                                  · {bn ? 'আমার যোগ করা' : 'Added by me'}
                                </span>
                              )}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                              {[customer.serialNumber, customer.companyName].filter(Boolean).join(' · ') || '—'}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <a href={`tel:${customer.phone}`} className="inline-flex items-center gap-1 font-mono tabular-nums text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline">
                              <Phone className="w-3 h-3" />
                              <span>{customer.phone}</span>
                            </a>
                            {customer.address && (
                              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 max-w-xs truncate" title={customer.address}>
                                {customer.address}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            {customer.routeArea || '—'}
                          </td>
                          <td className="px-4 py-3 text-center font-mono tabular-nums text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            {orderCount} / {invoiceCount}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900 dark:text-white whitespace-nowrap">
                            {formatCurrency(totalSold)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                            {formatCurrency(totalPaid)}
                          </td>
                          <td className={`px-4 py-3 text-right font-mono tabular-nums font-bold whitespace-nowrap ${
                            totalDue > 0 ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'
                          }`}>
                            {formatCurrency(totalDue)}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap print:hidden">
                            {canCollectDue && linkedMember && totalDue > 0 ? (
                              <button
                                type="button"
                                onClick={() => handleOpenDueCollection(customer, totalDue)}
                                className="px-2.5 py-1 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                              >
                                {bn ? 'বাকি আদায়' : 'Collect Due'}
                              </button>
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="bg-slate-50 dark:bg-slate-800/70 border-t border-slate-200 dark:border-slate-700 font-semibold">
                      <tr>
                        <td colSpan={4} className="px-4 py-3 text-slate-800 dark:text-slate-100">
                          {bn
                            ? `মোট ${filteredCustomers.length} জন কাস্টমার · বাকি আছে ${summary.routeDueCustomers} জন`
                            : `Total ${filteredCustomers.length} customers · ${summary.routeDueCustomers} with due`}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900 dark:text-white whitespace-nowrap">
                          {formatCurrency(summary.routeCustSold)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                          {formatCurrency(summary.routeCustPaid)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-rose-700 dark:text-rose-400 whitespace-nowrap">
                          {formatCurrency(summary.routeCustDue)}
                        </td>
                        <td />
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* TAB 4: PERSONAL HISTORY */}
          {activePortalTab === 'history' && (
            <section className="portal-3d-surface overflow-hidden">
              {filteredHistory.length === 0 ? (
                <div className="p-10 text-center space-y-2">
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                    {bn ? 'কোনো হিস্টোরি এন্ট্রি পাওয়া যায়নি' : 'No history entries found'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {bn ? 'আপনার অর্ডার, ডেলিভারি, কালেকশন ও খরচের রেকর্ড এখানে থাকবে।' : 'Your orders, deliveries, collections, and expenses appear here.'}
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead className="bg-slate-50 dark:bg-slate-800/70 text-xs font-semibold text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="px-4 py-3">{bn ? 'তারিখ' : 'Date'}</th>
                        <th className="px-4 py-3">{bn ? 'ধরন' : 'Type'}</th>
                        <th className="px-4 py-3">{bn ? 'কাস্টমার ও রেফ' : 'Customer & Ref'}</th>
                        <th className="px-4 py-3 text-right">{bn ? 'অর্ডার' : 'Order'}</th>
                        <th className="px-4 py-3 text-right">{bn ? 'ডেলিভারি' : 'Delivered'}</th>
                        <th className="px-4 py-3 text-right">{bn ? 'আদায়' : 'Collected'}</th>
                        <th className="px-4 py-3 text-right">{bn ? 'বাকি' : 'Due'}</th>
                        <th className="px-4 py-3 text-right">{bn ? 'রিটার্ন / খরচ' : 'Ret / Exp'}</th>
                        <th className="px-4 py-3 text-right">{bn ? 'স্ট্যাটাস' : 'Status'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredHistory.map(row => (
                        <tr key={row.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                          <td className="px-4 py-3 font-mono tabular-nums text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            {row.date}
                            {row.time && <span className="block text-[11px] text-slate-400">{row.time}</span>}
                          </td>
                          <td className="px-4 py-3 text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            {getEntryTypeText(row.entryType)}
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium text-slate-900 dark:text-white">{row.partyName}</p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                              {[row.referenceNo, row.routeArea].filter(Boolean).join(' · ')}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200 whitespace-nowrap">
                            {formatCurrency(row.orderAmount)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200 whitespace-nowrap">
                            {formatCurrency(row.deliveredAmount)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                            {formatCurrency(row.collectedAmount)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-rose-700 dark:text-rose-400 whitespace-nowrap">
                            {formatCurrency(row.dueAmount)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                            {row.returnAmount > 0 || row.expenseAmount > 0
                              ? `${formatCurrency(row.returnAmount)} / ${formatCurrency(row.expenseAmount)}`
                              : '—'}
                          </td>
                          <td className={`px-4 py-3 text-right text-xs font-semibold whitespace-nowrap ${getStatusColorClass(row.status)}`}>
                            {getStatusText(row.status)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 h-14 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 px-2 pb-[env(safe-area-inset-bottom,0px)] grid grid-cols-4 print:hidden"
      >
        {navItems.map(item => {
          const Icon = item.icon;
          const active = activePortalTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectNav(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                active
                  ? 'text-blue-600 dark:text-blue-400 font-semibold'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="truncate">{bn ? item.shortBn : item.shortEn}</span>
            </button>
          );
        })}
      </nav>

      {/* Modal 1: Create Real Shop Sales Order (SR Master Flow) */}
      {isShopOrderModalOpen && linkedMember && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4 print:hidden">
          <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden max-h-[92vh] flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {bn ? 'নতুন শপ অর্ডার নিন (SR অর্ডার)' : 'New Shop Sales Order'}
              </h2>
              <button
                type="button"
                onClick={() => setIsShopOrderModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveShopOrder} className="p-5 overflow-y-auto space-y-4 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                      {bn ? 'দোকান / কাস্টমার *' : 'Shop / Customer *'}
                    </label>
                    <button
                      type="button"
                      onClick={() => handleOpenAddCustomerModal(true)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      <UserPlus className="w-3 h-3" />
                      <span>{bn ? 'নতুন কাস্টমার' : 'New Customer'}</span>
                    </button>
                  </div>
                  <select
                    required
                    value={shopOrderForm.customerId}
                    onChange={e => setShopOrderForm(p => ({ ...p, customerId: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    <option value="">{bn ? '-- দোকান নির্বাচন করুন --' : '-- Select Shop --'}</option>
                    {allRouteCustomers.map(({ customer, totalDue }) => (
                      <option key={customer.id} value={customer.id}>
                        {customer.name} ({customer.phone}) · {bn ? 'বাকি' : 'Due'}: {formatCurrency(totalDue)}
                      </option>
                    ))}
                  </select>
                  {selectedShopOrderCustomer && (
                    <p className={`mt-1 text-xs font-mono tabular-nums ${
                      selectedShopOrderCustomer.totalDue > 0 ? 'text-rose-700 dark:text-rose-400 font-semibold' : 'text-emerald-700 dark:text-emerald-400'
                    }`}>
                      {bn
                        ? `দোকানের বর্তমান মোট বাকি: ${formatCurrency(selectedShopOrderCustomer.totalDue)}`
                        : `Current shop due: ${formatCurrency(selectedShopOrderCustomer.totalDue)}`}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {bn ? 'ডেলিভারি DSR (ঐচ্ছিক)' : 'Assign DSR (Optional)'}
                  </label>
                  <select
                    value={shopOrderForm.dsrId}
                    onChange={e => setShopOrderForm(p => ({ ...p, dsrId: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    <option value="">{bn ? '-- রুটের যেকোনো DSR --' : '-- Any Route DSR --'}</option>
                    {availableDsrMembers.map(dsr => (
                      <option key={dsr.id} value={dsr.id}>
                        {dsr.name} ({dsr.routeArea || dsr.code})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {bn ? 'অর্ডারের তারিখ' : 'Order Date'}
                  </label>
                  <input
                    type="date"
                    required
                    value={shopOrderForm.date}
                    onChange={e => setShopOrderForm(p => ({ ...p, date: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {bn ? 'সম্ভাব্য ডেলিভারির তারিখ' : 'Expected Delivery Date'}
                  </label>
                  <input
                    type="date"
                    value={shopOrderForm.deliveryDate}
                    onChange={e => setShopOrderForm(p => ({ ...p, deliveryDate: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                  />
                </div>
              </div>

              {/* Product Line Item Builder */}
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {bn ? 'পণ্য তালিকা যোগ করুন (অথবা নিচে সরাসরি মোট টাকা লিখুন)' : 'Add Products (or enter quick total below)'}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                  <div className="sm:col-span-6">
                    <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                      {bn ? 'পণ্য' : 'Product'}
                    </label>
                    <select
                      value={pickerProductId}
                      onChange={e => {
                        const prod = products.find(p => p.id === e.target.value);
                        setPickerProductId(e.target.value);
                        setPickerPrice(prod ? Number(prod.salesPrice) || 0 : 0);
                      }}
                      className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                    >
                      <option value="">{bn ? '-- পণ্য বাছাই করুন --' : '-- Select Product --'}</option>
                      {products.map(p => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({formatCurrency(p.salesPrice)})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                      {bn ? 'পরিমাণ' : 'Qty'}
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={pickerQty}
                      onChange={e => setPickerQty(Math.max(1, Number(e.target.value) || 1))}
                      className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono tabular-nums"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                      {bn ? 'দর' : 'Price'}
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={pickerPrice}
                      onChange={e => setPickerPrice(Number(e.target.value) || 0)}
                      className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono tabular-nums"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <button
                      type="button"
                      onClick={handleAddProductToShopOrder}
                      className="w-full px-3 py-2 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:opacity-90 cursor-pointer"
                    >
                      {bn ? 'যোগ' : 'Add'}
                    </button>
                  </div>
                </div>

                {shopOrderItems.length > 0 ? (
                  <div className="divide-y divide-slate-200 dark:divide-slate-700 border-t border-slate-200 dark:border-slate-700 pt-2">
                    {shopOrderItems.map((it, idx) => (
                      <div key={`${it.productId}-${idx}`} className="py-1.5 flex items-center justify-between gap-2 text-xs">
                        <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                          {it.name} ({it.quantity} × {formatCurrency(it.unitPrice)})
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono tabular-nums font-semibold">
                            {formatCurrency(it.total)}
                          </span>
                          <button
                            type="button"
                            onClick={() => setShopOrderItems(prev => prev.filter((_, i) => i !== idx))}
                            className="p-1 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded cursor-pointer"
                            aria-label="Remove item"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-slate-200 dark:border-slate-700">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                        {bn ? 'বিবরণ (ঐচ্ছিক)' : 'Quick Order Description'}
                      </label>
                      <input
                        type="text"
                        value={shopOrderForm.quickItemName}
                        onChange={e => setShopOrderForm(p => ({ ...p, quickItemName: e.target.value }))}
                        placeholder={bn ? 'যেমন: মিক্সড কার্টন অর্ডার' : 'e.g. Mixed shop order'}
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                        {bn ? 'অর্ডারের মোট টাকা (৳)' : 'Order Total Amount'}
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={shopOrderForm.quickAmount}
                        onChange={e => setShopOrderForm(p => ({ ...p, quickAmount: e.target.value }))}
                        placeholder="0.00"
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono tabular-nums"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {bn ? 'অগ্রিম জমা (যদি থাকে)' : 'Advance Paid (Optional)'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={shopOrderForm.paidAmount}
                    onChange={e => setShopOrderForm(p => ({ ...p, paidAmount: e.target.value }))}
                    placeholder="0"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono tabular-nums"
                  />
                </div>
                <div className="flex flex-col justify-end p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {bn ? 'মোট অর্ডার মূল্য' : 'Order Grand Total'}
                  </span>
                  <span className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                    {formatCurrency(shopOrderPreviewTotal)}
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {bn ? 'নোট / নির্দেশনা' : 'Notes / Delivery Instructions'}
                </label>
                <textarea
                  rows={2}
                  value={shopOrderForm.notes}
                  onChange={e => setShopOrderForm(p => ({ ...p, notes: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsShopOrderModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {bn ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
                >
                  {bn ? 'অর্ডার কনফার্ম করুন' : 'Create Shop Order'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 2: DSR Confirm Delivery Modal */}
      {deliveringRow && linkedMember && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4 print:hidden">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {bn ? 'ডেলিভারি সম্পন্ন নিশ্চিত করুন' : 'Confirm Order Delivery'}
              </h2>
              <button
                type="button"
                onClick={() => setDeliveringRow(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmDelivery} className="p-5 space-y-4 text-sm">
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1 text-xs">
                <p className="text-sm font-bold text-slate-900 dark:text-white">{deliveringRow.customerName}</p>
                <p className="text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                  {deliveringRow.referenceNo} · {deliveringRow.date} {deliveringRow.routeArea ? `· ${deliveringRow.routeArea}` : ''}
                </p>
                <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-700 mt-2">
                  <span className="text-slate-500 dark:text-slate-400">{bn ? 'অর্ডারের পরিমাণ:' : 'Order Amount:'}</span>
                  <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                    {formatCurrency(deliveringRow.orderAmount)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">{bn ? 'দোকানের বর্তমান বাকি:' : 'Shop Current Due:'}</span>
                  <span className="font-mono tabular-nums font-bold text-rose-700 dark:text-rose-400">
                    {formatCurrency(deliveringRow.shopTotalDue)}
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {bn ? 'অর্ডার বাবদ নগদ গ্রহণ (ঐচ্ছিক ৳)' : 'Cash Paid on Order (Optional)'}
                </label>
                <input
                  type="number"
                  min="0"
                  max={deliveringRow.orderAmount}
                  step="0.01"
                  value={deliveryForm.collectedOnOrder}
                  onChange={e => setDeliveryForm(p => ({ ...p, collectedOnOrder: e.target.value }))}
                  placeholder="0.00"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {bn ? 'ডেলিভারি নোট' : 'Delivery Note'}
                </label>
                <textarea
                  rows={2}
                  value={deliveryForm.notes}
                  onChange={e => setDeliveryForm(p => ({ ...p, notes: e.target.value }))}
                  placeholder={bn ? 'যেমন: দোকানে পণ্য পৌঁছে দেওয়া হয়েছে' : 'e.g. Delivered to shop'}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setDeliveringRow(null)}
                  className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {bn ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                >
                  {bn ? 'ডেলিভারি সম্পন্ন করুন' : 'Confirm Delivered'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 3: Collect Shop Due Modal */}
      {canCollectDue && dueCollectionTarget && linkedMember && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4 print:hidden">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {bn ? 'দোকানের বাকি টাকা আদায়' : 'Collect Shop Due Payment'}
              </h2>
              <button
                type="button"
                onClick={() => setDueCollectionTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveDueCollection} className="p-5 space-y-4 text-sm">
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs space-y-1">
                <p className="text-sm font-bold text-slate-900 dark:text-white">{dueCollectionTarget.customer.name}</p>
                <p className="text-slate-500 dark:text-slate-400 font-mono">
                  {dueCollectionTarget.customer.phone} {dueCollectionTarget.customer.routeArea ? `· ${dueCollectionTarget.customer.routeArea}` : ''}
                </p>
                <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-700 mt-1">
                  <span className="text-slate-500 dark:text-slate-400">{bn ? 'বর্তমান মোট বাকি:' : 'Total Due Balance:'}</span>
                  <span className="font-mono tabular-nums font-bold text-rose-700 dark:text-rose-400 text-sm">
                    {formatCurrency(dueCollectionTarget.totalDue)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {bn ? 'আদায়কৃত টাকা *' : 'Amount Collected *'}
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    max={dueCollectionTarget.totalDue}
                    step="0.01"
                    value={dueCollectionForm.amount}
                    onChange={e => setDueCollectionForm(p => ({ ...p, amount: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {bn ? 'তারিখ' : 'Date'}
                  </label>
                  <input
                    type="date"
                    required
                    value={dueCollectionForm.date}
                    onChange={e => setDueCollectionForm(p => ({ ...p, date: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {bn ? 'পেমেন্ট ওয়ালেট *' : 'Payment Wallet *'}
                </label>
                <select
                  required
                  value={dueCollectionForm.walletId}
                  onChange={e => setDueCollectionForm(p => ({ ...p, walletId: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  {wallets.map(w => (
                    <option key={w.id} value={w.id}>
                      {w.name} ({formatCurrency(w.balance)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {bn ? 'মন্তব্য' : 'Remarks'}
                </label>
                <input
                  type="text"
                  value={dueCollectionForm.remarks}
                  onChange={e => setDueCollectionForm(p => ({ ...p, remarks: e.target.value }))}
                  placeholder={bn ? 'বাকি আদায় নোট' : 'Collection remarks'}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setDueCollectionTarget(null)}
                  className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {bn ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
                >
                  {bn ? 'আদায় সংরক্ষণ করুন' : 'Save Collection'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 4: Quick Add Entry Modal (Locked strictly to logged-in SR/DSR & route customers) */}
      {isEntryModalOpen && linkedMember && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4 print:hidden">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {bn ? 'নতুন হিস্টোরি / অর্ডার এন্ট্রি' : 'New History / Order Entry'}
              </h2>
              <button
                type="button"
                onClick={() => setIsEntryModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEntry} className="p-5 overflow-y-auto space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {bn ? 'তারিখ' : 'Date'}
                  </label>
                  <input
                    type="date"
                    required
                    value={entryForm.date}
                    onChange={e => setEntryForm(p => ({ ...p, date: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {bn ? 'কার্যক্রমের ধরন' : 'Type'}
                  </label>
                  <select
                    value={entryForm.entryType}
                    onChange={e => setEntryForm(p => ({ ...p, entryType: e.target.value as SrDsrHistoryType }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    {(['ORDER', 'DELIVERY', 'COLLECTION', 'DUE_COLLECTION', 'RETURN', 'VISIT', 'EXPENSE', 'NOTE'] as SrDsrHistoryType[])
                      .filter(t => canCollectDue || (t !== 'DELIVERY' && t !== 'COLLECTION' && t !== 'DUE_COLLECTION'))
                      .map(t => (
                        <option key={t} value={t}>{getEntryTypeText(t)}</option>
                      ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {bn ? 'রুটের কাস্টমার' : 'Route Customer'}
                  </label>
                  <select
                    value={entryForm.partyId}
                    onChange={e => {
                      const c = allRouteCustomers.find(x => x.customer.id === e.target.value)?.customer;
                      setEntryForm(p => ({ ...p, partyId: e.target.value, partyName: c?.name || '' }));
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    <option value="">{bn ? '-- কাস্টমার নির্বাচন করুন --' : '-- Select Customer --'}</option>
                    {allRouteCustomers.map(({ customer }) => (
                      <option key={customer.id} value={customer.id}>
                        {customer.name} ({customer.phone})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {bn ? 'রেফ / চালান নং' : 'Ref No'}
                  </label>
                  <input
                    type="text"
                    value={entryForm.referenceNo}
                    onChange={e => setEntryForm(p => ({ ...p, referenceNo: e.target.value }))}
                    placeholder="ORD-101"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {bn ? 'অর্ডার টাকা' : 'Order'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={entryForm.orderAmount}
                    onChange={e => setEntryForm(p => ({ ...p, orderAmount: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono tabular-nums"
                  />
                </div>
                {canCollectDue && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      {bn ? 'আদায়' : 'Collected'}
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={entryForm.collectedAmount}
                      onChange={e => setEntryForm(p => ({ ...p, collectedAmount: e.target.value }))}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono tabular-nums"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {bn ? 'বাকি' : 'Due'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={entryForm.dueAmount}
                    onChange={e => setEntryForm(p => ({ ...p, dueAmount: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono tabular-nums"
                  />
                </div>
                {canCollectDue && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      {bn ? 'ডেলিভারি' : 'Delivered'}
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={entryForm.deliveredAmount}
                      onChange={e => setEntryForm(p => ({ ...p, deliveredAmount: e.target.value }))}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono tabular-nums"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {bn ? 'রিটার্ন' : 'Return'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={entryForm.returnAmount}
                    onChange={e => setEntryForm(p => ({ ...p, returnAmount: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {bn ? 'খরচ' : 'Expense'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={entryForm.expenseAmount}
                    onChange={e => setEntryForm(p => ({ ...p, expenseAmount: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {bn ? 'স্ট্যাটাস' : 'Status'}
                </label>
                <select
                  value={entryForm.status}
                  onChange={e => setEntryForm(p => ({ ...p, status: e.target.value as SrDsrHistoryStatus }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="PENDING">{bn ? 'চলমান / ডেলিভারি বাকি' : 'Pending'}</option>
                  <option value="COMPLETED">{bn ? 'সম্পন্ন / ডেলিভারি সম্পন্ন' : 'Completed'}</option>
                  <option value="CANCELLED">{bn ? 'বাতিল' : 'Cancelled'}</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {bn ? 'নোট' : 'Notes'}
                </label>
                <textarea
                  rows={2}
                  value={entryForm.notes}
                  onChange={e => setEntryForm(p => ({ ...p, notes: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsEntryModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {bn ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
                >
                  {bn ? 'সংরক্ষণ করুন' : 'Save Entry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 5: Add New Customer / Shop Modal (Strictly scoped to logged-in SR/DSR ID) */}
      {isAddCustomerModalOpen && linkedMember && (
        <div className="fixed inset-0 z-[60] bg-slate-950/70 flex items-center justify-center p-4 print:hidden">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden max-h-[92vh] flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  {bn ? 'নতুন কাস্টমার / দোকান যুক্ত করুন' : 'Add New Customer / Shop'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {bn
                    ? `এই কাস্টমারটি শুধুমাত্র আপনার আইডিতে (${linkedMember.name}) সংরক্ষিত থাকবে।`
                    : `Saved exclusively under your ID (${linkedMember.name}).`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsAddCustomerModalOpen(false);
                  setReturnToOrderAfterCustomerAdd(false);
                }}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveNewCustomer} className="p-5 overflow-y-auto space-y-4 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {bn ? 'দোকান / কাস্টমারের নাম *' : 'Shop / Customer Name *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={newCustomerForm.name}
                    onChange={e => setNewCustomerForm(p => ({ ...p, name: e.target.value }))}
                    placeholder={bn ? 'যেমন: আল-মদিনা স্টোর' : 'e.g. Al-Madina Store'}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {bn ? 'মালিকের নাম / প্রতিষ্ঠান (ঐচ্ছিক)' : 'Owner / Company (Optional)'}
                  </label>
                  <input
                    type="text"
                    value={newCustomerForm.companyName}
                    onChange={e => setNewCustomerForm(p => ({ ...p, companyName: e.target.value }))}
                    placeholder={bn ? 'মালিকের নাম' : 'Owner name'}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {bn ? 'মোবাইল নম্বর *' : 'Phone Number *'}
                  </label>
                  <input
                    type="tel"
                    required
                    value={newCustomerForm.phone}
                    onChange={e => setNewCustomerForm(p => ({ ...p, phone: e.target.value }))}
                    placeholder="01XXXXXXXXX"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {bn ? 'রুট / এরিয়া' : 'Route / Territory'}
                  </label>
                  {restrictedRoutes.length > 0 ? (
                    <select
                      value={newCustomerForm.routeArea}
                      onChange={e => setNewCustomerForm(p => ({ ...p, routeArea: e.target.value }))}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    >
                      {restrictedRoutes.map(r => (
                        <option key={r} value={r}>{r}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={newCustomerForm.routeArea}
                      onChange={e => setNewCustomerForm(p => ({ ...p, routeArea: e.target.value }))}
                      placeholder={bn ? 'এরিয়ার নাম' : 'Area name'}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {bn ? 'ঠিকানা (ঐচ্ছিক)' : 'Address (Optional)'}
                </label>
                <input
                  type="text"
                  value={newCustomerForm.address}
                  onChange={e => setNewCustomerForm(p => ({ ...p, address: e.target.value }))}
                  placeholder={bn ? 'দোকানের পূর্ণ ঠিকানা' : 'Full shop address'}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {bn ? 'পূর্বের বাকি (৳)' : 'Opening Due (Optional)'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={newCustomerForm.openingBalance}
                    onChange={e => setNewCustomerForm(p => ({ ...p, openingBalance: e.target.value }))}
                    placeholder="0"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {bn ? 'বাকির লিমিট (৳)' : 'Credit Limit (Optional)'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={newCustomerForm.creditLimit}
                    onChange={e => setNewCustomerForm(p => ({ ...p, creditLimit: e.target.value }))}
                    placeholder="0"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setIsAddCustomerModalOpen(false);
                    setReturnToOrderAfterCustomerAdd(false);
                  }}
                  className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {bn ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
                >
                  {returnToOrderAfterCustomerAdd
                    ? (bn ? 'যুক্ত করে অর্ডারে যান' : 'Save & Select for Order')
                    : (bn ? 'কাস্টমার সংরক্ষণ করুন' : 'Save Customer')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-20 md:bottom-6 right-4 z-50 flex items-center gap-2.5 bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-4 py-2.5 rounded-xl shadow-lg text-xs font-semibold print:hidden">
          {toastMessage.type === 'success' && <CheckCircle2 className="w-4 h-4 text-emerald-400 dark:text-emerald-600" />}
          {toastMessage.type === 'error' && <AlertCircle className="w-4 h-4 text-rose-400 dark:text-rose-600" />}
          {toastMessage.type === 'warning' && <AlertTriangle className="w-4 h-4 text-amber-400 dark:text-amber-600" />}
          {toastMessage.type === 'info' && <Info className="w-4 h-4 text-blue-400 dark:text-blue-600" />}
          <span>{toastMessage.text}</span>
        </div>
      )}
    </div>
  );
};
