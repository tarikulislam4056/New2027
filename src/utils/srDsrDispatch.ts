import {
  InstallmentScheme,
  Party,
  SaleInvoice,
  SalesOrder,
  SrDsrHistoryEntry,
  SrDsrMember,
} from '../types';
import { getCustomerTotalDue } from './dueHelpers';
import { isRouteMatch } from './routeHelpers';

export type DispatchDeliveryState = 'DELIVERED' | 'PENDING_DELIVERY' | 'CANCELLED';

export interface DispatchRow {
  id: string;
  source: 'SALES_ORDER' | 'INVOICE' | 'HISTORY_ORDER';
  sourceId: string;
  referenceNo: string;
  date: string;
  deliveryDate?: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerAddress?: string;
  routeArea: string;
  srId?: string;
  srName?: string;
  dsrId?: string;
  dsrName?: string;
  itemsSummary?: string;
  itemCount: number;
  orderAmount: number;
  paidAmount: number;
  orderDueAmount: number;
  shopTotalDue: number;
  deliveryState: DispatchDeliveryState;
  rawStatus: string;
  convertedInvoiceNo?: string;
  notes?: string;
}

export interface DispatchSummary {
  totalOrders: number;
  uniqueShops: number;
  totalOrderAmount: number;
  deliveredOrders: number;
  deliveredShops: number;
  deliveredAmount: number;
  pendingOrders: number;
  pendingShops: number;
  pendingAmount: number;
  allPendingOrders: number;
  allPendingShops: number;
  allPendingAmount: number;
}

export const getShopKey = (customerId?: string, customerName?: string, customerPhone?: string): string => {
  if (customerId && customerId !== 'walk-in') return `id:${customerId}`;
  const cleanPhone = (customerPhone || '').trim();
  const cleanName = (customerName || '').trim().toLowerCase();
  return `shop:${cleanName}:${cleanPhone}`;
};

export const countUniqueShops = (rows: DispatchRow[]): number => {
  const keys = new Set<string>();
  rows.forEach(r => keys.add(getShopKey(r.customerId, r.customerName, r.customerPhone)));
  return keys.size;
};

interface BuildDispatchParams {
  salesOrders: SalesOrder[];
  saleInvoices: SaleInvoice[];
  srDsrHistory: SrDsrHistoryEntry[];
  srDsrMembers: SrDsrMember[];
  customers: Party[];
  installmentSchemes: InstallmentScheme[];
}

