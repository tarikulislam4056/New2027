import { Party, SrDsrMember, UserAccount } from '../types';
import { isSrDsrRestrictedUser } from './permissions';

export function normalizeRoute(route?: string | null): string {
  return (route || '').trim().toLowerCase();
}

export function isRouteMatch(routeA?: string | null, routeB?: string | null): boolean {
  const a = normalizeRoute(routeA);
  const b = normalizeRoute(routeB);
  return Boolean(a && b && a === b);
}

export function getSrAssignedRoute(member?: SrDsrMember | null): string {
  if (!member) return '';
  if (member.role !== 'SR' && member.role !== 'SR_DSR') return '';
  return (member.routeArea || '').trim();
}

export function canSrTakeOrderForCustomer(
  member?: SrDsrMember | null,
  customer?: Pick<Party, 'routeArea'> | null
): boolean {
  const assignedRoute = getSrAssignedRoute(member);
  if (!assignedRoute) return true;
  if (!customer) return false;
  return isRouteMatch(assignedRoute, customer.routeArea);
}

export function filterCustomersForSr(
  customers: Party[],
  member?: SrDsrMember | null
): Party[] {
  if (!member) return customers;
  const memberId = member.id;
  const assignedRoute = getSrAssignedRoute(member);

  return customers.filter(c => {
    // Customers created by an SR/DSR member are strictly visible only to that owning member
    if (c.srId) return c.srId === memberId;
    // Shared/admin-created customers follow route matching if route is assigned
    if (assignedRoute) return isRouteMatch(c.routeArea, assignedRoute);
    return true;
  });
}

/**
 * Determine whether a restricted SR/DSR member can see a given customer.
 * - If customer has `srId`, ONLY the owning member (`customer.srId === member.id`) can see it.
 * - Otherwise (shared/admin-added customers), require a match against `allowedRoutes` (fail-closed when empty).
 */
export function isCustomerVisibleToMember(
  customer: Pick<Party, 'routeArea' | 'srId'> | null | undefined,
  member: Pick<SrDsrMember, 'id'> | null | undefined,
  allowedRoutes: string[]
): boolean {
  if (!customer) return false;
  if (customer.srId) {
    return Boolean(member && customer.srId === member.id);
  }
  if (!allowedRoutes || allowedRoutes.length === 0) return false;
  return allowedRoutes.some(r => isRouteMatch(r, customer.routeArea));
}

/**
 * Resolve the linked SR/DSR member for a logged-in UserAccount (explicit link only).
 */
export function getLinkedSrDsrMember(
  user: UserAccount | null | undefined,
  srDsrMembers: SrDsrMember[]
): SrDsrMember | null {
  if (!user || !user.linkedSrDsrId) return null;
  return srDsrMembers.find(m => m.id === user.linkedSrDsrId) || null;
}

/**
 * Returns allowed route list for a restricted SR/DSR user.
 * Empty array means "no route restriction" (e.g., Admin/Manager or unassigned route).
 */
export function getRestrictedRoutesForUser(
  user: UserAccount | null | undefined,
  srDsrMembers: SrDsrMember[]
): string[] {
  if (!user || !isSrDsrRestrictedUser(user)) return [];
  const routes: string[] = [];
  const add = (r?: string | null) => {
    const t = (r || '').trim();
    if (!t) return;
    if (!routes.some(x => x.toLowerCase() === t.toLowerCase())) {
      routes.push(t);
    }
  };
  if (Array.isArray(user.assignedRoutes)) {
    user.assignedRoutes.forEach(add);
  }
  const linked = getLinkedSrDsrMember(user, srDsrMembers);
  if (linked?.routeArea) {
    add(linked.routeArea);
  }
  return routes;
}

export function isCustomerInRoutes(
  customer: Pick<Party, 'routeArea'> | null | undefined,
  allowedRoutes: string[]
): boolean {
  if (!allowedRoutes || allowedRoutes.length === 0) return true;
  if (!customer) return false;
  return allowedRoutes.some(r => isRouteMatch(r, customer.routeArea));
}
