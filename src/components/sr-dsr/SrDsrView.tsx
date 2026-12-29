import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import {
  SrDsrMember,
  SrDsrHistoryEntry,
  SrDsrRole,
  SrDsrHistoryType,
  SrDsrHistoryStatus,
} from '../../types';
import {
  canUserDelete,
  canUserEdit,
  hasPermission,
  canUserManageSrDsrUsers,
  canUserManageSrDsrRoutes,
  canUserExportSrDsr,
  isSrDsrRestrictedUser,
} from '../../utils/permissions';
import {
  getSrAssignedRoute,
  canSrTakeOrderForCustomer,
  filterCustomersForSr,
  getLinkedSrDsrMember,
  getRestrictedRoutesForUser,
  isCustomerVisibleToMember,
} from '../../utils/routeHelpers';
import { getCustomerTotalDue } from '../../utils/dueHelpers';
import { buildDispatchRows, summarizeDispatchRows } from '../../utils/srDsrDispatch';
import { SrDsrUserRolesPanel } from './SrDsrUserRolesPanel';
import { SrDsrReportsCenter, SrDsrReportKey } from './SrDsrReportsCenter';
import {
  Users,
  UserPlus,
  History,
  Plus,
  Search,
  Filter,
  Edit2,
  Trash2,
  Eye,
  Printer,
  Download,
  Phone,
  MapPin,
  TrendingUp,
  Truck,
  ClipboardList,
  Wallet,
  Calendar,
  CheckCircle2,
  Clock,
  XCircle,
  X,
  BarChart3,
  Receipt,
  ShoppingBag,
  AlertTriangle,
  Percent,
  Target,
  FileText,
  UserCheck,
  UserX,
  RotateCcw,
  ShieldCheck,
  ClipboardCheck,
} from 'lucide-react';

type SubTab = 'dispatch-monitor' | 'all-history' | 'my-orders' | 'my-customers' | 'members' | 'resigned-members' | 'summary' | 'reports' | 'routes' | 'users-roles';

interface UnifiedHistoryRow {
  id: string;
  source: 'MANUAL' | 'INVOICE' | 'ORDER';
  sourceId: string;
  date: string;
  time?: string;
  memberId: string;
  memberName: string;
  memberRole: SrDsrRole;
  entryType: SrDsrHistoryType | 'INVOICE' | 'SALES_ORDER';
  routeArea?: string;
  partyName?: string;
  referenceNo?: string;
  orderAmount: number;
  deliveredAmount: number;
  collectedAmount: number;
  dueAmount: number;
  returnAmount: number;
  expenseAmount: number;
  walletName?: string;
  status: SrDsrHistoryStatus;
  notes?: string;
  createdBy?: string;
  rawManual?: SrDsrHistoryEntry;
}