export const buildDispatchRows = ({
  salesOrders,
  saleInvoices,
  srDsrHistory,
  srDsrMembers,
  customers,
  installmentSchemes,
}: BuildDispatchParams): DispatchRow[] => {
  const customerMap = new Map<string, Party>();
  customers.forEach(c => {
    if (c.type === 'CUSTOMER') customerMap.set(c.id, c);
  });

  const memberMap = new Map<string, SrDsrMember>();
  srDsrMembers.forEach(m => memberMap.set(m.id, m));

  const invoiceMap = new Map<string, SaleInvoice>();
  saleInvoices.forEach(inv => invoiceMap.set(inv.id, inv));

  const convertedInvoiceIds = new Set<string>();
  const salesOrderNumberSet = new Set<string>();
  salesOrders.forEach(ord => {
    if (ord.convertedSaleInvoiceId) convertedInvoiceIds.add(ord.convertedSaleInvoiceId);
    if (ord.orderNumber) salesOrderNumberSet.add(ord.orderNumber.trim().toLowerCase());
  });

  // Match manual DELIVERY entries so manual ORDER logs reflect DSR delivery completion
  const completedDeliveries = srDsrHistory.filter(
    h => h.entryType === 'DELIVERY' && h.status === 'COMPLETED'
  );

  const resolveCustomer = (customerId?: string, customerName?: string, customerPhone?: string): Party | undefined => {
    if (customerId && customerMap.has(customerId)) return customerMap.get(customerId);
    const phoneTrim = (customerPhone || '').trim();
    const nameLower = (customerName || '').trim().toLowerCase();
    return customers.find(
      c =>
        c.type === 'CUSTOMER' &&
        ((phoneTrim && c.phone && c.phone.trim() === phoneTrim) ||
          (nameLower && c.name.trim().toLowerCase() === nameLower))
    );
  };

  const rows: DispatchRow[] = [];

  // 1. All Sales Orders (including CONVERTED_TO_SALE, correlated with linked invoice)
  salesOrders.forEach(order => {
    const linkedInv = order.convertedSaleInvoiceId
      ? invoiceMap.get(order.convertedSaleInvoiceId)
      : undefined;
    const customer = resolveCustomer(order.customerId, order.customerName, order.customerPhone);
    const srMember = order.srId ? memberMap.get(order.srId) : undefined;
    const effectiveDsrId = linkedInv?.dsrId || order.dsrId;
    const dsrMember = effectiveDsrId ? memberMap.get(effectiveDsrId) : undefined;

    const srName = srMember?.name || order.srName || undefined;
    const dsrName = linkedInv?.dsrName || dsrMember?.name || order.dsrName || undefined;
    const routeArea = customer?.routeArea || srMember?.routeArea || dsrMember?.routeArea || '';

    // Include any order that has SR, DSR, or belongs to a routed customer
    if (!order.srId && !order.srName && !effectiveDsrId && !dsrName && !routeArea) {
      return;
    }

    const orderAmount = Number(order.grandTotal) || 0;
    const paidAmount = linkedInv
      ? Number(linkedInv.paidAmount) || 0
      : Number(order.paidAmount) || 0;
    const orderDueAmount = linkedInv
      ? linkedInv.dueAmount !== undefined
        ? Number(linkedInv.dueAmount)
        : Math.max(0, orderAmount - paidAmount)
      : Math.max(0, orderAmount - paidAmount);

    const shopTotalDue = customer
      ? getCustomerTotalDue(customer, installmentSchemes)
      : orderDueAmount;

    let deliveryState: DispatchDeliveryState = 'PENDING_DELIVERY';
    if (order.status === 'CANCELLED') {
      deliveryState = 'CANCELLED';
    } else if (order.status === 'DELIVERED' || order.status === 'CONVERTED_TO_SALE') {
      deliveryState = 'DELIVERED';
    }

    const itemCount = Array.isArray(order.items) ? order.items.length : 0;
    const itemsSummary = Array.isArray(order.items) && order.items.length > 0
      ? order.items.slice(0, 2).map(i => `${i.name} ×${i.quantity}`).join(', ') +
        (order.items.length > 2 ? ` +${order.items.length - 2}` : '')
      : undefined;

    rows.push({
      id: `dispatch-ord-${order.id}`,
      source: 'SALES_ORDER',
      sourceId: order.id,
      referenceNo: order.orderNumber,
      date: order.date,
      deliveryDate: linkedInv?.date || order.deliveryDate,
      customerId: customer?.id || order.customerId,
      customerName: customer?.name || order.customerName,
      customerPhone: customer?.phone || order.customerPhone || '',
      customerAddress: customer?.address || order.customerAddress,
      routeArea,
      srId: order.srId,
      srName,
      dsrId: effectiveDsrId,
      dsrName,
      itemsSummary,
      itemCount,
      orderAmount,
      paidAmount,
      orderDueAmount,
      shopTotalDue,
      deliveryState,
      rawStatus: order.status,
      convertedInvoiceNo: linkedInv?.invoiceNumber,
      notes: order.notes,
    });
  });

  // 2. Direct Sale Invoices with SR/DSR (not already converted from a SalesOrder)
  saleInvoices.forEach(inv => {
    if (convertedInvoiceIds.has(inv.id)) return;
    if (!inv.srId && !inv.srName && !inv.dsrId && !inv.dsrName) return;

    const customer = resolveCustomer(inv.customerId, inv.customerName, inv.customerPhone);
    const srMember = inv.srId ? memberMap.get(inv.srId) : undefined;
    const dsrMember = inv.dsrId ? memberMap.get(inv.dsrId) : undefined;
    const orderAmount = Number(inv.grandTotal) || 0;
    const paidAmount = Number(inv.paidAmount) || 0;
    const orderDueAmount = inv.dueAmount !== undefined
      ? Number(inv.dueAmount)
      : Math.max(0, orderAmount - paidAmount);
    const shopTotalDue = customer
      ? getCustomerTotalDue(customer, installmentSchemes)
      : orderDueAmount;

    const itemCount = Array.isArray(inv.items) ? inv.items.length : 0;
    const itemsSummary = Array.isArray(inv.items) && inv.items.length > 0
      ? inv.items.slice(0, 2).map(i => `${i.name} ×${i.quantity}`).join(', ') +
        (inv.items.length > 2 ? ` +${inv.items.length - 2}` : '')
      : undefined;

    rows.push({
      id: `dispatch-inv-${inv.id}`,
      source: 'INVOICE',
      sourceId: inv.id,
      referenceNo: inv.invoiceNumber,
      date: inv.date,
      deliveryDate: inv.date,
      customerId: customer?.id || inv.customerId,
      customerName: customer?.name || inv.customerName,
      customerPhone: customer?.phone || inv.customerPhone || '',
      customerAddress: customer?.address || inv.customerAddress,
      routeArea: customer?.routeArea || srMember?.routeArea || dsrMember?.routeArea || '',
      srId: inv.srId,
      srName: srMember?.name || inv.srName,
      dsrId: inv.dsrId,
      dsrName: dsrMember?.name || inv.dsrName,
      itemsSummary,
      itemCount,
      orderAmount,
      paidAmount,
      orderDueAmount,
      shopTotalDue,
      deliveryState: 'DELIVERED',
      rawStatus: inv.status || 'PAID',
      convertedInvoiceNo: inv.invoiceNumber,
      notes: inv.notes,
    });
  });

  // 3. Manual SR/DSR ORDER history logs not matching an existing SalesOrder
  srDsrHistory.forEach(entry => {
    if (entry.entryType !== 'ORDER') return;
    if (entry.referenceNo && salesOrderNumberSet.has(entry.referenceNo.trim().toLowerCase())) {
      return;
    }

    const customer = resolveCustomer(entry.partyId, entry.partyName);
    const srMember = memberMap.get(entry.memberId);
    const deliveryMatch = completedDeliveries.find(d => {
      if (entry.referenceNo && d.referenceNo && entry.referenceNo.trim().toLowerCase() === d.referenceNo.trim().toLowerCase()) {
        return true;
      }
      if (entry.partyId && d.partyId && entry.partyId === d.partyId && d.date === entry.date) {
        return true;
      }
      return false;
    });

    const dsrMember = deliveryMatch ? memberMap.get(deliveryMatch.memberId) : undefined;
    const orderAmount = Number(entry.orderAmount) || Number(entry.deliveredAmount) || 0;
    const paidAmount = Number(entry.collectedAmount) || Number(deliveryMatch?.collectedAmount) || 0;
    const orderDueAmount = entry.dueAmount !== undefined
      ? Number(entry.dueAmount)
      : Math.max(0, orderAmount - paidAmount);
    const shopTotalDue = customer
      ? getCustomerTotalDue(customer, installmentSchemes)
      : orderDueAmount;

    let deliveryState: DispatchDeliveryState = 'PENDING_DELIVERY';
    if (entry.status === 'CANCELLED') {
      deliveryState = 'CANCELLED';
    } else if (entry.status === 'COMPLETED' || Boolean(deliveryMatch)) {
      deliveryState = 'DELIVERED';
    }

    rows.push({
      id: `dispatch-hist-${entry.id}`,
      source: 'HISTORY_ORDER',
      sourceId: entry.id,
      referenceNo: entry.referenceNo || `ORD-${entry.id.slice(-4)}`,
      date: entry.date,
      deliveryDate: deliveryMatch?.date,
      customerId: customer?.id || entry.partyId || '',
      customerName: customer?.name || entry.partyName || 'Customer',
      customerPhone: customer?.phone || '',
      customerAddress: customer?.address,
      routeArea: entry.routeArea || customer?.routeArea || srMember?.routeArea || '',
      srId: entry.memberId,
      srName: srMember?.name || entry.memberName,
      dsrId: deliveryMatch?.memberId,
      dsrName: dsrMember?.name || deliveryMatch?.memberName,
      itemCount: 0,
      orderAmount,
      paidAmount,
      orderDueAmount,
      shopTotalDue,
      deliveryState,
      rawStatus: deliveryState === 'DELIVERED' ? 'DELIVERED' : entry.status,
      notes: entry.notes,
    });
  });

  rows.sort((a, b) => {
    const dateCmp = (b.date || '').localeCompare(a.date || '');
    if (dateCmp !== 0) return dateCmp;
    return (b.referenceNo || '').localeCompare(a.referenceNo || '');
  });

  return rows;
};