export const SrDsrView: React.FC = () => {
  const {
    language,
    currentUser,
    companySettings,
    srDsrMembers,
    srDsrHistory,
    addSrDsrMember,
    updateSrDsrMember,
    deleteSrDsrMember,
    addSrDsrHistoryEntry,
    updateSrDsrHistoryEntry,
    deleteSrDsrHistoryEntry,
    saleInvoices,
    salesOrders,
    updateSalesOrder,
    convertSalesOrderToSale,
    parties,
    products,
    installmentSchemes,
    employees,
    wallets,
    formatCurrency,
    showToast,
    updateCompanySettings,
    logActivity,
  } = useApp();

  const bn = language === 'bn';
  const currency = companySettings?.currencySymbol || '৳';

  const canAdd =
    currentUser?.role === 'ADMIN' ||
    currentUser?.permissions?.includes('ALL') ||
    hasPermission(currentUser, 'SR_DSR_ADD') ||
    hasPermission(currentUser, 'SR_DSR');
  const canEdit = canUserEdit(currentUser, 'sr-dsr');
  const canDelete = canUserDelete(currentUser, 'sr-dsr');
  const canManageUsers = canUserManageSrDsrUsers(currentUser);
  const canManageRoutes = canUserManageSrDsrRoutes(currentUser);
  const canExport = canUserExportSrDsr(currentUser);
  const isRestrictedSrDsr = isSrDsrRestrictedUser(currentUser);
  const linkedMember = useMemo(
    () => getLinkedSrDsrMember(currentUser, srDsrMembers),
    [currentUser, srDsrMembers]
  );
  const restrictedRoutes = useMemo(
    () => getRestrictedRoutesForUser(currentUser, srDsrMembers),
    [currentUser, srDsrMembers]
  );

  const [subTab, setSubTab] = useState<SubTab>(() =>
    isSrDsrRestrictedUser(currentUser) ? 'my-orders' : 'all-history'
  );

  useEffect(() => {
    const allowedPersonalTabs: SubTab[] = ['my-orders', 'my-customers', 'all-history'];
    if (isRestrictedSrDsr && !allowedPersonalTabs.includes(subTab)) {
      setSubTab('my-orders');
    } else if (!isRestrictedSrDsr && (subTab === 'my-orders' || subTab === 'my-customers')) {
      setSubTab('all-history');
    }
  }, [isRestrictedSrDsr, subTab]);

  // Filters
  const todayStr = new Date().toISOString().split('T')[0];
  const [resignMemberTarget, setResignMemberTarget] = useState<SrDsrMember | null>(null);
  const [resignMemberDate, setResignMemberDate] = useState<string>(todayStr);
  const [resignMemberReason, setResignMemberReason] = useState<string>('');
  const [dispatchDate, setDispatchDate] = useState<string>(todayStr);
  const [dispatchMode, setDispatchMode] = useState<'DATE' | 'ALL_PENDING'>('DATE');
  const [dispatchDeliveryFilter, setDispatchDeliveryFilter] = useState<'ALL' | 'PENDING_DELIVERY' | 'DELIVERED'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMemberFilter, setSelectedMemberFilter] = useState<string>('ALL');
  const [selectedRoleFilter, setSelectedRoleFilter] = useState<'ALL' | SrDsrRole>('ALL');
  const [selectedTypeFilter, setSelectedTypeFilter] = useState<string>('ALL');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<string>('ALL');
  const [selectedRouteFilter, setSelectedRouteFilter] = useState<string>('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [reportInitialKey, setReportInitialKey] = useState<SrDsrReportKey>('load-sheet');
  const [reportAutoPrint, setReportAutoPrint] = useState(false);
  const [bulkAssignDsrId, setBulkAssignDsrId] = useState('');

  // Route / Territory Manager State
  const [newRouteName, setNewRouteName] = useState('');
  const [showInlineMemberRouteAdd, setShowInlineMemberRouteAdd] = useState(false);
  const [inlineMemberRouteText, setInlineMemberRouteText] = useState('');
  const [showInlineHistoryRouteAdd, setShowInlineHistoryRouteAdd] = useState(false);
  const [inlineHistoryRouteText, setInlineHistoryRouteText] = useState('');

  // Member Modal
  const [isMemberModalOpen, setIsMemberModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<SrDsrMember | null>(null);
  const [memberForm, setMemberForm] = useState({
    code: '',
    name: '',
    nameBn: '',
    phone: '',
    role: 'SR' as SrDsrRole,
    routeArea: '',
    address: '',
    nid: '',
    joiningDate: new Date().toISOString().split('T')[0],
    employeeId: '',
    commissionRate: '',
    monthlyTarget: '',
    status: 'ACTIVE' as 'ACTIVE' | 'INACTIVE',
    notes: '',
  });

  // History Entry Modal
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
  const [editingHistory, setEditingHistory] = useState<SrDsrHistoryEntry | null>(null);
  const [historyForm, setHistoryForm] = useState({
    date: new Date().toISOString().split('T')[0],
    time: new Date().toTimeString().slice(0, 5),
    memberId: '',
    entryType: 'DELIVERY' as SrDsrHistoryType,
    routeArea: '',
    partyId: '',
    partyName: '',
    referenceNo: '',
    orderAmount: '',
    deliveredAmount: '',
    collectedAmount: '',
    dueAmount: '',
    returnAmount: '',
    expenseAmount: '',
    walletId: '',
    status: 'COMPLETED' as SrDsrHistoryStatus,
    notes: '',
  });

  // Detail & Delete Confirm Modals
  const [detailRow, setDetailRow] = useState<UnifiedHistoryRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ kind: 'MEMBER' | 'HISTORY' | 'ROUTE'; id: string; label: string } | null>(null);
  const [selectedMemberProfileId, setSelectedMemberProfileId] = useState<string | null>(null);

  const savedRoutes = useMemo<string[]>(() => {
    const raw = companySettings?.srDsrRoutes;
    return Array.isArray(raw) ? raw.filter(r => typeof r === 'string' && r.trim().length > 0) : [];
  }, [companySettings?.srDsrRoutes]);

  const allRouteOptions = useMemo<string[]>(() => {
    if (isRestrictedSrDsr) {
      if (restrictedRoutes.length > 0) return restrictedRoutes;
      return linkedMember?.routeArea ? [linkedMember.routeArea] : [];
    }
    const map = new Map<string, string>();
    const add = (val?: string) => {
      const trimmed = (val || '').trim();
      if (!trimmed) return;
      const key = trimmed.toLowerCase();
      if (!map.has(key)) map.set(key, trimmed);
    };
    savedRoutes.forEach(add);
    srDsrMembers.forEach(m => add(m.routeArea));
    srDsrHistory.forEach(h => add(h.routeArea));
    parties.forEach(p => add(p.routeArea));
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [isRestrictedSrDsr, restrictedRoutes, linkedMember, savedRoutes, srDsrMembers, srDsrHistory, parties]);

  const handleAddRoute = (rawName: string, target?: 'MEMBER' | 'HISTORY'): boolean => {
    const trimmed = rawName.trim();
    if (!trimmed) {
      showToast(bn ? 'রুট / এরিয়ার নাম লিখুন।' : 'Please enter a Route / Territory name.', 'error');
      return false;
    }
    const exists = savedRoutes.some(r => r.trim().toLowerCase() === trimmed.toLowerCase());
    if (exists) {
      const existing = savedRoutes.find(r => r.trim().toLowerCase() === trimmed.toLowerCase()) || trimmed;
      if (target === 'MEMBER') setMemberForm(p => ({ ...p, routeArea: existing }));
      if (target === 'HISTORY') setHistoryForm(p => ({ ...p, routeArea: existing }));
      showToast(bn ? `"${existing}" ইতিমধ্যে তালিকায় আছে।` : `"${existing}" already exists.`, 'warning');
      return false;
    }
    const updated = [...savedRoutes, trimmed];
    updateCompanySettings({ srDsrRoutes: updated });
    logActivity({
      actionType: 'SETTINGS_UPDATE',
      title: `Added Route/Territory '${trimmed}'`,
      description: `Added SR/DSR route '${trimmed}'`,
      severity: 'info',
      targetName: trimmed,
    });
    if (target === 'MEMBER') {
      setMemberForm(p => ({ ...p, routeArea: trimmed }));
      setInlineMemberRouteText('');
      setShowInlineMemberRouteAdd(false);
    }
    if (target === 'HISTORY') {
      setHistoryForm(p => ({ ...p, routeArea: trimmed }));
      setInlineHistoryRouteText('');
      setShowInlineHistoryRouteAdd(false);
    }
    showToast(bn ? `নতুন রুট "${trimmed}" যুক্ত করা হয়েছে` : `Route "${trimmed}" added`, 'success');
    return true;
  };

  const handleDeleteRoute = (routeName: string) => {
    const updated = savedRoutes.filter(r => r !== routeName);
    updateCompanySettings({ srDsrRoutes: updated });
    if (selectedRouteFilter === routeName) {
      setSelectedRouteFilter('ALL');
    }
    if (memberForm.routeArea === routeName) {
      setMemberForm(p => ({ ...p, routeArea: '' }));
    }
    if (historyForm.routeArea === routeName) {
      setHistoryForm(p => ({ ...p, routeArea: '' }));
    }
    logActivity({
      actionType: 'DELETE',
      title: `Deleted Route/Territory '${routeName}'`,
      description: `Removed SR/DSR route '${routeName}'`,
      severity: 'warning',
      targetName: routeName,
    });
    showToast(bn ? `রুট "${routeName}" মুছে ফেলা হয়েছে` : `Route "${routeName}" deleted`, 'info');
  };

  const customers = useMemo(
    () => parties.filter(p => p.type === 'CUSTOMER'),
    [parties]
  );

  const adminDispatchRows = useMemo(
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

  const filteredAdminDispatchRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return adminDispatchRows.filter(row => {
      if (dispatchMode === 'ALL_PENDING') {
        if (row.deliveryState !== 'PENDING_DELIVERY') return false;
      } else {
        if (row.date !== dispatchDate || row.deliveryState === 'CANCELLED') return false;
        if (dispatchDeliveryFilter !== 'ALL' && row.deliveryState !== dispatchDeliveryFilter) return false;
      }
      if (selectedRouteFilter !== 'ALL' && row.routeArea.trim().toLowerCase() !== selectedRouteFilter.trim().toLowerCase()) {
        return false;
      }
      if (selectedMemberFilter !== 'ALL' && row.srId !== selectedMemberFilter && row.dsrId !== selectedMemberFilter) {
        return false;
      }
      if (q) {
        const hay = [row.referenceNo, row.customerName, row.customerPhone, row.routeArea, row.srName, row.dsrName, row.notes]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    adminDispatchRows,
    dispatchMode,
    dispatchDate,
    dispatchDeliveryFilter,
    selectedRouteFilter,
    selectedMemberFilter,
    searchQuery,
  ]);

  const adminDispatchSummary = useMemo(
    () => summarizeDispatchRows(adminDispatchRows, dispatchDate),
    [adminDispatchRows, dispatchDate]
  );

  const dsrSelectableMembers = useMemo(
    () => srDsrMembers.filter(m => m.status === 'ACTIVE' && (m.role === 'DSR' || m.role === 'SR_DSR')),
    [srDsrMembers]
  );

  // Label helpers
  const getRoleLabel = (role: SrDsrRole) => {
    if (role === 'SR') return bn ? 'SR (সেলস রেপ)' : 'SR';
    if (role === 'DSR') return bn ? 'DSR (ডেলিভারি)' : 'DSR';
    return bn ? 'SR ও DSR' : 'SR & DSR';
  };

  const getRoleBadgeClass = (role: SrDsrRole) => {
    if (role === 'SR') return 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300 border-blue-200 dark:border-blue-800';
    if (role === 'DSR') return 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800';
    return 'bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300 border-purple-200 dark:border-purple-800';
  };

  const getTypeLabel = (type: string) => {
    const map: Record<string, { bn: string; en: string }> = {
      ORDER: { bn: 'অর্ডার গ্রহণ', en: 'Order Taken' },
      DELIVERY: { bn: 'ডেলিভারি', en: 'Delivery' },
      COLLECTION: { bn: 'ক্যাশ কালেকশন', en: 'Cash Collection' },
      DUE_COLLECTION: { bn: 'বাকি আদায়', en: 'Due Collection' },
      RETURN: { bn: 'পণ্য রিটার্ন', en: 'Return' },
      VISIT: { bn: 'মার্কেট ভিজিট', en: 'Market Visit' },
      EXPENSE: { bn: 'টিএ/ডিএ ও খরচ', en: 'Expense / TA-DA' },
      NOTE: { bn: 'নোট / আপডেট', en: 'Note' },
      INVOICE: { bn: 'বিক্রয় চালান', en: 'Sale Invoice' },
      SALES_ORDER: { bn: 'সেলস অর্ডার', en: 'Sales Order' },
    };
    return map[type] ? (bn ? map[type].bn : map[type].en) : type;
  };

  const getTypeBadgeClass = (type: string) => {
    switch (type) {
      case 'ORDER':
      case 'SALES_ORDER':
        return 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300';
      case 'DELIVERY':
        return 'bg-cyan-100 text-cyan-700 dark:bg-cyan-900/40 dark:text-cyan-300';
      case 'COLLECTION':
      case 'DUE_COLLECTION':
        return 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300';
      case 'INVOICE':
        return 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300';
      case 'RETURN':
        return 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300';
      case 'EXPENSE':
        return 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300';
      default:
        return 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300';
    }
  };

  const getStatusBadge = (status: SrDsrHistoryStatus) => {
    if (status === 'COMPLETED') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">
          <CheckCircle2 className="w-3 h-3" />
          {bn ? 'সম্পন্ন' : 'Completed'}
        </span>
      );
    }
    if (status === 'PENDING') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">
          <Clock className="w-3 h-3" />
          {bn ? 'চলমান' : 'Pending'}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300">
        <XCircle className="w-3 h-3" />
        {bn ? 'বাতিল' : 'Cancelled'}
      </span>
    );
  };

  // Build unified history from manual logs + linked sales invoices + linked sales orders
  const unifiedHistory = useMemo<UnifiedHistoryRow[]>(() => {
    const memberMap = new Map<string, SrDsrMember>();
    srDsrMembers.forEach(m => memberMap.set(m.id, m));

    const rows: UnifiedHistoryRow[] = [];

    // 1. Manual SR/DSR history logs
    srDsrHistory.forEach(h => {
      const m = memberMap.get(h.memberId);
      rows.push({
        id: `manual-${h.id}`,
        source: 'MANUAL',
        sourceId: h.id,
        date: h.date,
        time: h.time,
        memberId: h.memberId,
        memberName: m?.name || h.memberName,
        memberRole: m?.role || h.memberRole,
        entryType: h.entryType,
        routeArea: h.routeArea || m?.routeArea,
        partyName: h.partyName,
        referenceNo: h.referenceNo,
        orderAmount: Number(h.orderAmount) || 0,
        deliveredAmount: Number(h.deliveredAmount) || 0,
        collectedAmount: Number(h.collectedAmount) || 0,
        dueAmount: Number(h.dueAmount) || 0,
        returnAmount: Number(h.returnAmount) || 0,
        expenseAmount: Number(h.expenseAmount) || 0,
        walletName: h.walletName,
        status: h.status,
        notes: h.notes,
        createdBy: h.createdBy,
        rawManual: h,
      });
    });

    // 2. Linked Sale Invoices (by SR and/or DSR)
    saleInvoices.forEach(inv => {
      if (inv.srId || inv.srName) {
        const m = inv.srId ? memberMap.get(inv.srId) : undefined;
        rows.push({
          id: `inv-sr-${inv.id}`,
          source: 'INVOICE',
          sourceId: inv.id,
          date: inv.date,
          memberId: inv.srId || `name:${inv.srName}`,
          memberName: m?.name || inv.srName || 'SR',
          memberRole: m?.role || 'SR',
          entryType: 'INVOICE',
          routeArea: m?.routeArea,
          partyName: inv.customerName,
          referenceNo: inv.invoiceNumber,
          orderAmount: Number(inv.grandTotal) || 0,
          deliveredAmount: Number(inv.grandTotal) || 0,
          collectedAmount: Number(inv.paidAmount) || 0,
          dueAmount: Number(inv.dueAmount) || 0,
          returnAmount: 0,
          expenseAmount: 0,
          walletName: inv.walletName,
          status: 'COMPLETED',
          notes: inv.notes || (bn ? 'POS/বিক্রয় চালান থেকে স্বয়ংক্রিয়ভাবে যুক্ত' : 'Auto-linked from Sale Invoice'),
          createdBy: inv.createdBy,
        });
      }
      if ((inv.dsrId || inv.dsrName) && inv.dsrId !== inv.srId) {
        const m = inv.dsrId ? memberMap.get(inv.dsrId) : undefined;
        rows.push({
          id: `inv-dsr-${inv.id}`,
          source: 'INVOICE',
          sourceId: inv.id,
          date: inv.date,
          memberId: inv.dsrId || `name:${inv.dsrName}`,
          memberName: m?.name || inv.dsrName || 'DSR',
          memberRole: m?.role || 'DSR',
          entryType: 'DELIVERY',
          routeArea: m?.routeArea,
          partyName: inv.customerName,
          referenceNo: inv.invoiceNumber,
          orderAmount: 0,
          deliveredAmount: Number(inv.grandTotal) || 0,
          collectedAmount: Number(inv.paidAmount) || 0,
          dueAmount: Number(inv.dueAmount) || 0,
          returnAmount: 0,
          expenseAmount: 0,
          walletName: inv.walletName,
          status: 'COMPLETED',
          notes: inv.notes || (bn ? 'ডেলিভারি চালান থেকে স্বয়ংক্রিয়ভাবে যুক্ত' : 'Auto-linked delivery invoice'),
          createdBy: inv.createdBy,
        });
      }
    });

    // 3. Linked Sales Orders (skip converted ones already tracked as invoices to avoid double counting)
    salesOrders.forEach(order => {
      if (order.status === 'CONVERTED_TO_SALE') return;
      const mappedStatus: SrDsrHistoryStatus =
        order.status === 'CANCELLED'
          ? 'CANCELLED'
          : order.status === 'DELIVERED'
          ? 'COMPLETED'
          : 'PENDING';

      if (order.srId || order.srName) {
        const m = order.srId ? memberMap.get(order.srId) : undefined;
        rows.push({
          id: `ord-sr-${order.id}`,
          source: 'ORDER',
          sourceId: order.id,
          date: order.date,
          memberId: order.srId || `name:${order.srName}`,
          memberName: m?.name || order.srName || 'SR',
          memberRole: m?.role || 'SR',
          entryType: 'SALES_ORDER',
          routeArea: m?.routeArea,
          partyName: order.customerName,
          referenceNo: order.orderNumber,
          orderAmount: Number(order.grandTotal) || 0,
          deliveredAmount: order.status === 'DELIVERED' ? Number(order.grandTotal) || 0 : 0,
          collectedAmount: Number(order.paidAmount) || 0,
          dueAmount: Math.max(0, (Number(order.grandTotal) || 0) - (Number(order.paidAmount) || 0)),
          returnAmount: 0,
          expenseAmount: 0,
          status: mappedStatus,
          notes: order.notes || (bn ? `সেলস অর্ডার (${order.status})` : `Sales Order (${order.status})`),
          createdBy: order.createdBy,
        });
      }
      if ((order.dsrId || order.dsrName) && order.dsrId !== order.srId) {
        const m = order.dsrId ? memberMap.get(order.dsrId) : undefined;
        rows.push({
          id: `ord-dsr-${order.id}`,
          source: 'ORDER',
          sourceId: order.id,
          date: order.deliveryDate || order.date,
          memberId: order.dsrId || `name:${order.dsrName}`,
          memberName: m?.name || order.dsrName || 'DSR',
          memberRole: m?.role || 'DSR',
          entryType: 'DELIVERY',
          routeArea: m?.routeArea,
          partyName: order.customerName,
          referenceNo: order.orderNumber,
          orderAmount: 0,
          deliveredAmount: order.status === 'DELIVERED' ? Number(order.grandTotal) || 0 : 0,
          collectedAmount: Number(order.paidAmount) || 0,
          dueAmount: Math.max(0, (Number(order.grandTotal) || 0) - (Number(order.paidAmount) || 0)),
          returnAmount: 0,
          expenseAmount: 0,
          status: mappedStatus,
          notes: order.notes || (bn ? `সেলস অর্ডার ডেলিভারি (${order.status})` : `Order Delivery (${order.status})`),
          createdBy: order.createdBy,
        });
      }
    });

    // Sort newest first
    rows.sort((a, b) => {
      const cmp = (b.date || '').localeCompare(a.date || '');
      if (cmp !== 0) return cmp;
      return (b.time || '').localeCompare(a.time || '');
    });
    return rows;
  }, [srDsrMembers, srDsrHistory, saleInvoices, salesOrders, bn]);

  // Filtered History
  const filteredHistory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return unifiedHistory.filter(row => {
      if (isRestrictedSrDsr) {
        if (!linkedMember || row.memberId !== linkedMember.id) return false;
      }
      if (!isRestrictedSrDsr && selectedMemberFilter !== 'ALL' && row.memberId !== selectedMemberFilter) return false;
      if (!isRestrictedSrDsr && selectedRoleFilter !== 'ALL' && row.memberRole !== selectedRoleFilter) return false;
      if (selectedTypeFilter !== 'ALL' && row.entryType !== selectedTypeFilter) return false;
      if (selectedStatusFilter !== 'ALL' && row.status !== selectedStatusFilter) return false;
      if (selectedRouteFilter !== 'ALL' && (row.routeArea || '').trim().toLowerCase() !== selectedRouteFilter.trim().toLowerCase()) return false;
      if (dateFrom && row.date < dateFrom) return false;
      if (dateTo && row.date > dateTo) return false;
      if (q) {
        const hay = [
          row.memberName,
          row.partyName,
          row.referenceNo,
          row.routeArea,
          row.notes,
          getTypeLabel(row.entryType),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [unifiedHistory, isRestrictedSrDsr, linkedMember, selectedMemberFilter, selectedRoleFilter, selectedTypeFilter, selectedStatusFilter, selectedRouteFilter, dateFrom, dateTo, searchQuery]);

  // Filtered KPI totals (based on currently filtered history)
  const kpi = useMemo(() => {
    const totalSr = isRestrictedSrDsr ? 0 : srDsrMembers.filter(m => m.role === 'SR' || m.role === 'SR_DSR').length;
    const totalDsr = isRestrictedSrDsr ? 0 : srDsrMembers.filter(m => m.role === 'DSR' || m.role === 'SR_DSR').length;
    const totalOrder = filteredHistory.reduce((s, r) => s + r.orderAmount, 0);
    const totalDelivered = filteredHistory.reduce((s, r) => s + r.deliveredAmount, 0);
    const totalCollected = filteredHistory.reduce((s, r) => s + r.collectedAmount, 0);
    const totalDue = filteredHistory.reduce((s, r) => s + r.dueAmount, 0);
    const totalReturn = filteredHistory.reduce((s, r) => s + r.returnAmount, 0);
    const totalExpense = filteredHistory.reduce((s, r) => s + r.expenseAmount, 0);
    return { totalSr, totalDsr, totalOrder, totalDelivered, totalCollected, totalDue, totalReturn, totalExpense };
  }, [isRestrictedSrDsr, srDsrMembers, filteredHistory]);

  // Per-member summary stats (scoped to own profile for restricted SR/DSR users)
  const memberStats = useMemo(() => {
    const scopedMembers = isRestrictedSrDsr
      ? (linkedMember ? srDsrMembers.filter(m => m.id === linkedMember.id) : [])
      : srDsrMembers;
    return scopedMembers.map(member => {
      const mRows = unifiedHistory.filter(r => r.memberId === member.id && (!dateFrom || r.date >= dateFrom) && (!dateTo || r.date <= dateTo));
      const orderAmt = mRows.reduce((s, r) => s + r.orderAmount, 0);
      const deliveredAmt = mRows.reduce((s, r) => s + r.deliveredAmount, 0);
      const collectedAmt = mRows.reduce((s, r) => s + r.collectedAmount, 0);
      const dueAmt = mRows.reduce((s, r) => s + r.dueAmount, 0);
      const returnAmt = mRows.reduce((s, r) => s + r.returnAmount, 0);
      const expenseAmt = mRows.reduce((s, r) => s + r.expenseAmount, 0);
      const baseForCommission = Math.max(0, (deliveredAmt || orderAmt) - returnAmt);
      const commission = member.commissionRate ? Number(((baseForCommission * member.commissionRate) / 100).toFixed(2)) : 0;
      const targetProgress = member.monthlyTarget && member.monthlyTarget > 0
        ? Math.min(100, Math.round(((deliveredAmt || orderAmt) / member.monthlyTarget) * 100))
        : 0;
      return {
        member,
        count: mRows.length,
        orderAmt,
        deliveredAmt,
        collectedAmt,
        dueAmt,
        returnAmt,
        expenseAmt,
        commission,
        targetProgress,
      };
    });
  }, [isRestrictedSrDsr, linkedMember, srDsrMembers, unifiedHistory, dateFrom, dateTo]);

  const personalStat = isRestrictedSrDsr ? (memberStats[0] || null) : null;

  const filteredMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return memberStats.filter(({ member }) => {
      if (selectedRoleFilter !== 'ALL' && member.role !== selectedRoleFilter) return false;
      if (selectedRouteFilter !== 'ALL' && (member.routeArea || '').trim().toLowerCase() !== selectedRouteFilter.trim().toLowerCase()) return false;
      if (q) {
        const hay = [member.code, member.name, member.nameBn, member.phone, member.routeArea, member.address]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [memberStats, selectedRoleFilter, selectedRouteFilter, searchQuery]);

  const activeMemberCount = useMemo(() => srDsrMembers.filter(m => m.status === 'ACTIVE').length, [srDsrMembers]);
  const resignedMemberCount = useMemo(() => srDsrMembers.filter(m => m.status === 'INACTIVE').length, [srDsrMembers]);
  const activeFilteredMembers = useMemo(() => filteredMembers.filter(s => s.member.status === 'ACTIVE'), [filteredMembers]);
  const resignedFilteredMembers = useMemo(() => filteredMembers.filter(s => s.member.status === 'INACTIVE'), [filteredMembers]);

  const routeStats = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return savedRoutes
      .filter(r => !q || r.toLowerCase().includes(q))
      .map(route => {
        const lower = route.trim().toLowerCase();
        const assignedMembers = srDsrMembers.filter(m => (m.routeArea || '').trim().toLowerCase() === lower);
        const routeRows = unifiedHistory.filter(r => (r.routeArea || '').trim().toLowerCase() === lower && (!dateFrom || r.date >= dateFrom) && (!dateTo || r.date <= dateTo));
        return {
          name: route,
          memberCount: assignedMembers.length,
          historyCount: routeRows.length,
          orderAmt: routeRows.reduce((s, r) => s + r.orderAmount, 0),
          collectedAmt: routeRows.reduce((s, r) => s + r.collectedAmount, 0),
          dueAmt: routeRows.reduce((s, r) => s + r.dueAmount, 0),
        };
      });
  }, [savedRoutes, srDsrMembers, unifiedHistory, searchQuery, dateFrom, dateTo]);

  // Personal Orders & Sales rows for logged-in SR/DSR user
  const myOrdersAndSales = useMemo(() => {
    if (!isRestrictedSrDsr || !linkedMember) return [];
    const memberId = linkedMember.id;
    const customerMap = new Map<string, typeof customers[number]>();
    customers.forEach(c => customerMap.set(c.id, c));

    const items: Array<{
      id: string;
      kind: 'INVOICE' | 'ORDER' | 'MANUAL_ORDER' | 'MANUAL_DELIVERY';
      date: string;
      referenceNo: string;
      customerName: string;
      customerPhone: string;
      routeArea: string;
      totalAmount: number;
      paidAmount: number;
      dueAmount: number;
      status: string;
      notes?: string;
    }> = [];

    // 1. Sale Invoices linked to this SR/DSR
    saleInvoices.forEach(inv => {
      if (inv.srId !== memberId && inv.dsrId !== memberId) return;
      const cust = customerMap.get(inv.customerId);
      items.push({
        id: `my-inv-${inv.id}`,
        kind: 'INVOICE',
        date: inv.date,
        referenceNo: inv.invoiceNumber,
        customerName: inv.customerName || cust?.name || (bn ? 'কাস্টমার' : 'Customer'),
        customerPhone: inv.customerPhone || cust?.phone || '',
        routeArea: cust?.routeArea || linkedMember.routeArea || '',
        totalAmount: Number(inv.grandTotal) || 0,
        paidAmount: Number(inv.paidAmount) || 0,
        dueAmount: Number(inv.dueAmount) || Math.max(0, (Number(inv.grandTotal) || 0) - (Number(inv.paidAmount) || 0)),
        status: inv.status || 'COMPLETED',
        notes: inv.notes,
      });
    });

    // 2. Sales Orders linked to this SR/DSR (skip already converted ones to avoid double count)
    salesOrders.forEach(order => {
      if (order.status === 'CONVERTED_TO_SALE') return;
      if (order.srId !== memberId && order.dsrId !== memberId) return;
      const cust = customerMap.get(order.customerId);
      const totalAmt = Number(order.grandTotal) || 0;
      const paidAmt = Number(order.paidAmount) || 0;
      items.push({
        id: `my-ord-${order.id}`,
        kind: 'ORDER',
        date: order.date,
        referenceNo: order.orderNumber,
        customerName: order.customerName || cust?.name || (bn ? 'কাস্টমার' : 'Customer'),
        customerPhone: order.customerPhone || cust?.phone || '',
        routeArea: cust?.routeArea || linkedMember.routeArea || '',
        totalAmount: totalAmt,
        paidAmount: paidAmt,
        dueAmount: Math.max(0, totalAmt - paidAmt),
        status: order.status,
        notes: order.notes,
      });
    });

    // 3. Manual SR/DSR history entries of type ORDER or DELIVERY
    srDsrHistory.forEach(entry => {
      if (entry.memberId !== memberId) return;
      if (entry.entryType !== 'ORDER' && entry.entryType !== 'DELIVERY') return;
      const cust = entry.partyId ? customerMap.get(entry.partyId) : undefined;
      const totalAmt = entry.entryType === 'ORDER'
        ? (Number(entry.orderAmount) || Number(entry.deliveredAmount) || 0)
        : (Number(entry.deliveredAmount) || Number(entry.orderAmount) || 0);
      const paidAmt = Number(entry.collectedAmount) || 0;
      const dueAmt = entry.dueAmount !== undefined && entry.dueAmount !== null
        ? Number(entry.dueAmount)
        : Math.max(0, totalAmt - paidAmt);
      items.push({
        id: `my-hist-${entry.id}`,
        kind: entry.entryType === 'ORDER' ? 'MANUAL_ORDER' : 'MANUAL_DELIVERY',
        date: entry.date,
        referenceNo: entry.referenceNo || '-',
        customerName: entry.partyName || cust?.name || (bn ? 'কাস্টমার' : 'Customer'),
        customerPhone: cust?.phone || '',
        routeArea: entry.routeArea || cust?.routeArea || linkedMember.routeArea || '',
        totalAmount: totalAmt,
        paidAmount: paidAmt,
        dueAmount: dueAmt,
        status: entry.status,
        notes: entry.notes,
      });
    });

    items.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    return items;
  }, [isRestrictedSrDsr, linkedMember, customers, saleInvoices, salesOrders, srDsrHistory, bn]);

  const filteredMyOrdersAndSales = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return myOrdersAndSales.filter(item => {
      if (selectedStatusFilter !== 'ALL') {
        const normStatus = (item.status || '').toUpperCase();
        if (selectedStatusFilter === 'COMPLETED') {
          if (normStatus !== 'COMPLETED' && normStatus !== 'PAID' && normStatus !== 'DELIVERED') return false;
        } else if (selectedStatusFilter === 'PENDING') {
          if (normStatus === 'COMPLETED' || normStatus === 'PAID' || normStatus === 'DELIVERED' || normStatus === 'CANCELLED') return false;
        } else if (selectedStatusFilter === 'CANCELLED') {
          if (normStatus !== 'CANCELLED') return false;
        }
      }
      if (selectedRouteFilter !== 'ALL' && (item.routeArea || '').trim().toLowerCase() !== selectedRouteFilter.trim().toLowerCase()) return false;
      if (dateFrom && item.date < dateFrom) return false;
      if (dateTo && item.date > dateTo) return false;
      if (q) {
        const hay = [item.referenceNo, item.customerName, item.customerPhone, item.routeArea, item.notes]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [myOrdersAndSales, selectedStatusFilter, selectedRouteFilter, dateFrom, dateTo, searchQuery]);

  const myOrdersTotals = useMemo(() => {
    return filteredMyOrdersAndSales.reduce(
      (acc, r) => {
        acc.count += 1;
        acc.sales += r.totalAmount;
        acc.paid += r.paidAmount;
        acc.due += r.dueAmount;
        if (r.kind === 'ORDER' || r.kind === 'MANUAL_ORDER') acc.orderCount += 1;
        if (r.kind === 'INVOICE' || r.kind === 'MANUAL_DELIVERY') acc.invoiceCount += 1;
        return acc;
      },
      { count: 0, orderCount: 0, invoiceCount: 0, sales: 0, paid: 0, due: 0 }
    );
  }, [filteredMyOrdersAndSales]);

  // Route Customers strictly scoped to assigned route(s) & personal creator ownership
  const myRouteCustomers = useMemo(() => {
    if (!isRestrictedSrDsr) return [];
    const scoped = customers.filter(c =>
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
      const invoiceDue = custInvoices.reduce((s, inv) => s + (Number(inv.dueAmount) || 0), 0);
      return {
        customer,
        totalSold,
        totalPaid,
        totalDue,
        invoiceDue,
        invoiceCount: custInvoices.length,
        orderCount: custOrders.length,
      };
    });
  }, [isRestrictedSrDsr, linkedMember, restrictedRoutes, customers, saleInvoices, salesOrders, installmentSchemes, dateFrom, dateTo]);

  const filteredMyRouteCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return myRouteCustomers.filter(({ customer }) => {
      if (selectedRouteFilter !== 'ALL' && (customer.routeArea || '').trim().toLowerCase() !== selectedRouteFilter.trim().toLowerCase()) return false;
      if (q) {
        const hay = [customer.name, customer.nameBn, customer.serialNumber, customer.phone, customer.address, customer.companyName, customer.routeArea]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [myRouteCustomers, selectedRouteFilter, searchQuery]);

  const myRouteCustomerTotals = useMemo(() => {
    return filteredMyRouteCustomers.reduce(
      (acc, r) => {
        acc.count += 1;
        acc.totalSold += r.totalSold;
        acc.totalPaid += r.totalPaid;
        acc.totalDue += r.totalDue;
        if (r.totalDue > 0) acc.dueCustomerCount += 1;
        return acc;
      },
      { count: 0, dueCustomerCount: 0, totalSold: 0, totalPaid: 0, totalDue: 0 }
    );
  }, [filteredMyRouteCustomers]);

  // Modal openers
  const openAddMemberModal = () => {
    setEditingMember(null);
    setMemberForm({
      code: '',
      name: '',
      nameBn: '',
      phone: '',
      role: 'SR',
      routeArea: '',
      address: '',
      nid: '',
      joiningDate: new Date().toISOString().split('T')[0],
      employeeId: '',
      commissionRate: '',
      monthlyTarget: '',
      status: 'ACTIVE',
      notes: '',
    });
    setIsMemberModalOpen(true);
  };

  const openEditMemberModal = (member: SrDsrMember) => {
    setEditingMember(member);
    setMemberForm({
      code: member.code || '',
      name: member.name || '',
      nameBn: member.nameBn || '',
      phone: member.phone || '',
      role: member.role,
      routeArea: member.routeArea || '',
      address: member.address || '',
      nid: member.nid || '',
      joiningDate: member.joiningDate || new Date().toISOString().split('T')[0],
      employeeId: member.employeeId || '',
      commissionRate: member.commissionRate !== undefined ? String(member.commissionRate) : '',
      monthlyTarget: member.monthlyTarget !== undefined ? String(member.monthlyTarget) : '',
      status: member.status,
      notes: member.notes || '',
    });
    setIsMemberModalOpen(true);
  };

  const handleSaveMember = (e: React.FormEvent) => {
    e.preventDefault();
    if (!memberForm.name.trim() || !memberForm.phone.trim()) {
      showToast(bn ? 'নাম ও মোবাইল নম্বর অবশ্যই দিন।' : 'Name and phone number are required.', 'error');
      return;
    }
    const payload = {
      code: memberForm.code.trim(),
      name: memberForm.name.trim(),
      nameBn: memberForm.nameBn.trim() || undefined,
      phone: memberForm.phone.trim(),
      role: memberForm.role,
      routeArea: memberForm.routeArea.trim() || undefined,
      address: memberForm.address.trim() || undefined,
      nid: memberForm.nid.trim() || undefined,
      joiningDate: memberForm.joiningDate || undefined,
      employeeId: memberForm.employeeId || undefined,
      commissionRate: memberForm.commissionRate ? Number(memberForm.commissionRate) : 0,
      monthlyTarget: memberForm.monthlyTarget ? Number(memberForm.monthlyTarget) : 0,
      status: memberForm.status,
      notes: memberForm.notes.trim() || undefined,
    };

    if (editingMember) {
      updateSrDsrMember(editingMember.id, payload);
    } else {
      addSrDsrMember(payload);
    }
    setIsMemberModalOpen(false);
  };

  const openAddHistoryModal = (presetMemberId?: string) => {
    if (isRestrictedSrDsr) {
      if (!linkedMember) {
        showToast(
          bn
            ? 'আপনার ইউজার অ্যাকাউন্টে এখনো কোনো SR/DSR প্রোফাইল লিংক করা হয়নি। অনুগ্রহ করে এডমিনের সাথে যোগাযোগ করুন।'
            : 'No SR/DSR profile is linked to your account yet. Please contact Admin.',
          'warning'
        );
        return;
      }
    } else if (srDsrMembers.length === 0) {
      showToast(
        bn ? 'হিস্টোরি যোগ করার আগে প্রথমে একজন SR বা DSR যুক্ত করুন।' : 'Please add an SR or DSR member first.',
        'warning'
      );
      openAddMemberModal();
      return;
    }
    const chosenId = isRestrictedSrDsr && linkedMember
      ? linkedMember.id
      : (presetMemberId || (selectedMemberFilter !== 'ALL' ? selectedMemberFilter : srDsrMembers[0]?.id || ''));
    const chosenMember = srDsrMembers.find(m => m.id === chosenId);
    setEditingHistory(null);
    setHistoryForm({
      date: new Date().toISOString().split('T')[0],
      time: new Date().toTimeString().slice(0, 5),
      memberId: chosenId,
      entryType: chosenMember?.role === 'SR' ? 'ORDER' : 'DELIVERY',
      routeArea: chosenMember?.routeArea || '',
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
      status: 'COMPLETED',
      notes: '',
    });
    setIsHistoryModalOpen(true);
  };

  const openEditHistoryModal = (entry: SrDsrHistoryEntry) => {
    setEditingHistory(entry);
    setHistoryForm({
      date: entry.date,
      time: entry.time || '',
      memberId: entry.memberId,
      entryType: entry.entryType,
      routeArea: entry.routeArea || '',
      partyId: entry.partyId || '',
      partyName: entry.partyName || '',
      referenceNo: entry.referenceNo || '',
      orderAmount: entry.orderAmount ? String(entry.orderAmount) : '',
      deliveredAmount: entry.deliveredAmount ? String(entry.deliveredAmount) : '',
      collectedAmount: entry.collectedAmount ? String(entry.collectedAmount) : '',
      dueAmount: entry.dueAmount ? String(entry.dueAmount) : '',
      returnAmount: entry.returnAmount ? String(entry.returnAmount) : '',
      expenseAmount: entry.expenseAmount ? String(entry.expenseAmount) : '',
      walletId: entry.walletId || '',
      status: entry.status,
      notes: entry.notes || '',
    });
    setIsHistoryModalOpen(true);
  };

  const handleSaveHistory = (e: React.FormEvent) => {
    e.preventDefault();
    if (isRestrictedSrDsr && (!linkedMember || historyForm.memberId !== linkedMember.id)) {
      showToast(
        bn ? 'আপনি শুধুমাত্র আপনার নিজস্ব হিস্টোরি এন্ট্রি যোগ বা আপডেট করতে পারবেন।' : 'You can only save history entries for your own profile.',
        'error'
      );
      return;
    }
    const member = srDsrMembers.find(m => m.id === (isRestrictedSrDsr && linkedMember ? linkedMember.id : historyForm.memberId));
    if (!member) {
      showToast(bn ? 'একজন SR বা DSR নির্বাচন করুন।' : 'Please select an SR or DSR member.', 'error');
      return;
    }
    const party = customers.find(c => c.id === historyForm.partyId);
    const wallet = wallets.find(w => w.id === historyForm.walletId);
    const assignedSrRoute = getSrAssignedRoute(member);

    if (assignedSrRoute && party && !canSrTakeOrderForCustomer(member, party)) {
      showToast(
        bn
          ? `এই SR (${member.name}) শুধুমাত্র "${assignedSrRoute}" রুটের কাস্টমারের অর্ডার/হিস্টোরি নিতে পারবেন!`
          : `SR (${member.name}) can only record orders for customers in route "${assignedSrRoute}"!`,
        'error'
      );
      return;
    }

    const payload = {
      date: historyForm.date,
      time: historyForm.time || undefined,
      memberId: member.id,
      memberName: member.name,
      memberRole: member.role,
      entryType: historyForm.entryType,
      routeArea: historyForm.routeArea.trim() || member.routeArea || undefined,
      partyId: party?.id || undefined,
      partyName: party?.name || historyForm.partyName.trim() || undefined,
      referenceNo: historyForm.referenceNo.trim() || undefined,
      orderAmount: Number(historyForm.orderAmount) || 0,
      deliveredAmount: Number(historyForm.deliveredAmount) || 0,
      collectedAmount: Number(historyForm.collectedAmount) || 0,
      dueAmount:
        historyForm.dueAmount !== ''
          ? Math.max(0, Number(historyForm.dueAmount) || 0)
          : Math.max(
              0,
              ((Number(historyForm.deliveredAmount) || 0) || (Number(historyForm.orderAmount) || 0)) -
                (Number(historyForm.collectedAmount) || 0) -
                (Number(historyForm.returnAmount) || 0)
            ),
      returnAmount: Number(historyForm.returnAmount) || 0,
      expenseAmount: Number(historyForm.expenseAmount) || 0,
      walletId: wallet?.id || undefined,
      walletName: wallet?.name || undefined,
      status: historyForm.status,
      notes: historyForm.notes.trim() || undefined,
    };

    if (editingHistory) {
      updateSrDsrHistoryEntry(editingHistory.id, payload);
    } else {
      addSrDsrHistoryEntry(payload);
    }
    setIsHistoryModalOpen(false);
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    if (deleteTarget.kind === 'MEMBER') {
      deleteSrDsrMember(deleteTarget.id);
    } else if (deleteTarget.kind === 'ROUTE') {
      handleDeleteRoute(deleteTarget.id);
    } else {
      deleteSrDsrHistoryEntry(deleteTarget.id);
    }
    setDeleteTarget(null);
  };

  const handleExportCsv = () => {
    const csvRows: string[][] = [];
    if (subTab === 'summary' || subTab === 'members') {
      csvRows.push([
        'Code',
        'Name',
        'Phone',
        'Role',
        'Route/Area',
        'Entries',
        'Order Amount',
        'Delivered Amount',
        'Collected Amount',
        'Due Amount',
        'Return Amount',
        'Expense Amount',
        'Commission %',
        'Commission Amount',
        'Monthly Target',
        'Status',
      ]);
      filteredMembers.forEach(s => {
        csvRows.push([
          s.member.code,
          s.member.name,
          s.member.phone,
          s.member.role,
          s.member.routeArea || '',
          String(s.count),
          String(s.orderAmt),
          String(s.deliveredAmt),
          String(s.collectedAmt),
          String(s.dueAmt),
          String(s.returnAmt),
          String(s.expenseAmt),
          String(s.member.commissionRate || 0),
          String(s.commission),
          String(s.member.monthlyTarget || 0),
          s.member.status,
        ]);
      });
    } else if (subTab === 'my-orders') {
      csvRows.push([
        'Date',
        'Type',
        'Ref No',
        'Customer',
        'Phone',
        'Route/Territory',
        'Total Sales/Order',
        'Paid/Collected',
        'Due',
        'Status',
        'Notes',
      ]);
      filteredMyOrdersAndSales.forEach(r => {
        csvRows.push([
          r.date,
          r.kind,
          r.referenceNo,
          r.customerName,
          r.customerPhone,
          r.routeArea,
          String(r.totalAmount),
          String(r.paidAmount),
          String(r.dueAmount),
          r.status,
          r.notes || '',
        ]);
      });
    } else if (subTab === 'my-customers') {
      csvRows.push([
        'Code',
        'Customer Name',
        'Phone',
        'Address',
        'Route/Territory',
        'Orders',
        'Invoices',
        'Total Sales',
        'Total Paid',
        'Current Due',
        'Credit Limit',
        'Status',
      ]);
      filteredMyRouteCustomers.forEach(r => {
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
          String(r.customer.creditLimit || 0),
          r.customer.status,
        ]);
      });
    } else {
      csvRows.push([
        'Date',
        'Time',
        'Name',
        'Role',
        'Type',
        'Route/Area',
        'Customer/Party',
        'Ref No',
        'Order',
        'Delivered',
        'Collected',
        'Due',
        'Return',
        'Expense',
        'Status',
        'Notes',
      ]);
      filteredHistory.forEach(r => {
        csvRows.push([
          r.date,
          r.time || '',
          r.memberName,
          r.memberRole,
          getTypeLabel(r.entryType),
          r.routeArea || '',
          r.partyName || '',
          r.referenceNo || '',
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
    }

    const csvContent = csvRows
      .map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `sr_dsr_${subTab}_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast(bn ? 'CSV ফাইল ডাউনলোড হয়েছে' : 'CSV exported successfully', 'success');
  };

  const openReportCenter = (reportKey: SrDsrReportKey, autoPrint = false) => {
    setReportInitialKey(reportKey);
    setSubTab('reports');
    setReportAutoPrint(autoPrint);
  };

  const handlePrint = () => {
    if (!isRestrictedSrDsr) {
      const mapped: SrDsrReportKey =
        subTab === 'dispatch-monitor'
          ? 'pending-delivery'
          : subTab === 'summary'
            ? 'sr-report'
            : subTab === 'routes'
              ? 'route-report'
              : subTab === 'all-history'
                ? 'cash-ledger'
                : 'load-sheet';
      openReportCenter(mapped, true);
      return;
    }
    window.print();
  };

  const handleBulkAssignDsr = () => {
    if (!bulkAssignDsrId) {
      showToast(bn ? 'একজন DSR নির্বাচন করুন।' : 'Please select a DSR first.', 'warning');
      return;
    }
    const dsr = srDsrMembers.find(m => m.id === bulkAssignDsrId);
    if (!dsr) return;
    const targets = filteredAdminDispatchRows.filter(
      r => r.source === 'SALES_ORDER' && r.deliveryState === 'PENDING_DELIVERY' && !r.dsrId
    );
    if (targets.length === 0) {
      showToast(bn ? 'অনির্ধারিত কোনো ডেলিভারি বাকি অর্ডার নেই।' : 'No unassigned pending orders in the current view.', 'info');
      return;
    }
    targets.forEach(t => {
      updateSalesOrder(t.sourceId, { dsrId: dsr.id, dsrName: dsr.name });
    });
    showToast(
      bn
        ? `${targets.length} টি অর্ডারে "${dsr.name}" নির্ধারণ করা হয়েছে।`
        : `Assigned ${dsr.name} to ${targets.length} pending orders.`,
      'success'
    );
  };

  const handleAdminMarkDelivered = (orderId: string, paidAmount: number) => {
    const existingOrd = salesOrders.find(o => o.id === orderId);
    if (existingOrd && existingOrd.status !== 'CONVERTED_TO_SALE') {
      const defaultWalletId = wallets[0]?.id || 'w-cash';
      convertSalesOrderToSale(orderId, paidAmount, defaultWalletId, 'CASH');
    }
    updateSalesOrder(orderId, {
      status: 'DELIVERED',
      deliveryDate: todayStr,
      paidAmount,
    });
    showToast(
      bn ? 'অর্ডারটি ডেলিভারি সম্পন্ন ও Sales List-এ যুক্ত হয়েছে।' : 'Order marked delivered and converted to Sales List.',
      'success'
    );
  };

  const clearFilters = () => {
    setSearchQuery('');
    setSelectedMemberFilter('ALL');
    setSelectedRoleFilter('ALL');
    setSelectedTypeFilter('ALL');
    setSelectedStatusFilter('ALL');
    setSelectedRouteFilter('ALL');
    setDateFrom('');
    setDateTo('');
  };

  const profileMember = useMemo(
    () => (selectedMemberProfileId ? memberStats.find(s => s.member.id === selectedMemberProfileId) || null : null),
    [selectedMemberProfileId, memberStats]
  );

  return (
    <div className="space-y-5">
      {/* Print-only header */}
      <div className="hidden print:block border-b-2 border-slate-800 pb-3 mb-4 text-center">
        <h1 className="text-2xl font-black text-slate-900">{companySettings?.name || 'Company'}</h1>
        {companySettings?.address && <p className="text-xs text-slate-600">{companySettings.address}</p>}
        {companySettings?.phone && <p className="text-xs text-slate-600">Phone: {companySettings.phone}</p>}
        <h2 className="text-lg font-bold mt-2 text-slate-800">
          {isRestrictedSrDsr && linkedMember
            ? (bn ? `${linkedMember.name} (${linkedMember.role}) - ব্যক্তিগত হিস্টোরি রিপোর্ট` : `${linkedMember.name} (${linkedMember.role}) - Personal History Report`)
            : (bn ? 'SR & DSR সম্পূর্ণ হিস্টোরি ও রিপোর্ট' : 'SR & DSR Complete History & Report')}
        </h2>
        {(dateFrom || dateTo) && (
          <p className="text-xs text-slate-600">
            {dateFrom || '...'} → {dateTo || '...'}
          </p>
        )}
      </div>

      {/* Header Banner */}
      <div className="bg-gradient-to-r from-blue-600 via-indigo-600 to-teal-600 rounded-2xl p-5 sm:p-6 text-white shadow-lg print:hidden">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-white/15 backdrop-blur-sm flex items-center justify-center shrink-0">
              <UserCheck className="w-7 h-7 text-white" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-black tracking-tight">
                {isRestrictedSrDsr
                  ? (bn ? 'আমার হিস্টোরি ড্যাশবোর্ড' : 'My History Dashboard')
                  : (bn ? 'SR & DSR হিস্টোরি ও ব্যবস্থাপনা' : 'SR & DSR History & Management')}
              </h1>
              <p className="text-xs sm:text-sm text-blue-100 mt-0.5">
                {isRestrictedSrDsr
                  ? linkedMember
                    ? (bn
                        ? `${linkedMember.name} (${linkedMember.role} • ${linkedMember.code})${restrictedRoutes.length > 0 ? ` — রুট: ${restrictedRoutes.join(', ')}` : ''} — আপনার অর্ডার, ডেলিভারি, কালেকশন ও খরচের ব্যক্তিগত ড্যাশবোর্ড`
                        : `${linkedMember.name} (${linkedMember.role} • ${linkedMember.code})${restrictedRoutes.length > 0 ? ` — Route: ${restrictedRoutes.join(', ')}` : ''} — Your personal orders, deliveries, collections, and expenses dashboard`)
                    : (bn
                        ? 'আপনার ব্যক্তিগত SR & DSR হিস্টোরি ড্যাশবোর্ড — প্রোফাইল লিংক করতে এডমিনের সাথে যোগাযোগ করুন'
                        : 'Your personal SR & DSR history dashboard — contact Admin to link your profile')
                  : (bn
                      ? 'সেলস রিপ্রেজেন্টেটিভ (SR) ও ডেলিভারি রিপ্রেজেন্টেটিভ (DSR)-এর অর্ডার, ডেলিভারি, কালেকশন, রিটার্ন ও খরচের সম্পূর্ণ হিস্টোরি'
                      : 'Complete history of Sales (SR) & Delivery (DSR) orders, deliveries, collections, returns, and expenses')}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canAdd && !isRestrictedSrDsr && (
              <>
                <button
                  type="button"
                  onClick={openAddMemberModal}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs sm:text-sm font-bold transition-all cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                  {bn ? 'নতুন SR / DSR' : 'Add SR / DSR'}
                </button>
              </>
            )}
            {canAdd && (!isRestrictedSrDsr || Boolean(linkedMember)) && (
              <button
                type="button"
                onClick={() => openAddHistoryModal(isRestrictedSrDsr && linkedMember ? linkedMember.id : undefined)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white text-indigo-700 hover:bg-blue-50 text-xs sm:text-sm font-black shadow-sm transition-all cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                {bn ? 'নতুন হিস্টোরি এন্ট্রি' : 'New History Entry'}
              </button>
            )}
            {canManageRoutes && !isRestrictedSrDsr && (
              <button
                type="button"
                onClick={() => setSubTab('routes')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs sm:text-sm font-bold transition-all cursor-pointer"
              >
                <MapPin className="w-4 h-4" />
                {bn ? `রুট / এরিয়া (${savedRoutes.length})` : `Routes (${savedRoutes.length})`}
              </button>
            )}
            {canManageUsers && !isRestrictedSrDsr && (
              <button
                type="button"
                onClick={() => setSubTab('users-roles')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs sm:text-sm font-bold transition-all cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4" />
                {bn ? 'ইউজার ও রোল' : 'Users & Roles'}
              </button>
            )}
            {!isRestrictedSrDsr && (
              <button
                type="button"
                onClick={() => openReportCenter('load-sheet', false)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs sm:text-sm font-bold transition-all cursor-pointer"
              >
                <FileText className="w-4 h-4" />
                {bn ? 'সকল রিপোর্ট ও প্রিন্ট' : 'Reports & Print'}
              </button>
            )}
            {canExport && (
              <>
                <button
                  type="button"
                  onClick={handlePrint}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white text-xs sm:text-sm font-semibold transition-all cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  {bn ? 'প্রিন্ট' : 'Print'}
                </button>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white text-xs sm:text-sm font-semibold transition-all cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  CSV
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Personal Scope Banner for logged-in SR/DSR users */}
      {isRestrictedSrDsr && linkedMember && (
        <div className="bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-900/60 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-indigo-800 dark:text-indigo-200 print:hidden">
          <div className="flex items-center gap-2 font-bold">
            <ShieldCheck className="w-4 h-4 text-indigo-600 shrink-0" />
            <span>
              {bn
                ? `আপনি "${linkedMember.name}" (${linkedMember.role}) হিসেবে লগইন আছেন${restrictedRoutes.length > 0 ? ` — নির্ধারিত রুট: ${restrictedRoutes.join(', ')}` : ''}। শুধুমাত্র আপনার নিজস্ব হিস্টোরি দেখানো হচ্ছে।`
                : `Logged in as "${linkedMember.name}" (${linkedMember.role})${restrictedRoutes.length > 0 ? ` — Assigned route(s): ${restrictedRoutes.join(', ')}` : ''}. Showing only your records.`}
            </span>
          </div>
        </div>
      )}

      {/* Unlinked Account Warning Banner for restricted SR/DSR users */}
      {isRestrictedSrDsr && !linkedMember && (
        <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 rounded-2xl px-4 py-3.5 flex items-start gap-2.5 text-xs sm:text-sm text-amber-800 dark:text-amber-200 print:hidden">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">
              {bn ? 'আপনার অ্যাকাউন্টে কোনো SR/DSR প্রোফাইল লিংক করা হয়নি' : 'No SR/DSR profile linked to your account'}
            </p>
            <p className="text-xs mt-0.5 text-amber-700 dark:text-amber-300">
              {bn
                ? 'আপনার ব্যক্তিগত হিস্টোরি দেখার জন্য অনুগ্রহ করে এডমিনের সাথে যোগাযোগ করে আপনার ইউজার আইডির সাথে আপনার SR/DSR প্রোফাইল লিংক করিয়ে নিন।'
                : 'Please contact an Admin to link your SR/DSR member profile to this login so your personal history appears here.'}
            </p>
          </div>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        {isRestrictedSrDsr ? (
          <>
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-semibold">
                <span>{bn ? 'আমার অর্ডার' : 'My Orders'}</span>
                <ShoppingBag className="w-4 h-4 text-indigo-500" />
              </div>
              <p className="text-2xl font-black text-indigo-600 dark:text-indigo-400 mt-1">
                {myOrdersTotals.count}
              </p>
              <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                {bn ? `অর্ডার: ${myOrdersTotals.orderCount} • বিল: ${myOrdersTotals.invoiceCount}` : `Orders: ${myOrdersTotals.orderCount} • Bills: ${myOrdersTotals.invoiceCount}`}
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-semibold">
                <span>{bn ? 'মোট বিক্রি' : 'Total Sales'}</span>
                <TrendingUp className="w-4 h-4 text-blue-500" />
              </div>
              <p className="text-xl font-black text-blue-600 dark:text-blue-400 mt-1 truncate">
                {formatCurrency(myOrdersTotals.sales)}
              </p>
              {myRouteCustomerTotals.totalSold > 0 && myRouteCustomerTotals.totalSold !== myOrdersTotals.sales && (
                <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                  {bn ? 'রুটের মোট:' : 'Route:'} {formatCurrency(myRouteCustomerTotals.totalSold)}
                </p>
              )}
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-semibold">
                <span>{bn ? 'মোট আদায়' : 'Collected'}</span>
                <Wallet className="w-4 h-4 text-emerald-500" />
              </div>
              <p className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-1 truncate">
                {formatCurrency(Math.max(kpi.totalCollected, myOrdersTotals.paid))}
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-semibold">
                <span>{bn ? 'মোট বাকি' : 'Total Due'}</span>
                <AlertTriangle className="w-4 h-4 text-rose-500" />
              </div>
              <p className="text-xl font-black text-rose-600 dark:text-rose-400 mt-1 truncate">
                {formatCurrency(myOrdersTotals.due)}
              </p>
              {myRouteCustomerTotals.totalDue > 0 && (
                <p className="text-[10px] font-semibold text-rose-500 dark:text-rose-400 truncate">
                  {bn ? 'রুটের বাকি:' : 'Route Due:'} {formatCurrency(myRouteCustomerTotals.totalDue)}
                </p>
              )}
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-semibold">
                <span>{bn ? 'রুটের কাস্টমার' : 'Route Customers'}</span>
                <Users className="w-4 h-4 text-cyan-500" />
              </div>
              <p className="text-2xl font-black text-cyan-600 dark:text-cyan-400 mt-1">
                {myRouteCustomerTotals.count}
              </p>
              <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                {bn ? `বাকি আছে: ${myRouteCustomerTotals.dueCustomerCount} জন` : `With due: ${myRouteCustomerTotals.dueCustomerCount}`}
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-semibold">
                <span>{bn ? 'টার্গেট / কমিশন' : 'Target / Comm.'}</span>
                <Target className="w-4 h-4 text-emerald-500" />
              </div>
              <p className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-1 truncate">
                {personalStat?.member.monthlyTarget
                  ? `${personalStat.targetProgress}%`
                  : formatCurrency(personalStat?.commission || 0)}
              </p>
              {personalStat && (personalStat.member.monthlyTarget ? personalStat.commission > 0 : Boolean(personalStat.member.commissionRate)) && (
                <p className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 truncate">
                  {personalStat.member.monthlyTarget
                    ? `${bn ? 'কমিশন:' : 'Comm:'} ${formatCurrency(personalStat.commission)}`
                    : `${personalStat.member.commissionRate}% ${bn ? 'হার' : 'rate'}`}
                </p>
              )}
            </div>
          </>
        ) : (
          <>
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-semibold">
                <span>{bn ? 'মোট SR' : 'Total SR'}</span>
                <Users className="w-4 h-4 text-blue-500" />
              </div>
              <p className="text-2xl font-black text-blue-600 dark:text-blue-400 mt-1">{kpi.totalSr}</p>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-semibold">
                <span>{bn ? 'মোট DSR' : 'Total DSR'}</span>
                <Truck className="w-4 h-4 text-emerald-500" />
              </div>
              <p className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">{kpi.totalDsr}</p>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-semibold">
                <span>{bn ? 'মোট অর্ডার' : 'Total Orders'}</span>
                <ShoppingBag className="w-4 h-4 text-indigo-500" />
              </div>
              <p className="text-xl font-black text-slate-900 dark:text-white mt-1 truncate">
                {formatCurrency(kpi.totalOrder)}
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-semibold">
                <span>{bn ? 'মোট ডেলিভারি' : 'Delivered'}</span>
                <TrendingUp className="w-4 h-4 text-cyan-500" />
              </div>
              <p className="text-xl font-black text-cyan-600 dark:text-cyan-400 mt-1 truncate">
                {formatCurrency(kpi.totalDelivered)}
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-semibold">
                <span>{bn ? 'মোট আদায়' : 'Collected'}</span>
                <Wallet className="w-4 h-4 text-emerald-500" />
              </div>
              <p className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-1 truncate">
                {formatCurrency(kpi.totalCollected)}
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-semibold">
                <span>{bn ? 'বাকি / খরচ' : 'Due / Exp.'}</span>
                <AlertTriangle className="w-4 h-4 text-rose-500" />
              </div>
              <p className="text-lg font-black text-rose-600 dark:text-rose-400 mt-1 truncate">
                {formatCurrency(kpi.totalDue)}
              </p>
              {kpi.totalExpense > 0 && (
                <p className="text-[10px] font-semibold text-amber-600 dark:text-amber-400 truncate">
                  {bn ? 'খরচ:' : 'Exp:'} {formatCurrency(kpi.totalExpense)}
                </p>
              )}
            </div>
          </>
        )}
      </div>

      {/* Sub-Tabs & Filter Bar */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs space-y-4 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {isRestrictedSrDsr ? (
              <>
                <button
                  type="button"
                  onClick={() => setSubTab('my-orders')}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                    subTab === 'my-orders'
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  <ShoppingBag className="w-4 h-4" />
                  {bn ? `আমার অর্ডার ও বিক্রি (${filteredMyOrdersAndSales.length})` : `My Orders & Sales (${filteredMyOrdersAndSales.length})`}
                </button>
                <button
                  type="button"
                  onClick={() => setSubTab('my-customers')}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                    subTab === 'my-customers'
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  <Users className="w-4 h-4" />
                  {bn ? `আমার রুটের কাস্টমার (${filteredMyRouteCustomers.length})` : `Route Customers (${filteredMyRouteCustomers.length})`}
                </button>
                <button
                  type="button"
                  onClick={() => setSubTab('all-history')}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                    subTab === 'all-history'
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  <History className="w-4 h-4" />
                  {bn ? `আমার হিস্টোরি (${filteredHistory.length})` : `My History (${filteredHistory.length})`}
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setSubTab('dispatch-monitor')}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                    subTab === 'dispatch-monitor'
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  <Truck className="w-4 h-4" />
                  {bn ? `আজকের SR-DSR ডিসপ্যাচ (${adminDispatchSummary.totalOrders})` : `SR-DSR Dispatch (${adminDispatchSummary.totalOrders})`}
                </button>
                <button
                  type="button"
                  onClick={() => setSubTab('all-history')}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                    subTab === 'all-history'
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  <History className="w-4 h-4" />
                  {bn ? `সকল হিস্টোরি (${filteredHistory.length})` : `All History (${filteredHistory.length})`}
                </button>
                <button
                  type="button"
                  onClick={() => setSubTab('members')}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                    subTab === 'members'
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  <Users className="w-4 h-4" />
                  {bn ? `SR ও DSR তালিকা (${activeMemberCount})` : `SR & DSR List (${activeMemberCount})`}
                </button>
                <button
                  type="button"
                  onClick={() => setSubTab('resigned-members')}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                    subTab === 'resigned-members'
                      ? 'bg-rose-600 text-white shadow-sm'
                      : 'bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/60'
                  }`}
                >
                  <UserX className="w-4 h-4" />
                  {bn ? `রিজাইন SR ও DSR (${resignedMemberCount})` : `Resigned SR & DSR (${resignedMemberCount})`}
                </button>
                <button
                  type="button"
                  onClick={() => setSubTab('summary')}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                    subTab === 'summary'
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  <BarChart3 className="w-4 h-4" />
                  {bn ? 'সামারি রিপোর্ট' : 'Summary Report'}
                </button>
                <button
                  type="button"
                  onClick={() => setSubTab('reports')}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                    subTab === 'reports'
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  <Printer className="w-4 h-4" />
                  {bn ? 'মাস্টার রিপোর্ট ও প্রিন্ট' : 'Reports & Print'}
                </button>
                <button
                  type="button"
                  onClick={() => setSubTab('routes')}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                    subTab === 'routes'
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  <MapPin className="w-4 h-4" />
                  {bn ? `রুট / টেরিটরি (${savedRoutes.length})` : `Route / Territory (${savedRoutes.length})`}
                </button>
                {canManageUsers && (
                  <button
                    type="button"
                    onClick={() => setSubTab('users-roles')}
                    className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                      subTab === 'users-roles'
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    <ShieldCheck className="w-4 h-4" />
                    {bn ? 'ইউজার ও রোল ম্যানেজমেন্ট' : 'Users & Roles'}
                  </button>
                )}
              </>
            )}
          </div>

          {subTab !== 'users-roles' && subTab !== 'reports' && (
            <button
              type="button"
              onClick={clearFilters}
              className="text-xs font-semibold text-slate-500 hover:text-indigo-600 dark:text-slate-400 cursor-pointer"
            >
              {bn ? 'ফিল্টার রিসেট' : 'Reset Filters'}
            </button>
          )}
        </div>

        {/* Filters */}
        {subTab !== 'users-roles' && subTab !== 'reports' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
          <div className="relative lg:col-span-2">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder={bn ? 'নাম, ফোন, রুট, চালান বা নোট খুঁজুন...' : 'Search name, phone, route, ref, note...'}
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          {!isRestrictedSrDsr && (
            <select
              value={selectedRoleFilter}
              onChange={e => setSelectedRoleFilter(e.target.value as 'ALL' | SrDsrRole)}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-medium text-slate-800 dark:text-slate-200"
            >
              <option value="ALL">{bn ? 'সকল পদবি (SR & DSR)' : 'All Roles'}</option>
              <option value="SR">{bn ? 'শুধু SR' : 'SR Only'}</option>
              <option value="DSR">{bn ? 'শুধু DSR' : 'DSR Only'}</option>
              <option value="SR_DSR">{bn ? 'SR ও DSR উভয়ই' : 'Both SR & DSR'}</option>
            </select>
          )}

          {subTab === 'all-history' ? (
            <>
              {!isRestrictedSrDsr && (
                <select
                  value={selectedMemberFilter}
                  onChange={e => setSelectedMemberFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-medium text-slate-800 dark:text-slate-200"
                >
                  <option value="ALL">{bn ? 'সকল ব্যক্তি' : 'All Members'}</option>
                  {srDsrMembers.map(m => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.role})
                    </option>
                  ))}
                </select>
              )}

              <select
                value={selectedTypeFilter}
                onChange={e => setSelectedTypeFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-medium text-slate-800 dark:text-slate-200"
              >
                <option value="ALL">{bn ? 'সকল ধরন' : 'All Types'}</option>
                <option value="INVOICE">{getTypeLabel('INVOICE')}</option>
                <option value="SALES_ORDER">{getTypeLabel('SALES_ORDER')}</option>
                <option value="ORDER">{getTypeLabel('ORDER')}</option>
                <option value="DELIVERY">{getTypeLabel('DELIVERY')}</option>
                <option value="COLLECTION">{getTypeLabel('COLLECTION')}</option>
                <option value="DUE_COLLECTION">{getTypeLabel('DUE_COLLECTION')}</option>
                <option value="RETURN">{getTypeLabel('RETURN')}</option>
                <option value="VISIT">{getTypeLabel('VISIT')}</option>
                <option value="EXPENSE">{getTypeLabel('EXPENSE')}</option>
                <option value="NOTE">{getTypeLabel('NOTE')}</option>
              </select>

              <select
                value={selectedStatusFilter}
                onChange={e => setSelectedStatusFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-medium text-slate-800 dark:text-slate-200"
              >
                <option value="ALL">{bn ? 'সকল স্ট্যাটাস' : 'All Status'}</option>
                <option value="COMPLETED">{bn ? 'সম্পন্ন' : 'Completed'}</option>
                <option value="PENDING">{bn ? 'চলমান' : 'Pending'}</option>
                <option value="CANCELLED">{bn ? 'বাতিল' : 'Cancelled'}</option>
              </select>
            </>
          ) : subTab === 'my-orders' ? (
            <select
              value={selectedStatusFilter}
              onChange={e => setSelectedStatusFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-medium text-slate-800 dark:text-slate-200"
            >
              <option value="ALL">{bn ? 'সকল স্ট্যাটাস' : 'All Status'}</option>
              <option value="COMPLETED">{bn ? 'সম্পন্ন / পরিশোধিত' : 'Completed / Paid'}</option>
              <option value="PENDING">{bn ? 'চলমান / বাকি' : 'Pending / Due'}</option>
              <option value="CANCELLED">{bn ? 'বাতিল' : 'Cancelled'}</option>
            </select>
          ) : null}

          <select
            value={selectedRouteFilter}
            onChange={e => setSelectedRouteFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-medium text-slate-800 dark:text-slate-200"
          >
            <option value="ALL">{bn ? 'সকল রুট / এরিয়া' : 'All Routes / Territory'}</option>
            {allRouteOptions.map(route => (
              <option key={route} value={route}>{route}</option>
            ))}
          </select>

          <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-2">
            <Calendar className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="date"
              value={dateFrom}
              onChange={e => setDateFrom(e.target.value)}
              className="flex-1 px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm text-slate-800 dark:text-slate-200"
            />
            <span className="text-slate-400 text-xs">→</span>
            <input
              type="date"
              value={dateTo}
              onChange={e => setDateTo(e.target.value)}
              className="flex-1 px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm text-slate-800 dark:text-slate-200"
            />
          </div>
        </div>
        )}
      </div>

      {/* PERSONAL TAB: MY ORDERS & SALES */}
      {subTab === 'my-orders' && isRestrictedSrDsr && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
          {filteredMyOrdersAndSales.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <div className="w-16 h-16 mx-auto rounded-2xl bg-indigo-50 dark:bg-indigo-950/50 flex items-center justify-center">
                <ShoppingBag className="w-8 h-8 text-indigo-500" />
              </div>
              <h3 className="text-base font-bold text-slate-800 dark:text-slate-200">
                {!linkedMember
                  ? (bn ? 'আপনার অ্যাকাউন্টটি কোনো SR/DSR প্রোফাইলের সাথে যুক্ত নয়' : 'No SR/DSR profile linked yet')
                  : (bn ? 'কোনো অর্ডার বা বিক্রির তথ্য পাওয়া যায়নি' : 'No orders or sales found')}
              </h3>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                {!linkedMember
                  ? (bn
                      ? 'আপনার অর্ডার, বিক্রি ও বাকির হিসাব দেখতে এডমিনের সাথে যোগাযোগ করুন।'
                      : 'Contact an Admin to link your SR/DSR profile so your orders appear here.')
                  : (bn
                      ? 'আপনার নামে নেওয়া সকল অর্ডার, বিল ও ডেলিভারি এন্ট্রি এখানে স্বয়ংক্রিয়ভাবে দেখাবে।'
                      : 'All orders, invoices, and delivery entries linked to you will appear here automatically.')}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold">
                  <tr>
                    <th className="px-3.5 py-3">{bn ? 'তারিখ' : 'Date'}</th>
                    <th className="px-3.5 py-3">{bn ? 'অর্ডার / চালান নং' : 'Order / Invoice'}</th>
                    <th className="px-3.5 py-3">{bn ? 'ধরন' : 'Type'}</th>
                    <th className="px-3.5 py-3">{bn ? 'কাস্টমার ও রুট' : 'Customer & Route'}</th>
                    <th className="px-3.5 py-3 text-right">{bn ? 'মোট বিক্রি / অর্ডার' : 'Total Sale'}</th>
                    <th className="px-3.5 py-3 text-right">{bn ? 'আদায়' : 'Paid'}</th>
                    <th className="px-3.5 py-3 text-right">{bn ? 'বাকি' : 'Due'}</th>
                    <th className="px-3.5 py-3 text-center">{bn ? 'স্ট্যাটাস' : 'Status'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredMyOrdersAndSales.map(item => {
                    const kindLabel =
                      item.kind === 'INVOICE'
                        ? (bn ? 'বিক্রি চালান' : 'Sale Invoice')
                        : item.kind === 'ORDER'
                        ? (bn ? 'সেলস অর্ডার' : 'Sales Order')
                        : item.kind === 'MANUAL_ORDER'
                        ? (bn ? 'অর্ডার এন্ট্রি' : 'Order Entry')
                        : (bn ? 'ডেলিভারি' : 'Delivery');
                    const kindBadge =
                      item.kind === 'INVOICE'
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                        : item.kind === 'ORDER' || item.kind === 'MANUAL_ORDER'
                        ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300'
                        : 'bg-cyan-100 text-cyan-700 dark:bg-cyan-900/40 dark:text-cyan-300';
                    const isDone = ['COMPLETED', 'PAID', 'DELIVERED'].includes((item.status || '').toUpperCase());
                    const isCancelled = (item.status || '').toUpperCase() === 'CANCELLED';
                    return (
                      <tr key={item.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="px-3.5 py-3 font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {item.date}
                        </td>
                        <td className="px-3.5 py-3 font-mono font-bold text-slate-900 dark:text-white whitespace-nowrap">
                          {item.referenceNo}
                        </td>
                        <td className="px-3.5 py-3 whitespace-nowrap">
                          <span className={`inline-flex px-2 py-0.5 rounded-lg text-[11px] font-bold ${kindBadge}`}>
                            {kindLabel}
                          </span>
                        </td>
                        <td className="px-3.5 py-3">
                          <p className="font-bold text-slate-900 dark:text-white">{item.customerName}</p>
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                            {item.customerPhone && (
                              <span className="inline-flex items-center gap-0.5">
                                <Phone className="w-3 h-3" /> {item.customerPhone}
                              </span>
                            )}
                            {item.routeArea && (
                              <span className="inline-flex items-center gap-0.5 text-indigo-600 dark:text-indigo-400 font-semibold">
                                <MapPin className="w-3 h-3" /> {item.routeArea}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-3.5 py-3 text-right font-bold text-slate-900 dark:text-white whitespace-nowrap">
                          {formatCurrency(item.totalAmount)}
                        </td>
                        <td className="px-3.5 py-3 text-right font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                          {formatCurrency(item.paidAmount)}
                        </td>
                        <td className="px-3.5 py-3 text-right font-bold text-rose-600 dark:text-rose-400 whitespace-nowrap">
                          {formatCurrency(item.dueAmount)}
                        </td>
                        <td className="px-3.5 py-3 text-center whitespace-nowrap">
                          <span className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold ${
                            isCancelled
                              ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300'
                              : isDone
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                              : 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'
                          }`}>
                            {item.status}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot className="bg-slate-50 dark:bg-slate-800/80 border-t-2 border-slate-200 dark:border-slate-700 font-black">
                  <tr>
                    <td colSpan={4} className="px-3.5 py-3 text-slate-800 dark:text-slate-100">
                      {bn ? `মোট (${myOrdersTotals.count} টি এন্ট্রি)` : `Total (${myOrdersTotals.count} records)`}
                    </td>
                    <td className="px-3.5 py-3 text-right text-blue-700 dark:text-blue-400 whitespace-nowrap">
                      {formatCurrency(myOrdersTotals.sales)}
                    </td>
                    <td className="px-3.5 py-3 text-right text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                      {formatCurrency(myOrdersTotals.paid)}
                    </td>
                    <td className="px-3.5 py-3 text-right text-rose-700 dark:text-rose-400 whitespace-nowrap">
                      {formatCurrency(myOrdersTotals.due)}
                    </td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>
      )}

      {/* PERSONAL TAB: MY ROUTE CUSTOMERS */}
      {subTab === 'my-customers' && isRestrictedSrDsr && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
          {restrictedRoutes.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-50 dark:bg-amber-950/50 flex items-center justify-center">
                <MapPin className="w-8 h-8 text-amber-500" />
              </div>
              <h3 className="text-base font-bold text-slate-800 dark:text-slate-200">
                {bn ? 'আপনার জন্য এখনো কোনো রুট / এরিয়া নির্ধারিত হয়নি' : 'No Route / Territory assigned yet'}
              </h3>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                {bn
                  ? 'আপনার রুটের কাস্টমারদের তালিকা ও বাকি দেখার জন্য অনুগ্রহ করে এডমিনের কাছ থেকে রুট / এরিয়া নির্ধারণ করিয়ে নিন।'
                  : 'Please ask an Admin to assign your Route / Territory so your route customers appear here.'}
              </p>
            </div>
          ) : filteredMyRouteCustomers.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <div className="w-16 h-16 mx-auto rounded-2xl bg-cyan-50 dark:bg-cyan-950/50 flex items-center justify-center">
                <Users className="w-8 h-8 text-cyan-500" />
              </div>
              <h3 className="text-base font-bold text-slate-800 dark:text-slate-200">
                {bn
                  ? `"${restrictedRoutes.join(', ')}" রুটে কোনো কাস্টমার পাওয়া যায়নি`
                  : `No customers found in route "${restrictedRoutes.join(', ')}"`}
              </h3>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                {bn ? 'অন্য কীওয়ার্ড দিয়ে খুঁজুন বা এডমিনের মাধ্যমে এই রুটে কাস্টমার যুক্ত করুন।' : 'Try a different search or ask Admin to add customers to this route.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold">
                  <tr>
                    <th className="px-3.5 py-3">{bn ? 'কাস্টমার' : 'Customer'}</th>
                    <th className="px-3.5 py-3">{bn ? 'মোবাইল ও ঠিকানা' : 'Phone & Address'}</th>
                    <th className="px-3.5 py-3">{bn ? 'রুট / এরিয়া' : 'Route'}</th>
                    <th className="px-3.5 py-3 text-center">{bn ? 'অর্ডার / বিল' : 'Orders / Bills'}</th>
                    <th className="px-3.5 py-3 text-right">{bn ? 'মোট বিক্রি' : 'Total Sales'}</th>
                    <th className="px-3.5 py-3 text-right">{bn ? 'মোট আদায়' : 'Total Paid'}</th>
                    <th className="px-3.5 py-3 text-right">{bn ? 'মোট বাকি' : 'Total Due'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredMyRouteCustomers.map(({ customer, totalSold, totalPaid, totalDue, orderCount, invoiceCount }) => (
                    <tr key={customer.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="px-3.5 py-3">
                        <p className="font-bold text-slate-900 dark:text-white">{customer.name}</p>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {customer.serialNumber && <span className="font-mono">{customer.serialNumber}</span>}
                          {customer.companyName && <span>• {customer.companyName}</span>}
                        </div>
                      </td>
                      <td className="px-3.5 py-3">
                        <a href={`tel:${customer.phone}`} className="inline-flex items-center gap-1 font-semibold text-blue-600 dark:text-blue-400 hover:underline">
                          <Phone className="w-3 h-3" /> {customer.phone}
                        </a>
                        {customer.address && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 max-w-xs truncate" title={customer.address}>
                            {customer.address}
                          </p>
                        )}
                      </td>
                      <td className="px-3.5 py-3 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold border border-indigo-200 dark:border-indigo-800">
                          <MapPin className="w-3 h-3" />
                          {customer.routeArea || '-'}
                        </span>
                      </td>
                      <td className="px-3.5 py-3 text-center whitespace-nowrap font-semibold text-slate-700 dark:text-slate-300">
                        {orderCount} / {invoiceCount}
                      </td>
                      <td className="px-3.5 py-3 text-right font-bold text-blue-600 dark:text-blue-400 whitespace-nowrap">
                        {formatCurrency(totalSold)}
                      </td>
                      <td className="px-3.5 py-3 text-right font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                        {formatCurrency(totalPaid)}
                      </td>
                      <td className={`px-3.5 py-3 text-right font-black whitespace-nowrap ${
                        totalDue > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'
                      }`}>
                        {formatCurrency(totalDue)}
                        {customer.creditLimit && customer.creditLimit > 0 ? (
                          <p className="text-[10px] font-medium text-slate-400">
                            {bn ? 'লিমিট:' : 'Limit:'} {formatCurrency(customer.creditLimit)}
                          </p>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-slate-50 dark:bg-slate-800/80 border-t-2 border-slate-200 dark:border-slate-700 font-black">
                  <tr>
                    <td colSpan={4} className="px-3.5 py-3 text-slate-800 dark:text-slate-100">
                      {bn
                        ? `মোট ${myRouteCustomerTotals.count} জন কাস্টমার (বাকি আছে: ${myRouteCustomerTotals.dueCustomerCount} জন)`
                        : `Total ${myRouteCustomerTotals.count} customers (Due: ${myRouteCustomerTotals.dueCustomerCount})`}
                    </td>
                    <td className="px-3.5 py-3 text-right text-blue-700 dark:text-blue-400 whitespace-nowrap">
                      {formatCurrency(myRouteCustomerTotals.totalSold)}
                    </td>
                    <td className="px-3.5 py-3 text-right text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                      {formatCurrency(myRouteCustomerTotals.totalPaid)}
                    </td>
                    <td className="px-3.5 py-3 text-right text-rose-700 dark:text-rose-400 whitespace-nowrap">
                      {formatCurrency(myRouteCustomerTotals.totalDue)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ADMIN MASTER TAB: TODAY'S SR ORDERS & DSR DISPATCH MONITOR */}
      {subTab === 'dispatch-monitor' && !isRestrictedSrDsr && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Truck className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  <span>{bn ? 'আজকের SR অর্ডার ও DSR ডেলিভারি মনিটর' : "SR Orders & DSR Delivery Master Monitor"}</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                  {bn
                    ? `${dispatchMode === 'ALL_PENDING' ? 'সব তারিখের বাকি' : dispatchDate}: ${adminDispatchSummary.uniqueShops} দোকান · ডেলিভারি সম্পন্ন ${adminDispatchSummary.deliveredShops} · ডেলিভারি বাকি ${adminDispatchSummary.pendingShops}`
                    : `${dispatchMode === 'ALL_PENDING' ? 'All pending' : dispatchDate}: ${adminDispatchSummary.uniqueShops} shops · ${adminDispatchSummary.deliveredShops} delivered · ${adminDispatchSummary.pendingShops} pending`}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-lg text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setDispatchMode('DATE');
                      setDispatchDate(todayStr);
                    }}
                    className={`px-3 py-1 rounded-md font-semibold cursor-pointer ${
                      dispatchMode === 'DATE' && dispatchDate === todayStr
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {bn ? 'আজ' : 'Today'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDispatchMode('ALL_PENDING')}
                    className={`px-3 py-1 rounded-md font-semibold cursor-pointer ${
                      dispatchMode === 'ALL_PENDING'
                        ? 'bg-white dark:bg-slate-900 text-amber-700 dark:text-amber-400 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {bn ? `সব ডেলিভারি বাকি (${adminDispatchSummary.allPendingOrders})` : `All Pending (${adminDispatchSummary.allPendingOrders})`}
                  </button>
                </div>

                {dispatchMode === 'DATE' && (
                  <>
                    <select
                      value={dispatchDeliveryFilter}
                      onChange={e => setDispatchDeliveryFilter(e.target.value as 'ALL' | 'PENDING_DELIVERY' | 'DELIVERED')}
                      className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                    >
                      <option value="ALL">{bn ? 'সকল অবস্থা' : 'All States'}</option>
                      <option value="PENDING_DELIVERY">{bn ? 'ডেলিভারি বাকি' : 'Pending Delivery'}</option>
                      <option value="DELIVERED">{bn ? 'ডেলিভারি সম্পন্ন' : 'Delivered'}</option>
                    </select>
                    <input
                      type="date"
                      value={dispatchDate}
                      onChange={e => setDispatchDate(e.target.value || todayStr)}
                      className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                    />
                  </>
                )}

                <button
                  type="button"
                  onClick={() => openReportCenter('load-sheet', true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{bn ? 'লোড শিট প্রিন্ট' : 'Print Load Sheet'}</span>
                </button>
              </div>
            </div>

            {/* Bulk Assign DSR Master Bar */}
            <div className="px-4 py-2.5 bg-slate-50/70 dark:bg-slate-800/30 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-600 dark:text-slate-300">
                {bn ? 'বাল্ক DSR নির্ধারণ (অনির্ধারিত অর্ডার):' : 'Bulk Assign DSR (unassigned pending orders):'}
              </span>
              <div className="flex items-center gap-2">
                <select
                  value={bulkAssignDsrId}
                  onChange={e => setBulkAssignDsrId(e.target.value)}
                  className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="">{bn ? '-- DSR নির্বাচন করুন --' : '-- Select DSR --'}</option>
                  {dsrSelectableMembers.map(d => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.routeArea || d.code})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleBulkAssignDsr}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-bold hover:opacity-90 cursor-pointer"
                >
                  {bn ? 'সবগুলোতে দিন' : 'Assign All'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800 bg-slate-50 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800">
              <div className="p-4">
                <p className="text-xs text-slate-500 dark:text-slate-400">{bn ? 'অর্ডারকৃত দোকান' : 'Ordered Shops'}</p>
                <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                  {adminDispatchSummary.uniqueShops} ({adminDispatchSummary.totalOrders} {bn ? 'টি' : 'ord'})
                </p>
              </div>
              <div className="p-4">
                <p className="text-xs text-slate-500 dark:text-slate-400">{bn ? 'ডেলিভারি সম্পন্ন' : 'Delivered Shops'}</p>
                <p className="text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
                  {adminDispatchSummary.deliveredShops} · {formatCurrency(adminDispatchSummary.deliveredAmount)}
                </p>
              </div>
              <div className="p-4">
                <p className="text-xs text-slate-500 dark:text-slate-400">{bn ? 'ডেলিভারি বাকি দোকান' : 'Pending Delivery'}</p>
                <p className="text-lg font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400 mt-0.5">
                  {adminDispatchSummary.pendingShops} · {formatCurrency(adminDispatchSummary.pendingAmount)}
                </p>
              </div>
              <div className="p-4">
                <p className="text-xs text-slate-500 dark:text-slate-400">{bn ? 'মোট ব্যাকলগ বাকি' : 'Total Backlog Pending'}</p>
                <p className="text-lg font-bold font-mono tabular-nums text-rose-700 dark:text-rose-400 mt-0.5">
                  {adminDispatchSummary.allPendingShops} · {formatCurrency(adminDispatchSummary.allPendingAmount)}
                </p>
              </div>
            </div>

            {filteredAdminDispatchRows.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
                {bn ? 'নির্বাচিত ফিল্টারে কোনো SR অর্ডার পাওয়া যায়নি।' : 'No SR dispatch orders found for the current filter.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold">
                    <tr>
                      <th className="px-4 py-3">{bn ? 'তারিখ ও নং' : 'Date & Ref'}</th>
                      <th className="px-4 py-3">{bn ? 'দোকান ও রুট' : 'Shop & Route'}</th>
                      <th className="px-4 py-3">{bn ? 'SR' : 'SR'}</th>
                      <th className="px-4 py-3">{bn ? 'DSR নির্ধারণ' : 'Assign DSR'}</th>
                      <th className="px-4 py-3 text-right">{bn ? 'অর্ডার টাকা' : 'Order Amt'}</th>
                      <th className="px-4 py-3 text-right">{bn ? 'দোকানের বাকি' : 'Shop Due'}</th>
                      <th className="px-4 py-3 text-right">{bn ? 'ডেলিভারি অবস্থা' : 'Delivery Status'}</th>
                      <th className="px-4 py-3 text-right">{bn ? 'অ্যাকশন' : 'Action'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredAdminDispatchRows.map(row => (
                      <tr key={row.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3 whitespace-nowrap font-mono tabular-nums">
                          <p className="font-semibold text-slate-900 dark:text-white">{row.referenceNo}</p>
                          <p className="text-xs text-slate-500">{row.date}</p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900 dark:text-white">{row.customerName}</p>
                          <p className="text-xs text-slate-500">{[row.customerPhone, row.routeArea].filter(Boolean).join(' · ') || '—'}</p>
                        </td>
                        <td className="px-4 py-3 text-xs font-medium text-slate-700 dark:text-slate-300">
                          {row.srName || '—'}
                        </td>
                        <td className="px-4 py-3">
                          {row.source === 'SALES_ORDER' && row.deliveryState !== 'DELIVERED' ? (
                            <select
                              value={row.dsrId || ''}
                              onChange={e => {
                                const dsr = srDsrMembers.find(m => m.id === e.target.value);
                                updateSalesOrder(row.sourceId, {
                                  dsrId: dsr?.id || undefined,
                                  dsrName: dsr?.name || undefined,
                                });
                              }}
                              className="px-2 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                            >
                              <option value="">{bn ? '-- DSR অনির্ধারিত --' : '-- Unassigned --'}</option>
                              {dsrSelectableMembers.map(d => (
                                <option key={d.id} value={d.id}>
                                  {d.name} ({d.routeArea || d.code})
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="text-xs text-slate-700 dark:text-slate-300">
                              {row.dsrName || (bn ? 'অনির্ধারিত' : 'Unassigned')}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                          {formatCurrency(row.orderAmount)}
                        </td>
                        <td className={`px-4 py-3 text-right font-mono tabular-nums font-bold whitespace-nowrap ${
                          row.shopTotalDue > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'
                        }`}>
                          {formatCurrency(row.shopTotalDue)}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap text-xs font-semibold">
                          {row.deliveryState === 'DELIVERED' ? (
                            <span className="text-emerald-600 dark:text-emerald-400">
                              {bn ? 'ডেলিভারি সম্পন্ন' : 'Delivered'}
                            </span>
                          ) : (
                            <span className="text-amber-600 dark:text-amber-400">
                              {bn ? 'ডেলিভারি বাকি' : 'Pending Delivery'}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          {row.deliveryState === 'PENDING_DELIVERY' && row.source === 'SALES_ORDER' ? (
                            <button
                              type="button"
                              onClick={() => handleAdminMarkDelivered(row.sourceId, row.paidAmount || 0)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                            >
                              <ClipboardCheck className="w-3.5 h-3.5" />
                              <span>{bn ? 'ডেলিভারি ও সেলস বিল' : 'Deliver & Invoice'}</span>
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 1: ALL HISTORY */}
      {subTab === 'all-history' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
          {filteredHistory.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <div className="w-16 h-16 mx-auto rounded-2xl bg-indigo-50 dark:bg-indigo-950/50 flex items-center justify-center">
                <History className="w-8 h-8 text-indigo-500" />
              </div>
              <h3 className="text-base font-bold text-slate-800 dark:text-slate-200">
                {isRestrictedSrDsr && !linkedMember
                  ? (bn ? 'আপনার অ্যাকাউন্টটি কোনো SR/DSR প্রোফাইলের সাথে যুক্ত নয়' : 'No SR/DSR profile linked yet')
                  : isRestrictedSrDsr
                  ? (bn ? 'আপনার কোনো হিস্টোরি এখনো পাওয়া যায়নি' : 'No personal history found yet')
                  : (bn ? 'এখনও কোনো SR & DSR হিস্টোরি নেই' : 'No SR & DSR history found')}
              </h3>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                {isRestrictedSrDsr && !linkedMember
                  ? (bn
                      ? 'আপনার ব্যক্তিগত হিস্টোরি ড্যাশবোর্ড দেখতে এডমিনের সাথে যোগাযোগ করুন।'
                      : 'Please contact an Admin to link your SR/DSR profile.')
                  : isRestrictedSrDsr
                  ? (bn
                      ? 'আপনার অর্ডার, ডেলিভারি, কালেকশন ও খরচের এন্ট্রিগুলো এখানে দেখানো হবে।'
                      : 'Your orders, deliveries, collections, and expense entries will appear here.')
                  : (bn
                      ? 'নতুন SR/DSR যুক্ত করে প্রতিদিনের অর্ডার, ডেলিভারি, কালেকশন ও খরচের হিস্টোরি সংরক্ষণ করুন। POS বিক্রয় বা সেলস অর্ডারে SR/DSR সিলেক্ট করলে সেটিও এখানে স্বয়ংক্রিয়ভাবে জমা হবে।'
                      : 'Add SR/DSR profiles to record daily orders, deliveries, collections, and expenses. Tagging SR/DSR on POS sales or sales orders automatically adds them here.')}
              </p>
              {canAdd && (!isRestrictedSrDsr || Boolean(linkedMember)) && (
                <div className="flex items-center justify-center gap-2 pt-2">
                  {!isRestrictedSrDsr && (
                    <button
                      type="button"
                      onClick={openAddMemberModal}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs sm:text-sm font-bold cursor-pointer"
                    >
                      <UserPlus className="w-4 h-4" />
                      {bn ? 'নতুন SR / DSR যুক্ত করুন' : 'Add SR / DSR'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openAddHistoryModal(isRestrictedSrDsr && linkedMember ? linkedMember.id : undefined)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    {bn ? 'হিস্টোরি এন্ট্রি যোগ করুন' : 'Add History Entry'}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold">
                  <tr>
                    <th className="px-3.5 py-3">{bn ? 'তারিখ' : 'Date'}</th>
                    <th className="px-3.5 py-3">{bn ? 'SR / DSR' : 'SR / DSR'}</th>
                    <th className="px-3.5 py-3">{bn ? 'ধরন' : 'Type'}</th>
                    <th className="px-3.5 py-3">{bn ? 'রুট / পার্টি' : 'Route / Party'}</th>
                    <th className="px-3.5 py-3">{bn ? 'রেফ / চালান' : 'Ref No'}</th>
                    <th className="px-3.5 py-3 text-right">{bn ? 'অর্ডার' : 'Order'}</th>
                    <th className="px-3.5 py-3 text-right">{bn ? 'ডেলিভারি' : 'Delivered'}</th>
                    <th className="px-3.5 py-3 text-right">{bn ? 'আদায়' : 'Collected'}</th>
                    <th className="px-3.5 py-3 text-right">{bn ? 'বাকি' : 'Due'}</th>
                    <th className="px-3.5 py-3 text-right">{bn ? 'রিটার্ন/খরচ' : 'Ret / Exp'}</th>
                    <th className="px-3.5 py-3 text-center">{bn ? 'স্ট্যাটাস' : 'Status'}</th>
                    <th className="px-3.5 py-3 text-center print:hidden">{bn ? 'অ্যাকশন' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredHistory.map(row => (
                    <tr key={row.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors">
                      <td className="px-3.5 py-3 whitespace-nowrap">
                        <div className="font-semibold text-slate-800 dark:text-slate-200">{row.date}</div>
                        {row.time && <div className="text-[11px] text-slate-400">{row.time}</div>}
                      </td>
                      <td className="px-3.5 py-3">
                        <div className="font-bold text-slate-900 dark:text-white">{row.memberName}</div>
                        <span className={`inline-block mt-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded border ${getRoleBadgeClass(row.memberRole)}`}>
                          {row.memberRole === 'SR_DSR' ? 'SR/DSR' : row.memberRole}
                        </span>
                      </td>
                      <td className="px-3.5 py-3 whitespace-nowrap">
                        <span className={`inline-block px-2 py-0.5 rounded-lg text-[11px] font-bold ${getTypeBadgeClass(row.entryType)}`}>
                          {getTypeLabel(row.entryType)}
                        </span>
                      </td>
                      <td className="px-3.5 py-3">
                        {row.partyName && <div className="font-semibold text-slate-800 dark:text-slate-200">{row.partyName}</div>}
                        {row.routeArea && (
                          <div className="text-[11px] text-slate-500 flex items-center gap-1">
                            <MapPin className="w-3 h-3" />
                            {row.routeArea}
                          </div>
                        )}
                        {!row.partyName && !row.routeArea && <span className="text-slate-400">—</span>}
                      </td>
                      <td className="px-3.5 py-3 whitespace-nowrap font-mono text-xs text-slate-600 dark:text-slate-300">
                        {row.referenceNo || '—'}
                      </td>
                      <td className="px-3.5 py-3 text-right font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                        {row.orderAmount > 0 ? formatCurrency(row.orderAmount) : '—'}
                      </td>
                      <td className="px-3.5 py-3 text-right font-semibold text-cyan-600 dark:text-cyan-400 whitespace-nowrap">
                        {row.deliveredAmount > 0 ? formatCurrency(row.deliveredAmount) : '—'}
                      </td>
                      <td className="px-3.5 py-3 text-right font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                        {row.collectedAmount > 0 ? formatCurrency(row.collectedAmount) : '—'}
                      </td>
                      <td className="px-3.5 py-3 text-right font-semibold text-rose-600 dark:text-rose-400 whitespace-nowrap">
                        {row.dueAmount > 0 ? formatCurrency(row.dueAmount) : '—'}
                      </td>
                      <td className="px-3.5 py-3 text-right whitespace-nowrap">
                        {row.returnAmount > 0 && (
                          <div className="text-rose-500 font-semibold text-[11px]">
                            R: {formatCurrency(row.returnAmount)}
                          </div>
                        )}
                        {row.expenseAmount > 0 && (
                          <div className="text-amber-600 dark:text-amber-400 font-semibold text-[11px]">
                            E: {formatCurrency(row.expenseAmount)}
                          </div>
                        )}
                        {row.returnAmount === 0 && row.expenseAmount === 0 && <span className="text-slate-400">—</span>}
                      </td>
                      <td className="px-3.5 py-3 text-center whitespace-nowrap">
                        {getStatusBadge(row.status)}
                      </td>
                      <td className="px-3.5 py-3 text-center whitespace-nowrap print:hidden">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setDetailRow(row)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 cursor-pointer"
                            title={bn ? 'বিস্তারিত দেখুন' : 'View Details'}
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {row.source === 'MANUAL' && row.rawManual && canEdit && (
                            <button
                              type="button"
                              onClick={() => openEditHistoryModal(row.rawManual!)}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 cursor-pointer"
                              title={bn ? 'সম্পাদনা' : 'Edit'}
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                          )}
                          {row.source === 'MANUAL' && canDelete && (
                            <button
                              type="button"
                              onClick={() =>
                                setDeleteTarget({
                                  kind: 'HISTORY',
                                  id: row.sourceId,
                                  label: `${row.memberName} (${row.date})`,
                                })
                              }
                              className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                              title={bn ? 'মুছে ফেলুন' : 'Delete'}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-slate-50 dark:bg-slate-800/90 border-t-2 border-slate-200 dark:border-slate-700 font-black text-slate-900 dark:text-white">
                  <tr>
                    <td colSpan={5} className="px-3.5 py-3 text-right">
                      {bn ? 'মোট (সর্বমোট হিসাব):' : 'TOTAL:'}
                    </td>
                    <td className="px-3.5 py-3 text-right whitespace-nowrap">{formatCurrency(kpi.totalOrder)}</td>
                    <td className="px-3.5 py-3 text-right whitespace-nowrap text-cyan-600 dark:text-cyan-400">
                      {formatCurrency(kpi.totalDelivered)}
                    </td>
                    <td className="px-3.5 py-3 text-right whitespace-nowrap text-emerald-600 dark:text-emerald-400">
                      {formatCurrency(kpi.totalCollected)}
                    </td>
                    <td className="px-3.5 py-3 text-right whitespace-nowrap text-rose-600 dark:text-rose-400">
                      {formatCurrency(kpi.totalDue)}
                    </td>
                    <td className="px-3.5 py-3 text-right whitespace-nowrap text-amber-600 dark:text-amber-400">
                      {formatCurrency(kpi.totalReturn + kpi.totalExpense)}
                    </td>
                    <td colSpan={2} className="print:hidden"></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 2 & 2B: ACTIVE SR & DSR LIST vs SEPARATE RESIGNED SR & DSR LIST */}
      {(subTab === 'members' || subTab === 'resigned-members') && !isRestrictedSrDsr && (() => {
        const isResignedTab = subTab === 'resigned-members';
        const list = isResignedTab ? resignedFilteredMembers : activeFilteredMembers;
        return (
          <div className="space-y-4">
            <div className={`px-4 py-3 rounded-xl border flex items-center justify-between flex-wrap gap-2 text-xs font-bold ${
              isResignedTab
                ? 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900/60 text-rose-800 dark:text-rose-200'
                : 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/60 text-emerald-800 dark:text-emerald-200'
            }`}>
              <div className="flex items-center gap-2">
                {isResignedTab ? <UserX className="w-4 h-4" /> : <Users className="w-4 h-4" />}
                <span>
                  {isResignedTab
                    ? (bn ? `SR ও DSR রিজাইন / প্রাক্তন তালিকা (${list.length})` : `Resigned SR & DSR List (${list.length})`)
                    : (bn ? `সক্রিয় SR ও DSR তালিকা (${list.length})` : `Active SR & DSR List (${list.length})`)}
                </span>
              </div>
              <span className="text-[11px] font-medium opacity-80">
                {isResignedTab
                  ? (bn ? 'HR & Payroll-এর SR & DSR রিজাইন লিস্টের সাথে সিঙ্ক করা' : 'Synced with HR & Payroll SR & DSR Resigned List')
                  : (bn ? 'সকল সক্রিয় SR ও DSR স্বয়ংক্রিয়ভাবে Active Staff Directory-তে যুক্ত থাকে' : 'All active SR & DSR automatically sync to Active Staff Directory')}
              </span>
            </div>

            {list.length === 0 ? (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center space-y-3">
                {isResignedTab ? <UserX className="w-12 h-12 mx-auto text-rose-300" /> : <Users className="w-12 h-12 mx-auto text-slate-400" />}
                <p className="font-bold text-slate-700 dark:text-slate-300">
                  {isResignedTab
                    ? (bn ? 'কোনো রিজাইনড SR বা DSR নেই' : 'No resigned SR or DSR members')
                    : (bn ? 'কোনো সক্রিয় SR বা DSR যুক্ত করা হয়নি' : 'No active SR or DSR members found')}
                </p>
                {!isResignedTab && canAdd && (
                  <button
                    type="button"
                    onClick={openAddMemberModal}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold cursor-pointer"
                  >
                    <UserPlus className="w-4 h-4" />
                    {bn ? 'প্রথম SR / DSR যুক্ত করুন' : 'Add First SR / DSR'}
                  </button>
                )}
              </div>
            ) : (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden divide-y divide-slate-200 dark:divide-slate-800">
                {list.map((stat, idx) => {
                  const { member } = stat;
                  return (
                    <div
                      key={member.id}
                      className="p-4 sm:px-5 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors flex flex-col xl:flex-row xl:items-center gap-4"
                    >
                      {/* Identity & Contact */}
                      <div className="flex items-start gap-3 min-w-0 xl:w-72 shrink-0">
                        <span className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-mono text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                          {idx + 1}
                        </span>
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-mono text-[11px] font-bold text-slate-500 dark:text-slate-400">
                              {member.code}
                            </span>
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${getRoleBadgeClass(member.role)}`}>
                              {getRoleLabel(member.role)}
                            </span>
                            <span
                              className={`text-[10px] font-bold ${
                                member.status === 'ACTIVE'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              · {member.status === 'ACTIVE' ? (bn ? 'সক্রিয়' : 'Active') : (bn ? 'রিজাইনড' : 'Resigned')}
                            </span>
                          </div>
                          <h3 className="text-base font-black text-slate-900 dark:text-white truncate">
                            {member.name}
                            {member.nameBn && (
                              <span className="ml-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                                ({member.nameBn})
                              </span>
                            )}
                          </h3>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-600 dark:text-slate-400">
                            <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                              <Phone className="w-3 h-3 text-emerald-500" />
                              {member.phone}
                            </span>
                            {member.routeArea && (
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="w-3 h-3 text-rose-500" />
                                {member.routeArea}
                              </span>
                            )}
                            {(member.commissionRate || 0) > 0 && (
                              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                                <Percent className="w-3 h-3 text-indigo-500" />
                                {member.commissionRate}% ({formatCurrency(stat.commission)})
                              </span>
                            )}
                          </div>
                          {isResignedTab && (member.resignedDate || member.resignationReason) && (
                            <div className="text-[11px] text-rose-600 dark:text-rose-400 font-medium pt-0.5">
                              {member.resignedDate ? `${bn ? 'রিজাইন:' : 'Resigned:'} ${member.resignedDate}` : ''}
                              {member.resignedDate && member.resignationReason ? ' · ' : ''}
                              {member.resignationReason || ''}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Performance Stats Row */}
                      <div className="flex-1 min-w-0 space-y-2">
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                          <div className="bg-slate-50 dark:bg-slate-800/60 rounded-xl px-3 py-2">
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">{bn ? 'অর্ডার' : 'Orders'}</div>
                            <div className="font-black font-mono tabular-nums text-slate-900 dark:text-white">{formatCurrency(stat.orderAmt)}</div>
                          </div>
                          <div className="bg-cyan-50/70 dark:bg-cyan-950/30 rounded-xl px-3 py-2">
                            <div className="text-[11px] text-cyan-700 dark:text-cyan-400">{bn ? 'ডেলিভারি' : 'Delivered'}</div>
                            <div className="font-black font-mono tabular-nums text-cyan-700 dark:text-cyan-300">{formatCurrency(stat.deliveredAmt)}</div>
                          </div>
                          <div className="bg-emerald-50/70 dark:bg-emerald-950/30 rounded-xl px-3 py-2">
                            <div className="text-[11px] text-emerald-700 dark:text-emerald-400">{bn ? 'আদায়' : 'Collected'}</div>
                            <div className="font-black font-mono tabular-nums text-emerald-700 dark:text-emerald-300">{formatCurrency(stat.collectedAmt)}</div>
                          </div>
                          <div className="bg-rose-50/70 dark:bg-rose-950/30 rounded-xl px-3 py-2">
                            <div className="text-[11px] text-rose-700 dark:text-rose-400">{bn ? 'বাকি' : 'Due'}</div>
                            <div className="font-black font-mono tabular-nums text-rose-700 dark:text-rose-300">{formatCurrency(stat.dueAmt)}</div>
                          </div>
                        </div>

                        {(member.monthlyTarget || 0) > 0 && !isResignedTab && (
                          <div className="flex items-center gap-3 text-[11px] font-bold">
                            <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1 whitespace-nowrap shrink-0">
                              <Target className="w-3.5 h-3.5 text-indigo-500" />
                              {bn ? 'টার্গেট:' : 'Target:'} {formatCurrency(member.monthlyTarget || 0)}
                            </span>
                            <div className="flex-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                              <div
                                className="h-full bg-gradient-to-r from-indigo-500 to-emerald-500 rounded-full transition-all"
                                style={{ width: `${stat.targetProgress}%` }}
                              />
                            </div>
                            <span className="text-indigo-600 dark:text-indigo-400 font-mono tabular-nums shrink-0">
                              {stat.targetProgress}%
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Actions */}
                      <div className="flex flex-wrap items-center gap-1.5 xl:justify-end shrink-0 print:hidden">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedMemberFilter(member.id);
                            setSubTab('all-history');
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/40 dark:hover:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 text-xs font-bold cursor-pointer whitespace-nowrap"
                        >
                          <History className="w-3.5 h-3.5" />
                          {bn ? `হিস্টোরি (${stat.count})` : `History (${stat.count})`}
                        </button>
                        {!isResignedTab && canAdd && (
                          <button
                            type="button"
                            onClick={() => openAddHistoryModal(member.id)}
                            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            {bn ? 'এন্ট্রি' : 'Log'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setSelectedMemberProfileId(member.id)}
                          className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                          title={bn ? 'প্রোফাইল দেখুন' : 'View Profile'}
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => openEditMemberModal(member)}
                            className="p-2 rounded-xl text-slate-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 cursor-pointer"
                            title={bn ? 'সম্পাদনা' : 'Edit'}
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                        )}
                        {canEdit && !isResignedTab && (
                          <button
                            type="button"
                            onClick={() => {
                              setResignMemberTarget(member);
                              setResignMemberDate(todayStr);
                              setResignMemberReason('');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 text-xs font-bold cursor-pointer whitespace-nowrap"
                            title={bn ? 'রিজাইন লিস্টে পাঠান' : 'Move to Resigned List'}
                          >
                            <UserX className="w-3.5 h-3.5" />
                            <span>{bn ? 'রিজাইন' : 'Resign'}</span>
                          </button>
                        )}
                        {canEdit && isResignedTab && (
                          <button
                            type="button"
                            onClick={() => updateSrDsrMember(member.id, { status: 'ACTIVE', resignedDate: undefined, resignationReason: undefined })}
                            className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-bold cursor-pointer whitespace-nowrap"
                            title={bn ? 'পুনরায় সক্রিয় করুন' : 'Reinstate / Rejoin'}
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>{bn ? 'পুনর্বহাল' : 'Rejoin'}</span>
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteTarget({
                                kind: 'MEMBER',
                                id: member.id,
                                label: `${member.name} (${member.code})`,
                              })
                            }
                            className="p-2 rounded-xl text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                            title={bn ? 'মুছে ফেলুন' : 'Delete'}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* TAB 3: SUMMARY REPORT */}
      {subTab === 'summary' && !isRestrictedSrDsr && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h3 className="font-black text-slate-900 dark:text-white flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-indigo-600" />
              {bn ? 'SR ও DSR ভিত্তিক সামারি রিপোর্ট' : 'SR & DSR Performance Summary'}
            </h3>
            <span className="text-xs font-semibold text-slate-500">
              {filteredMembers.length} {bn ? 'জন' : 'members'}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 font-bold text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="px-3.5 py-3">{bn ? 'কোড / নাম' : 'Code / Name'}</th>
                  <th className="px-3.5 py-3">{bn ? 'পদবি' : 'Role'}</th>
                  <th className="px-3.5 py-3">{bn ? 'রুট / এরিয়া' : 'Route'}</th>
                  <th className="px-3.5 py-3 text-center">{bn ? 'মোট এন্ট্রি' : 'Entries'}</th>
                  <th className="px-3.5 py-3 text-right">{bn ? 'অর্ডার' : 'Orders'}</th>
                  <th className="px-3.5 py-3 text-right">{bn ? 'ডেলিভারি' : 'Delivered'}</th>
                  <th className="px-3.5 py-3 text-right">{bn ? 'আদায়' : 'Collected'}</th>
                  <th className="px-3.5 py-3 text-right">{bn ? 'বাকি' : 'Due'}</th>
                  <th className="px-3.5 py-3 text-right">{bn ? 'রিটার্ন' : 'Return'}</th>
                  <th className="px-3.5 py-3 text-right">{bn ? 'খরচ' : 'Expense'}</th>
                  <th className="px-3.5 py-3 text-right">{bn ? 'কমিশন' : 'Commission'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredMembers.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="px-4 py-8 text-center text-slate-500">
                      {bn ? 'কোনো তথ্য পাওয়া যায়নি' : 'No data available'}
                    </td>
                  </tr>
                ) : (
                  filteredMembers.map(s => (
                    <tr key={s.member.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <td className="px-3.5 py-3">
                        <div className="font-bold text-slate-900 dark:text-white">{s.member.name}</div>
                        <div className="text-[11px] font-mono text-slate-500">{s.member.code} • {s.member.phone}</div>
                      </td>
                      <td className="px-3.5 py-3">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${getRoleBadgeClass(s.member.role)}`}>
                          {s.member.role === 'SR_DSR' ? 'SR/DSR' : s.member.role}
                        </span>
                      </td>
                      <td className="px-3.5 py-3 text-slate-600 dark:text-slate-300">{s.member.routeArea || '—'}</td>
                      <td className="px-3.5 py-3 text-center font-bold">{s.count}</td>
                      <td className="px-3.5 py-3 text-right font-semibold">{formatCurrency(s.orderAmt)}</td>
                      <td className="px-3.5 py-3 text-right font-semibold text-cyan-600 dark:text-cyan-400">{formatCurrency(s.deliveredAmt)}</td>
                      <td className="px-3.5 py-3 text-right font-bold text-emerald-600 dark:text-emerald-400">{formatCurrency(s.collectedAmt)}</td>
                      <td className="px-3.5 py-3 text-right font-semibold text-rose-600 dark:text-rose-400">{formatCurrency(s.dueAmt)}</td>
                      <td className="px-3.5 py-3 text-right text-rose-500">{formatCurrency(s.returnAmt)}</td>
                      <td className="px-3.5 py-3 text-right text-amber-600 dark:text-amber-400">{formatCurrency(s.expenseAmt)}</td>
                      <td className="px-3.5 py-3 text-right font-bold text-indigo-600 dark:text-indigo-400">
                        {formatCurrency(s.commission)}
                        {(s.member.commissionRate || 0) > 0 && (
                          <div className="text-[10px] text-slate-400">{s.member.commissionRate}%</div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {filteredMembers.length > 0 && (
                <tfoot className="bg-slate-50 dark:bg-slate-800 border-t-2 border-slate-200 dark:border-slate-700 font-black">
                  <tr>
                    <td colSpan={3} className="px-3.5 py-3 text-right">{bn ? 'মোট:' : 'TOTAL:'}</td>
                    <td className="px-3.5 py-3 text-center">{filteredMembers.reduce((a, b) => a + b.count, 0)}</td>
                    <td className="px-3.5 py-3 text-right">{formatCurrency(filteredMembers.reduce((a, b) => a + b.orderAmt, 0))}</td>
                    <td className="px-3.5 py-3 text-right text-cyan-600 dark:text-cyan-400">{formatCurrency(filteredMembers.reduce((a, b) => a + b.deliveredAmt, 0))}</td>
                    <td className="px-3.5 py-3 text-right text-emerald-600 dark:text-emerald-400">{formatCurrency(filteredMembers.reduce((a, b) => a + b.collectedAmt, 0))}</td>
                    <td className="px-3.5 py-3 text-right text-rose-600 dark:text-rose-400">{formatCurrency(filteredMembers.reduce((a, b) => a + b.dueAmt, 0))}</td>
                    <td className="px-3.5 py-3 text-right text-rose-500">{formatCurrency(filteredMembers.reduce((a, b) => a + b.returnAmt, 0))}</td>
                    <td className="px-3.5 py-3 text-right text-amber-600 dark:text-amber-400">{formatCurrency(filteredMembers.reduce((a, b) => a + b.expenseAmt, 0))}</td>
                    <td className="px-3.5 py-3 text-right text-indigo-600 dark:text-indigo-400">{formatCurrency(filteredMembers.reduce((a, b) => a + b.commission, 0))}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}

      {/* MASTER REPORTS & PRINT STUDIO */}
      {subTab === 'reports' && !isRestrictedSrDsr && (
        <SrDsrReportsCenter
          language={language}
          companySettings={companySettings}
          currentUser={currentUser}
          srDsrMembers={srDsrMembers}
          srDsrHistory={srDsrHistory}
          salesOrders={salesOrders}
          saleInvoices={saleInvoices}
          parties={parties}
          products={products}
          installmentSchemes={installmentSchemes}
          savedRoutes={savedRoutes}
          formatCurrency={formatCurrency}
          showToast={showToast}
          initialReport={reportInitialKey}
          initialDateFrom={dateFrom}
          initialDateTo={dateTo}
          initialRoute={selectedRouteFilter}
          initialMemberId={selectedMemberFilter}
          autoOpenPrint={reportAutoPrint}
          onAutoPrintHandled={() => setReportAutoPrint(false)}
        />
      )}

      {/* TAB 4: ROUTE / TERRITORY MANAGEMENT */}
      {subTab === 'routes' && !isRestrictedSrDsr && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <MapPin className="w-5 h-5 text-rose-500" />
                  {bn ? 'রুট / টেরিটরি (Route / Territory) ব্যবস্থাপনা' : 'Route / Territory Management'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {bn
                    ? 'নতুন রুট বা এরিয়া যুক্ত করুন এবং প্রয়োজনে মুছে ফেলুন। এখানে যুক্ত করা রুটগুলো SR/DSR প্রোফাইল ও হিস্টোরি ফর্মে ড্রপডাউন হিসেবে দেখাবে।'
                    : 'Add and delete routes or territories. Saved routes appear as dropdown options in SR/DSR profiles, history logs, and filters.'}
                </p>
              </div>
              <span className="text-xs font-bold px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300 self-start sm:self-auto">
                {bn ? `মোট রুট: ${savedRoutes.length}` : `Total Routes: ${savedRoutes.length}`}
              </span>
            </div>

            {canManageRoutes && (
              <form
                onSubmit={e => {
                  e.preventDefault();
                  if (handleAddRoute(newRouteName)) {
                    setNewRouteName('');
                  }
                }}
                className="flex flex-col sm:flex-row gap-2.5"
              >
                <div className="relative flex-1">
                  <MapPin className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={newRouteName}
                    onChange={e => setNewRouteName(e.target.value)}
                    placeholder={bn ? 'নতুন রুট / এরিয়ার নাম লিখুন (যেমন: সদর বাজার, পূর্ব রোড, উত্তর পাড়া)...' : 'Enter new Route / Territory name (e.g., Main Market, East Road)...'}
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold shadow-sm transition-colors cursor-pointer shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  {bn ? 'রুট যুক্ত করুন' : 'Add Route'}
                </button>
              </form>
            )}
          </div>

          {routeStats.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center space-y-2">
              <MapPin className="w-11 h-11 mx-auto text-slate-300 dark:text-slate-600" />
              <p className="font-bold text-slate-700 dark:text-slate-300">
                {bn ? 'এখনও কোনো রুট / টেরিটরি যুক্ত করা হয়নি' : 'No routes / territories added yet'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {bn ? 'উপরের বক্সে নাম লিখে "রুট যুক্ত করুন" বাটনে ক্লিক করুন।' : 'Type a route name above and click "Add Route".'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {routeStats.map(rt => (
                <div
                  key={rt.name}
                  className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs hover:shadow-md transition-shadow space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/40 flex items-center justify-center shrink-0">
                        <MapPin className="w-5 h-5 text-rose-500" />
                      </div>
                      <div className="min-w-0">
                        <h4 className="font-black text-slate-900 dark:text-white truncate">{rt.name}</h4>
                        <p className="text-xs text-slate-500">
                          {bn
                            ? `${rt.memberCount} জন SR/DSR • ${rt.historyCount} টি এন্ট্রি`
                            : `${rt.memberCount} members • ${rt.historyCount} entries`}
                        </p>
                      </div>
                    </div>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() =>
                          setDeleteTarget({
                            kind: 'ROUTE',
                            id: rt.name,
                            label: rt.name,
                          })
                        }
                        className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer shrink-0"
                        title={bn ? 'রুট মুছে ফেলুন' : 'Delete Route'}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-xs pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div className="bg-slate-50 dark:bg-slate-800/60 rounded-xl p-2">
                      <div className="text-[11px] text-slate-500">{bn ? 'অর্ডার' : 'Orders'}</div>
                      <div className="font-bold text-slate-800 dark:text-slate-200 truncate">{formatCurrency(rt.orderAmt)}</div>
                    </div>
                    <div className="bg-emerald-50/70 dark:bg-emerald-950/30 rounded-xl p-2">
                      <div className="text-[11px] text-emerald-700 dark:text-emerald-400">{bn ? 'আদায়' : 'Collected'}</div>
                      <div className="font-bold text-emerald-700 dark:text-emerald-300 truncate">{formatCurrency(rt.collectedAmt)}</div>
                    </div>
                    <div className="bg-rose-50/70 dark:bg-rose-950/30 rounded-xl p-2">
                      <div className="text-[11px] text-rose-700 dark:text-rose-400">{bn ? 'বাকি' : 'Due'}</div>
                      <div className="font-bold text-rose-700 dark:text-rose-300 truncate">{formatCurrency(rt.dueAmt)}</div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setSelectedRouteFilter(rt.name);
                      setSubTab('all-history');
                    }}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/40 dark:hover:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 text-xs font-bold cursor-pointer"
                  >
                    <History className="w-3.5 h-3.5" />
                    {bn ? `এই রুটের হিস্টোরি দেখুন (${rt.historyCount})` : `View Route History (${rt.historyCount})`}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 5: SR & DSR USER MANAGEMENT & ROLES */}
      {subTab === 'users-roles' && canManageUsers && !isRestrictedSrDsr && (
        <SrDsrUserRolesPanel
          allRouteOptions={allRouteOptions}
          savedRoutes={savedRoutes}
          onQuickAddRoute={name => handleAddRoute(name)}
        />
      )}

      {/* ADD / EDIT MEMBER MODAL */}
      {isMemberModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 print:hidden">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800 sticky top-0 bg-white dark:bg-slate-900 z-10">
              <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-indigo-600" />
                {editingMember
                  ? (bn ? 'SR / DSR তথ্য সম্পাদনা' : 'Edit SR / DSR Member')
                  : (bn ? 'নতুন SR / DSR যুক্ত করুন' : 'Add New SR / DSR Member')}
              </h3>
              <button
                type="button"
                onClick={() => setIsMemberModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveMember} className="p-5 space-y-4">
              {employees.length > 0 && !editingMember && (
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    {bn ? 'কর্মচারী তালিকা থেকে নির্বাচন (ঐচ্ছিক)' : 'Link from Employee Directory (Optional)'}
                  </label>
                  <select
                    value={memberForm.employeeId}
                    onChange={e => {
                      const empId = e.target.value;
                      const emp = employees.find(x => x.id === empId);
                      setMemberForm(prev => ({
                        ...prev,
                        employeeId: empId,
                        name: emp ? emp.name : prev.name,
                        phone: emp ? emp.phone : prev.phone,
                        address: emp ? (emp.address || prev.address) : prev.address,
                        nid: emp ? (emp.nid || prev.nid) : prev.nid,
                      }));
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  >
                    <option value="">{bn ? '-- সরাসরি তথ্য লিখুন --' : '-- Enter manually --'}</option>
                    {employees.map(emp => (
                      <option key={emp.id} value={emp.id}>
                        {emp.name} ({emp.designation} - {emp.phone})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    {bn ? 'পদবি *' : 'Role *'}
                  </label>
                  <select
                    value={memberForm.role}
                    onChange={e => setMemberForm(p => ({ ...p, role: e.target.value as SrDsrRole }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-bold"
                  >
                    <option value="SR">{bn ? 'SR (সেলস রিপ্রেজেন্টেটিভ)' : 'SR (Sales Representative)'}</option>
                    <option value="DSR">{bn ? 'DSR (ডেলিভারি সেলস রিপ্রেজেন্টেটিভ)' : 'DSR (Delivery Representative)'}</option>
                    <option value="SR_DSR">{bn ? 'SR ও DSR (উভয়)' : 'SR & DSR (Both)'}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    {bn ? 'কোড আইডি (ঐচ্ছিক)' : 'Code ID (Optional)'}
                  </label>
                  <input
                    type="text"
                    value={memberForm.code}
                    onChange={e => setMemberForm(p => ({ ...p, code: e.target.value }))}
                    placeholder={bn ? 'অটো তৈরি হবে' : 'Auto generated'}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    {bn ? 'নাম (English/বাংলা) *' : 'Full Name *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={memberForm.name}
                    onChange={e => setMemberForm(p => ({ ...p, name: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    {bn ? 'মোবাইল নম্বর *' : 'Phone Number *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={memberForm.phone}
                    onChange={e => setMemberForm(p => ({ ...p, phone: e.target.value }))}
                    placeholder="01XXXXXXXXX"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                      {bn ? 'রুট / টেরিটরি (Route / Territory)' : 'Route / Territory'}
                    </label>
                    {canAdd && (
                      <button
                        type="button"
                        onClick={() => setShowInlineMemberRouteAdd(v => !v)}
                        className="inline-flex items-center gap-0.5 text-[11px] font-bold text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        {showInlineMemberRouteAdd ? (bn ? 'বন্ধ' : 'Close') : (bn ? 'নতুন রুট' : 'Add New')}
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <select
                      value={memberForm.routeArea}
                      onChange={e => setMemberForm(p => ({ ...p, routeArea: e.target.value }))}
                      className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                    >
                      <option value="">{bn ? '-- রুট নির্বাচন করুন --' : '-- Select Route / Territory --'}</option>
                      {allRouteOptions.map(route => (
                        <option key={route} value={route}>{route}</option>
                      ))}
                      {memberForm.routeArea && !allRouteOptions.some(r => r.toLowerCase() === memberForm.routeArea.toLowerCase()) && (
                        <option value={memberForm.routeArea}>{memberForm.routeArea}</option>
                      )}
                    </select>
                    {canDelete && memberForm.routeArea && savedRoutes.includes(memberForm.routeArea) && (
                      <button
                        type="button"
                        onClick={() =>
                          setDeleteTarget({
                            kind: 'ROUTE',
                            id: memberForm.routeArea,
                            label: memberForm.routeArea,
                          })
                        }
                        className="p-2 rounded-xl border border-rose-200 dark:border-rose-900 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer shrink-0"
                        title={bn ? 'নির্বাচিত রুট মুছুন' : 'Delete selected route'}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                  {showInlineMemberRouteAdd && (
                    <div className="flex items-center gap-1.5 mt-1.5">
                      <input
                        type="text"
                        value={inlineMemberRouteText}
                        onChange={e => setInlineMemberRouteText(e.target.value)}
                        onKeyDown={e => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddRoute(inlineMemberRouteText, 'MEMBER');
                          }
                        }}
                        placeholder={bn ? 'নতুন রুটের নাম...' : 'New route name...'}
                        className="flex-1 px-2.5 py-1.5 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-indigo-50/40 dark:bg-indigo-950/30 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => handleAddRoute(inlineMemberRouteText, 'MEMBER')}
                        className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
                      >
                        {bn ? 'যুক্ত' : 'Add'}
                      </button>
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    {bn ? 'যোগদানের তারিখ' : 'Joining Date'}
                  </label>
                  <input
                    type="date"
                    value={memberForm.joiningDate}
                    onChange={e => setMemberForm(p => ({ ...p, joiningDate: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    {bn ? 'কমিশন হার (%)' : 'Commission Rate (%)'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={memberForm.commissionRate}
                    onChange={e => setMemberForm(p => ({ ...p, commissionRate: e.target.value }))}
                    placeholder="0"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    {bn ? `মাসিক টার্গেট (${currency})` : `Monthly Target (${currency})`}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={memberForm.monthlyTarget}
                    onChange={e => setMemberForm(p => ({ ...p, monthlyTarget: e.target.value }))}
                    placeholder="0"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    {bn ? 'স্ট্যাটাস' : 'Status'}
                  </label>
                  <select
                    value={memberForm.status}
                    onChange={e => setMemberForm(p => ({ ...p, status: e.target.value as 'ACTIVE' | 'INACTIVE' }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  >
                    <option value="ACTIVE">{bn ? 'সক্রিয় (Active)' : 'Active'}</option>
                    <option value="INACTIVE">{bn ? 'নিষ্ক্রিয় (Inactive)' : 'Inactive'}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    {bn ? 'ঠিকানা' : 'Address'}
                  </label>
                  <input
                    type="text"
                    value={memberForm.address}
                    onChange={e => setMemberForm(p => ({ ...p, address: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  {bn ? 'নোট / মন্তব্য' : 'Notes'}
                </label>
                <textarea
                  rows={2}
                  value={memberForm.notes}
                  onChange={e => setMemberForm(p => ({ ...p, notes: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsMemberModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-sm font-bold cursor-pointer"
                >
                  {bn ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold cursor-pointer"
                >
                  {editingMember ? (bn ? 'আপডেট করুন' : 'Update') : (bn ? 'সংরক্ষণ করুন' : 'Save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADD / EDIT HISTORY ENTRY MODAL */}
      {isHistoryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 print:hidden">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800 sticky top-0 bg-white dark:bg-slate-900 z-10">
              <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
                <ClipboardList className="w-5 h-5 text-emerald-600" />
                {editingHistory
                  ? (bn ? 'হিস্টোরি এন্ট্রি সম্পাদনা' : 'Edit History Entry')
                  : (bn ? 'নতুন SR & DSR হিস্টোরি এন্ট্রি' : 'New SR & DSR History Entry')}
              </h3>
              <button
                type="button"
                onClick={() => setIsHistoryModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveHistory} className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    {bn ? 'তারিখ *' : 'Date *'}
                  </label>
                  <input
                    type="date"
                    required
                    value={historyForm.date}
                    onChange={e => setHistoryForm(p => ({ ...p, date: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    {bn ? 'সময়' : 'Time'}
                  </label>
                  <input
                    type="time"
                    value={historyForm.time}
                    onChange={e => setHistoryForm(p => ({ ...p, time: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    {bn ? 'স্ট্যাটাস' : 'Status'}
                  </label>
                  <select
                    value={historyForm.status}
                    onChange={e => setHistoryForm(p => ({ ...p, status: e.target.value as SrDsrHistoryStatus }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-bold"
                  >
                    <option value="COMPLETED">{bn ? 'সম্পন্ন (Completed)' : 'Completed'}</option>
                    <option value="PENDING">{bn ? 'চলমান (Pending)' : 'Pending'}</option>
                    <option value="CANCELLED">{bn ? 'বাতিল (Cancelled)' : 'Cancelled'}</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    {bn ? 'SR / DSR নির্বাচন *' : 'Select SR / DSR *'}
                  </label>
                  <select
                    required
                    disabled={isRestrictedSrDsr}
                    value={isRestrictedSrDsr && linkedMember ? linkedMember.id : historyForm.memberId}
                    onChange={e => {
                      if (isRestrictedSrDsr) return;
                      const nextMemberId = e.target.value;
                      const m = srDsrMembers.find(x => x.id === nextMemberId) || null;
                      const nextRoute = getSrAssignedRoute(m);
                      const currentCust = historyForm.partyId
                        ? customers.find(c => c.id === historyForm.partyId)
                        : null;
                      const mismatch = Boolean(
                        nextRoute && currentCust && !canSrTakeOrderForCustomer(m, currentCust)
                      );
                      if (mismatch) {
                        showToast(
                          bn
                            ? `SR "${m?.name}" শুধুমাত্র "${nextRoute}" রুটের কাস্টমারের অর্ডার নিতে পারবেন — কাস্টমার রিসেট করা হয়েছে।`
                            : `SR "${m?.name}" is assigned to "${nextRoute}" — customer selection was cleared.`,
                          'warning'
                        );
                      }
                      setHistoryForm(p => ({
                        ...p,
                        memberId: nextMemberId,
                        routeArea: nextRoute || m?.routeArea || p.routeArea,
                        partyId: mismatch ? '' : p.partyId,
                        partyName: mismatch ? '' : p.partyName,
                      }));
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-bold disabled:opacity-75 disabled:bg-slate-100 dark:disabled:bg-slate-900"
                  >
                    {isRestrictedSrDsr ? (
                      linkedMember ? (
                        <option value={linkedMember.id}>
                          {linkedMember.name} ({linkedMember.role}) - {linkedMember.code}{linkedMember.routeArea ? ` • ${linkedMember.routeArea}` : ''}
                        </option>
                      ) : (
                        <option value="">{bn ? 'প্রোফাইল লিংক করা হয়নি' : 'Profile not linked'}</option>
                      )
                    ) : (
                      <>
                        <option value="">{bn ? '-- নির্বাচন করুন --' : '-- Select --'}</option>
                        {srDsrMembers.map(m => (
                          <option key={m.id} value={m.id}>
                            {m.name} ({m.role}) - {m.code}{m.routeArea ? ` • ${m.routeArea}` : ''}
                          </option>
                        ))}
                      </>
                    )}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    {bn ? 'কার্যক্রমের ধরন *' : 'Activity Type *'}
                  </label>
                  <select
                    value={historyForm.entryType}
                    onChange={e => setHistoryForm(p => ({ ...p, entryType: e.target.value as SrDsrHistoryType }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-bold"
                  >
                    <option value="ORDER">{getTypeLabel('ORDER')}</option>
                    <option value="DELIVERY">{getTypeLabel('DELIVERY')}</option>
                    <option value="COLLECTION">{getTypeLabel('COLLECTION')}</option>
                    <option value="DUE_COLLECTION">{getTypeLabel('DUE_COLLECTION')}</option>
                    <option value="RETURN">{getTypeLabel('RETURN')}</option>
                    <option value="VISIT">{getTypeLabel('VISIT')}</option>
                    <option value="EXPENSE">{getTypeLabel('EXPENSE')}</option>
                    <option value="NOTE">{getTypeLabel('NOTE')}</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    {bn ? 'কাস্টমার / দোকান' : 'Customer / Party'}
                  </label>
                  {(() => {
                    const selectedHistoryMember = srDsrMembers.find(m => m.id === historyForm.memberId) || null;
                    const assignedRoute = getSrAssignedRoute(selectedHistoryMember);
                    const allowedCustomers = assignedRoute
                      ? filterCustomersForSr(customers, selectedHistoryMember)
                      : customers;
                    return (
                      <>
                        <select
                          value={historyForm.partyId}
                          onChange={e => {
                            const c = customers.find(x => x.id === e.target.value);
                            setHistoryForm(p => ({
                              ...p,
                              partyId: e.target.value,
                              partyName: c?.name || p.partyName,
                              routeArea: c?.routeArea || p.routeArea,
                            }));
                          }}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                        >
                          <option value="">{bn ? '-- সরাসরি লিখুন --' : '-- Manual --'}</option>
                          {allowedCustomers.map(c => (
                            <option key={c.id} value={c.id}>
                              {c.name}{c.routeArea ? ` • [${c.routeArea}]` : ''} ({c.phone})
                            </option>
                          ))}
                        </select>
                        {assignedRoute && (
                          <p className="mt-1 text-[10px] font-semibold text-indigo-600 dark:text-indigo-400">
                            {allowedCustomers.length > 0
                              ? (bn ? `রুট ফিল্টার: ${assignedRoute}` : `Route filter: ${assignedRoute}`)
                              : (bn ? `"${assignedRoute}" রুটে কোনো কাস্টমার নেই` : `No customers in "${assignedRoute}"`)}
                          </p>
                        )}
                      </>
                    );
                  })()}
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                      {bn ? 'রুট / টেরিটরি' : 'Route / Area'}
                    </label>
                    {canAdd && (
                      <button
                        type="button"
                        onClick={() => setShowInlineHistoryRouteAdd(v => !v)}
                        className="inline-flex items-center gap-0.5 text-[11px] font-bold text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        {showInlineHistoryRouteAdd ? (bn ? 'বন্ধ' : 'Close') : (bn ? 'নতুন রুট' : 'Add New')}
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <select
                      value={historyForm.routeArea}
                      onChange={e => setHistoryForm(p => ({ ...p, routeArea: e.target.value }))}
                      className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                    >
                      <option value="">{bn ? '-- রুট নির্বাচন --' : '-- Select Route --'}</option>
                      {allRouteOptions.map(route => (
                        <option key={route} value={route}>{route}</option>
                      ))}
                      {historyForm.routeArea && !allRouteOptions.some(r => r.toLowerCase() === historyForm.routeArea.toLowerCase()) && (
                        <option value={historyForm.routeArea}>{historyForm.routeArea}</option>
                      )}
                    </select>
                    {canDelete && historyForm.routeArea && savedRoutes.includes(historyForm.routeArea) && (
                      <button
                        type="button"
                        onClick={() =>
                          setDeleteTarget({
                            kind: 'ROUTE',
                            id: historyForm.routeArea,
                            label: historyForm.routeArea,
                          })
                        }
                        className="p-2 rounded-xl border border-rose-200 dark:border-rose-900 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer shrink-0"
                        title={bn ? 'নির্বাচিত রুট মুছুন' : 'Delete selected route'}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                  {showInlineHistoryRouteAdd && (
                    <div className="flex items-center gap-1.5 mt-1.5">
                      <input
                        type="text"
                        value={inlineHistoryRouteText}
                        onChange={e => setInlineHistoryRouteText(e.target.value)}
                        onKeyDown={e => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddRoute(inlineHistoryRouteText, 'HISTORY');
                          }
                        }}
                        placeholder={bn ? 'নতুন রুটের নাম...' : 'New route name...'}
                        className="flex-1 px-2.5 py-1.5 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-indigo-50/40 dark:bg-indigo-950/30 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => handleAddRoute(inlineHistoryRouteText, 'HISTORY')}
                        className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
                      >
                        {bn ? 'যুক্ত' : 'Add'}
                      </button>
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    {bn ? 'মেমো / চালান নং' : 'Ref / Memo No'}
                  </label>
                  <input
                    type="text"
                    value={historyForm.referenceNo}
                    onChange={e => setHistoryForm(p => ({ ...p, referenceNo: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
              </div>

              {!historyForm.partyId && (
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    {bn ? 'দোকান / পার্টির নাম (যদি তালিকাভুক্ত না হয়)' : 'Party / Shop Name (if unlisted)'}
                  </label>
                  <input
                    type="text"
                    value={historyForm.partyName}
                    onChange={e => setHistoryForm(p => ({ ...p, partyName: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    {bn ? `অর্ডার টাকা (${currency})` : `Order (${currency})`}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={historyForm.orderAmount}
                    onChange={e => setHistoryForm(p => ({ ...p, orderAmount: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-cyan-700 dark:text-cyan-400 mb-1">
                    {bn ? `ডেলিভারি (${currency})` : `Delivered (${currency})`}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={historyForm.deliveredAmount}
                    onChange={e => setHistoryForm(p => ({ ...p, deliveredAmount: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-emerald-700 dark:text-emerald-400 mb-1">
                    {bn ? `ক্যাশ আদায় (${currency})` : `Collected (${currency})`}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={historyForm.collectedAmount}
                    onChange={e => setHistoryForm(p => ({ ...p, collectedAmount: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-rose-700 dark:text-rose-400 mb-1">
                    {bn ? `বাকি (${currency})` : `Due (${currency})`}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={historyForm.dueAmount}
                    onChange={e => setHistoryForm(p => ({ ...p, dueAmount: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-rose-600 dark:text-rose-400 mb-1">
                    {bn ? `রিটার্ন (${currency})` : `Return (${currency})`}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={historyForm.returnAmount}
                    onChange={e => setHistoryForm(p => ({ ...p, returnAmount: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-amber-700 dark:text-amber-400 mb-1">
                    {bn ? `খরচ / TA-DA (${currency})` : `Expense (${currency})`}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={historyForm.expenseAmount}
                    onChange={e => setHistoryForm(p => ({ ...p, expenseAmount: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  {bn ? 'বিস্তারিত বিবরণ / নোট' : 'Details / Notes'}
                </label>
                <textarea
                  rows={2}
                  value={historyForm.notes}
                  onChange={e => setHistoryForm(p => ({ ...p, notes: e.target.value }))}
                  placeholder={bn ? 'অতিরিক্ত তথ্য বা মার্কেট নোট লিখুন...' : 'Additional details or market notes...'}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsHistoryModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-sm font-bold cursor-pointer"
                >
                  {bn ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold cursor-pointer"
                >
                  {editingHistory ? (bn ? 'আপডেট করুন' : 'Update') : (bn ? 'সংরক্ষণ করুন' : 'Save Entry')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DETAIL VIEW MODAL */}
      {detailRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 print:hidden">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="font-black text-slate-900 dark:text-white flex items-center gap-2">
                <FileText className="w-5 h-5 text-indigo-600" />
                {bn ? 'হিস্টোরি বিস্তারিত' : 'History Details'}
              </h3>
              <button type="button" onClick={() => setDetailRow(null)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">{bn ? 'তারিখ:' : 'Date:'}</span>
                <span className="font-bold">{detailRow.date} {detailRow.time || ''}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">{bn ? 'ব্যক্তি:' : 'Member:'}</span>
                <span className="font-bold">{detailRow.memberName} ({detailRow.memberRole})</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">{bn ? 'ধরন:' : 'Type:'}</span>
                <span className={`px-2 py-0.5 rounded-lg text-xs font-bold ${getTypeBadgeClass(detailRow.entryType)}`}>
                  {getTypeLabel(detailRow.entryType)}
                </span>
              </div>
              {detailRow.referenceNo && (
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">{bn ? 'চালান / রেফ:' : 'Ref No:'}</span>
                  <span className="font-mono font-bold">{detailRow.referenceNo}</span>
                </div>
              )}
              {detailRow.partyName && (
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">{bn ? 'কাস্টমার / পার্টি:' : 'Party:'}</span>
                  <span className="font-bold">{detailRow.partyName}</span>
                </div>
              )}
              {detailRow.routeArea && (
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">{bn ? 'রুট / এরিয়া:' : 'Route:'}</span>
                  <span className="font-semibold">{detailRow.routeArea}</span>
                </div>
              )}
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="bg-slate-50 dark:bg-slate-800 rounded-xl p-2.5">
                  <div className="text-[11px] text-slate-500">{bn ? 'অর্ডার' : 'Order'}</div>
                  <div className="font-black">{formatCurrency(detailRow.orderAmount)}</div>
                </div>
                <div className="bg-cyan-50 dark:bg-cyan-950/30 rounded-xl p-2.5">
                  <div className="text-[11px] text-cyan-700">{bn ? 'ডেলিভারি' : 'Delivered'}</div>
                  <div className="font-black text-cyan-700 dark:text-cyan-300">{formatCurrency(detailRow.deliveredAmount)}</div>
                </div>
                <div className="bg-emerald-50 dark:bg-emerald-950/30 rounded-xl p-2.5">
                  <div className="text-[11px] text-emerald-700">{bn ? 'আদায়' : 'Collected'}</div>
                  <div className="font-black text-emerald-700 dark:text-emerald-300">{formatCurrency(detailRow.collectedAmount)}</div>
                </div>
                <div className="bg-rose-50 dark:bg-rose-950/30 rounded-xl p-2.5">
                  <div className="text-[11px] text-rose-700">{bn ? 'বাকি' : 'Due'}</div>
                  <div className="font-black text-rose-700 dark:text-rose-300">{formatCurrency(detailRow.dueAmount)}</div>
                </div>
              </div>
              {detailRow.notes && (
                <div className="bg-slate-50 dark:bg-slate-800/70 rounded-xl p-3 text-xs text-slate-700 dark:text-slate-300">
                  <span className="font-bold block mb-0.5">{bn ? 'নোট:' : 'Notes:'}</span>
                  {detailRow.notes}
                </div>
              )}
              <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                <span className="text-xs text-slate-400">
                  {detailRow.source === 'INVOICE' ? (bn ? 'সূত্র: বিক্রয় চালান' : 'Source: Sale Invoice') : detailRow.source === 'ORDER' ? (bn ? 'সূত্র: সেলস অর্ডার' : 'Source: Sales Order') : (bn ? 'সূত্র: ম্যানুয়াল এন্ট্রি' : 'Source: Manual Entry')}
                </span>
                {getStatusBadge(detailRow.status)}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MEMBER PROFILE QUICK SUMMARY MODAL */}
      {profileMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 print:hidden">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="font-black text-slate-900 dark:text-white">
                {profileMember.member.name} ({profileMember.member.code})
              </h3>
              <button type="button" onClick={() => setSelectedMemberProfileId(null)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-sm">
              <div className="flex items-center gap-2">
                <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${getRoleBadgeClass(profileMember.member.role)}`}>
                  {getRoleLabel(profileMember.member.role)}
                </span>
                <span className="text-slate-500 text-xs">{profileMember.member.phone}</span>
              </div>
              {profileMember.member.routeArea && <p className="text-xs text-slate-600 dark:text-slate-400"><strong>{bn ? 'রুট:' : 'Route:'}</strong> {profileMember.member.routeArea}</p>}
              {profileMember.member.address && <p className="text-xs text-slate-600 dark:text-slate-400"><strong>{bn ? 'ঠিকানা:' : 'Address:'}</strong> {profileMember.member.address}</p>}
              {profileMember.member.joiningDate && <p className="text-xs text-slate-600 dark:text-slate-400"><strong>{bn ? 'যোগদান:' : 'Joined:'}</strong> {profileMember.member.joiningDate}</p>}
              {profileMember.member.notes && <p className="text-xs text-slate-600 dark:text-slate-400"><strong>{bn ? 'নোট:' : 'Notes:'}</strong> {profileMember.member.notes}</p>}
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800"><span>{bn ? 'মোট এন্ট্রি' : 'Entries'}</span><div className="font-black text-base">{profileMember.count}</div></div>
                <div className="p-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/40"><span>{bn ? 'কমিশন' : 'Commission'}</span><div className="font-black text-base text-indigo-600 dark:text-indigo-400">{formatCurrency(profileMember.commission)}</div></div>
                <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40"><span>{bn ? 'আদায়' : 'Collected'}</span><div className="font-black text-base text-emerald-600 dark:text-emerald-400">{formatCurrency(profileMember.collectedAmt)}</div></div>
                <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40"><span>{bn ? 'বাকি' : 'Due'}</span><div className="font-black text-base text-rose-600 dark:text-rose-400">{formatCurrency(profileMember.dueAmt)}</div></div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedMemberFilter(profileMember.member.id);
                    setSubTab('all-history');
                    setSelectedMemberProfileId(null);
                  }}
                  className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer"
                >
                  {bn ? 'সম্পূর্ণ হিস্টোরি দেখুন' : 'View Full History'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DELETE CONFIRM MODAL */}
      {deleteTarget && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 print:hidden">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-sm p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-900/40 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5 text-rose-600" />
              </div>
              <div>
                <h4 className="font-black text-slate-900 dark:text-white">
                  {bn ? 'মুছে ফেলার নিশ্চিতকরণ' : 'Confirm Delete'}
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                  {bn
                    ? `আপনি কি নিশ্চিতভাবে "${deleteTarget.label}" মুছে ফেলতে চান?`
                    : `Are you sure you want to delete "${deleteTarget.label}"?`}
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-xs font-bold cursor-pointer"
              >
                {bn ? 'বাতিল' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
              >
                {bn ? 'হ্যাঁ, মুছে ফেলুন' : 'Yes, Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* RESIGN SR / DSR CONFIRMATION MODAL */}
      {resignMemberTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 w-full max-w-md shadow-2xl p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <UserX className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  {bn ? 'SR / DSR রিজাইন নিশ্চিত করুন' : 'Confirm SR / DSR Resignation'}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                  {bn
                    ? `"${resignMemberTarget.name}" (${resignMemberTarget.code})-কে SR & DSR এবং HR উভয়ের রিজাইন লিস্টে পাঠানো হবে।`
                    : `"${resignMemberTarget.name}" (${resignMemberTarget.code}) will be moved to the Resigned SR & DSR list in both modules.`}
                </p>
              </div>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  {bn ? 'রিজাইনের তারিখ' : 'Resignation Date'}
                </label>
                <input
                  type="date"
                  value={resignMemberDate}
                  onChange={e => setResignMemberDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  {bn ? 'কারণ / নোট' : 'Reason / Notes'}
                </label>
                <input
                  type="text"
                  value={resignMemberReason}
                  onChange={e => setResignMemberReason(e.target.value)}
                  placeholder={bn ? 'যেমন: ব্যক্তিগত কারণ' : 'e.g. Personal reason'}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResignMemberTarget(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-xs font-bold cursor-pointer"
              >
                {bn ? 'বাতিল' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => {
                  updateSrDsrMember(resignMemberTarget.id, {
                    status: 'INACTIVE',
                    resignedDate: resignMemberDate || todayStr,
                    resignationReason: resignMemberReason.trim() || (bn ? 'ব্যক্তিগত কারণ' : 'Personal reason'),
                  });
                  setResignMemberTarget(null);
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
              >
                {bn ? 'রিজাইন লিস্টে পাঠান' : 'Move to Resigned'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