export const filterDispatchRowsForMember = (
  rows: DispatchRow[],
  member: SrDsrMember | null | undefined,
  restrictedRoutes: string[]
): DispatchRow[] => {
  if (!member) return [];
  const memberId = member.id;
  const role = member.role;

  return rows.filter(row => {
    if (role === 'SR') {
      return row.srId === memberId;
    }
    if (role === 'DSR') {
      return row.dsrId === memberId;
    }
    // SR_DSR (combined dual role): can see both own SR orders and own DSR deliveries
    if (row.srId === memberId || row.dsrId === memberId) return true;
    return false;
  });
};

export const summarizeDispatchRows = (
  rows: DispatchRow[],
  targetDate?: string
): DispatchSummary => {
  const activeRows = rows.filter(r => r.deliveryState !== 'CANCELLED');
  const dateRows = targetDate ? activeRows.filter(r => r.date === targetDate) : activeRows;

  const deliveredRows = dateRows.filter(r => r.deliveryState === 'DELIVERED');
  const pendingRows = dateRows.filter(r => r.deliveryState === 'PENDING_DELIVERY');
  const allPendingRows = activeRows.filter(r => r.deliveryState === 'PENDING_DELIVERY');

  return {
    totalOrders: dateRows.length,
    uniqueShops: countUniqueShops(dateRows),
    totalOrderAmount: dateRows.reduce((s, r) => s + r.orderAmount, 0),
    deliveredOrders: deliveredRows.length,
    deliveredShops: countUniqueShops(deliveredRows),
    deliveredAmount: deliveredRows.reduce((s, r) => s + r.orderAmount, 0),
    pendingOrders: pendingRows.length,
    pendingShops: countUniqueShops(pendingRows),
    pendingAmount: pendingRows.reduce((s, r) => s + r.orderAmount, 0),
    allPendingOrders: allPendingRows.length,
    allPendingShops: countUniqueShops(allPendingRows),
    allPendingAmount: allPendingRows.reduce((s, r) => s + r.orderAmount, 0),
  };
};
