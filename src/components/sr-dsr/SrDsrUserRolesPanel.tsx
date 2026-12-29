import React, { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { SrDsrMember, SrDsrRole, UserAccount, UserRole } from '../../types';
import {
  ROLE_PRESET_PERMISSIONS,
  ROLE_PRESET_SUB_PERMISSIONS,
  canUserManageSrDsrUsers,
  getRoleDisplayLabel,
  isSrDsrRole,
} from '../../utils/permissions';
import {
  ShieldCheck,
  UserPlus,
  Users,
  Search,
  Check,
  X,
  Edit2,
  Trash2,
  KeyRound,
  LogIn,
  Lock,
  MapPin,
  Download,
  Printer,
  Link2,
  UserX,
  UserCheck,
  RefreshCw,
  AlertTriangle,
  Sliders,
  Plus,
  Eye,
  EyeOff,
} from 'lucide-react';

interface SrDsrUserRolesPanelProps {
  allRouteOptions: string[];
  savedRoutes: string[];
  onQuickAddRoute: (routeName: string) => boolean;
}

type PanelView = 'users' | 'roles' | 'unlinked';

const SR_DSR_MASTER_PERMS: { id: string; labelBn: string; labelEn: string; descBn: string; descEn: string; isModule?: boolean }[] = [
  {
    id: 'SALES_ORDER_ACCESS',
    labelBn: 'সেলস অর্ডার (Sales Order)',
    labelEn: 'Sales Order',
    descBn: 'নিজের রুটের কাস্টমারের অর্ডার নেওয়া ও দেখা',
    descEn: 'Create & view sales orders in assigned route',
    isModule: true,
  },
  {
    id: 'POS_ACCESS',
    labelBn: 'POS বিক্রয় / ইনভয়েস',
    labelEn: 'POS Sales',
    descBn: 'রুটভিত্তিক কাস্টমারের ইনভয়েস তৈরি করা',
    descEn: 'Create invoices for assigned route customers',
    isModule: true,
  },
  {
    id: 'PARTIES_LEDGER',
    labelBn: 'কাস্টমার ও বকেয়া খতিয়ান',
    labelEn: 'Customers & Due Ledger',
    descBn: 'রুটভিত্তিক কাস্টমার তালিকা ও বকেয়া দেখা',
    descEn: 'View route customers and due balances',
    isModule: true,
  },
  {
    id: 'SR_DSR',
    labelBn: 'SR & DSR মডিউল এক্সেস',
    labelEn: 'SR & DSR Module',
    descBn: 'নিজস্ব হিস্টোরি ও পারফরম্যান্স দেখা',
    descEn: 'View own history & performance',
    isModule: true,
  },
  {
    id: 'SR_DSR_ADD',
    labelBn: 'হিস্টোরি / কালেকশন এন্ট্রি',
    labelEn: 'Add Activity / Collection',
    descBn: 'ভিজিট, কালেকশন, ডেলিভারি এন্ট্রি যোগ করা',
    descEn: 'Log visits, collections, and deliveries',
  },
  {
    id: 'SR_DSR_EDIT',
    labelBn: 'এডিট পারমিশন',
    labelEn: 'Edit Records',
    descBn: 'নিজের রেকর্ড সম্পাদনা করার অনুমতি',
    descEn: 'Edit SR/DSR records',
  },
  {
    id: 'SR_DSR_DELETE',
    labelBn: 'ডিলিট পারমিশন',
    labelEn: 'Delete Records',
    descBn: 'রেকর্ড মুছে ফেলার অনুমতি',
    descEn: 'Delete SR/DSR records',
  },
  {
    id: 'SR_DSR_VIEW_ALL',
    labelBn: 'সকল SR/DSR ডেটা দেখা',
    labelEn: 'View All SR/DSR Data',
    descBn: 'সব রুট ও সব SR/DSR এর ডেটা দেখার অনুমতি',
    descEn: 'Bypass single-SR scope to view all data',
  },
  {
    id: 'SR_DSR_MANAGE_ROUTES',
    labelBn: 'রুট / টেরিটরি ম্যানেজমেন্ট',
    labelEn: 'Manage Routes',
    descBn: 'নতুন রুট যুক্ত ও মুছে ফেলার অনুমতি',
    descEn: 'Add and delete routes / territories',
  },
  {
    id: 'SR_DSR_APPROVE_COLLECTION',
    labelBn: 'কালেকশন অনুমোদন',
    labelEn: 'Approve Collections',
    descBn: 'কালেকশন ও সমন্বয় অনুমোদন করার ক্ষমতা',
    descEn: 'Approve submitted collections',
  },
  {
    id: 'SR_DSR_EXPORT',
    labelBn: 'রিপোর্ট এক্সপোর্ট ও প্রিন্ট',
    labelEn: 'Export & Print Reports',
    descBn: 'CSV ও প্রিন্ট রিপোর্ট নেওয়ার অনুমতি',
    descEn: 'Export CSV and print reports',
  },
  {
    id: 'SR_DSR_MANAGE_USERS',
    labelBn: 'SR/DSR ইউজার ও রোল কন্ট্রোল',
    labelEn: 'Manage SR/DSR Users',
    descBn: 'ইউজার তৈরি, পাসওয়ার্ড ও রোল পরিবর্তন',
    descEn: 'Create users, reset passwords & edit roles',
  },
];

const QUICK_TOGGLES: {
  id: string;
  shortBn: string;
  shortEn: string;
  isModule?: boolean;
  colorClass: string;
}[] = [
  { id: 'SALES_ORDER_ACCESS', shortBn: 'অর্ডার', shortEn: 'Order', isModule: true, colorClass: 'bg-indigo-100 text-indigo-800 border-indigo-300 dark:bg-indigo-950/70 dark:text-indigo-300 dark:border-indigo-800' },
  { id: 'POS_ACCESS', shortBn: 'POS', shortEn: 'POS', isModule: true, colorClass: 'bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-950/70 dark:text-blue-300 dark:border-blue-800' },
  { id: 'SR_DSR_ADD', shortBn: 'এন্ট্রি', shortEn: 'Add', colorClass: 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-800' },
  { id: 'SR_DSR_EDIT', shortBn: 'এডিট', shortEn: 'Edit', colorClass: 'bg-sky-100 text-sky-800 border-sky-300 dark:bg-sky-950/70 dark:text-sky-300 dark:border-sky-800' },
  { id: 'SR_DSR_DELETE', shortBn: 'ডিলিট', shortEn: 'Del', colorClass: 'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/70 dark:text-rose-300 dark:border-rose-800' },
  { id: 'SR_DSR_VIEW_ALL', shortBn: 'সব দেখুন', shortEn: 'View All', colorClass: 'bg-purple-100 text-purple-800 border-purple-300 dark:bg-purple-950/70 dark:text-purple-300 dark:border-purple-800' },
  { id: 'SR_DSR_MANAGE_ROUTES', shortBn: 'রুট', shortEn: 'Routes', colorClass: 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-800' },
];

export const SrDsrUserRolesPanel: React.FC<SrDsrUserRolesPanelProps> = ({
  allRouteOptions,
  savedRoutes,
  onQuickAddRoute,
}) => {
  const {
    language,
    currentUser,
    users,
    addUser,
    updateUser,
    deleteUser,
    switchUser,
    srDsrMembers,
    addSrDsrMember,
    updateSrDsrMember,
    showToast,
    openPrintModal,
    logActivity,
  } = useApp();

  const bn = language === 'bn';
  const canManage = canUserManageSrDsrUsers(currentUser);
  const isAdmin = currentUser?.role === 'ADMIN' || currentUser?.permissions?.includes('ALL');

  const [panelView, setPanelView] = useState<PanelView>('users');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | SrDsrRole>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [routeFilter, setRouteFilter] = useState<string>('ALL');

  // Create / Edit User Modal
  const [isUserModalOpen, setIsUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserAccount | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [inlineNewRoute, setInlineNewRoute] = useState('');
  const [createLinkedProfile, setCreateLinkedProfile] = useState(true);
  const [userForm, setUserForm] = useState({
    fullName: '',
    username: '',
    email: '',
    phone: '',
    password: '',
    role: 'SR' as SrDsrRole,
    linkedSrDsrId: '',
    assignedRoutes: [] as string[],
    isActive: true,
    permissions: ROLE_PRESET_PERMISSIONS['SR'] || [],
    subPermissions: ROLE_PRESET_SUB_PERMISSIONS['SR'] || [],
    notes: '',
  });

  // Inline action modals (no browser alert/confirm/prompt)
  const [resetPasswordUser, setResetPasswordUser] = useState<UserAccount | null>(null);
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [switchAuthUser, setSwitchAuthUser] = useState<UserAccount | null>(null);
  const [switchPasswordInput, setSwitchPasswordInput] = useState('');
  const [deleteTargetUser, setDeleteTargetUser] = useState<UserAccount | null>(null);
  const [applyPresetRole, setApplyPresetRole] = useState<SrDsrRole | null>(null);

  // Filter users belonging to SR/DSR roles or linked to an SR/DSR member
  const srDsrUsers = useMemo(() => {
    return users.filter(u => isSrDsrRole(u.role) || Boolean(u.linkedSrDsrId));
  }, [users]);

  const unlinkedMembers = useMemo(() => {
    const linkedIds = new Set(users.map(u => u.linkedSrDsrId).filter(Boolean));
    return srDsrMembers.filter(m => !linkedIds.has(m.id));
  }, [srDsrMembers, users]);

  const getUserRoutes = (u: UserAccount): string[] => {
    const list: string[] = [];
    const add = (r?: string) => {
      const t = (r || '').trim();
      if (!t) return;
      if (!list.some(x => x.toLowerCase() === t.toLowerCase())) list.push(t);
    };
    if (Array.isArray(u.assignedRoutes)) u.assignedRoutes.forEach(add);
    if (u.linkedSrDsrId) {
      const m = srDsrMembers.find(x => x.id === u.linkedSrDsrId);
      if (m?.routeArea) add(m.routeArea);
    }
    return list;
  };

  const kpis = useMemo(() => {
    const total = srDsrUsers.length;
    const active = srDsrUsers.filter(u => u.isActive).length;
    const inactive = total - active;
    const srCount = srDsrUsers.filter(u => u.role === 'SR' || u.role === 'SR_DSR').length;
    const dsrCount = srDsrUsers.filter(u => u.role === 'DSR' || u.role === 'SR_DSR').length;
    return {
      total,
      active,
      inactive,
      srCount,
      dsrCount,
      unlinked: unlinkedMembers.length,
    };
  }, [srDsrUsers, unlinkedMembers]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return srDsrUsers.filter(u => {
      if (roleFilter !== 'ALL' && u.role !== roleFilter) return false;
      if (statusFilter === 'ACTIVE' && !u.isActive) return false;
      if (statusFilter === 'INACTIVE' && u.isActive) return false;
      const routes = getUserRoutes(u);
      if (routeFilter !== 'ALL') {
        if (!routes.some(r => r.toLowerCase() === routeFilter.toLowerCase())) return false;
      }
      if (!q) return true;
      const linked = u.linkedSrDsrId ? srDsrMembers.find(m => m.id === u.linkedSrDsrId) : null;
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        (u.phone && u.phone.toLowerCase().includes(q)) ||
        (u.email && u.email.toLowerCase().includes(q)) ||
        (linked?.code && linked.code.toLowerCase().includes(q)) ||
        routes.some(r => r.toLowerCase().includes(q))
      );
    });
  }, [srDsrUsers, roleFilter, statusFilter, routeFilter, search, srDsrMembers]);

  const suggestUsername = (name: string, code?: string) => {
    const base = (code || name)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'sr_user';
    let candidate = base;
    let i = 1;
    while (users.some(u => u.username.toLowerCase() === candidate.toLowerCase())) {
      candidate = `${base}_${i}`;
      i += 1;
    }
    return candidate;
  };

  const openCreateModal = (presetMember?: SrDsrMember) => {
    if (!canManage) {
      showToast(bn ? 'SR/DSR ইউজার তৈরি করার পারমিশন নেই।' : 'You do not have permission to manage SR/DSR users.', 'error');
      return;
    }
    const role: SrDsrRole = presetMember?.role || 'SR';
    setEditingUser(null);
    setShowPassword(false);
    setCreateLinkedProfile(!presetMember);
    setInlineNewRoute('');
    setUserForm({
      fullName: presetMember?.name || '',
      username: presetMember ? suggestUsername(presetMember.name, presetMember.code) : '',
      email: '',
      phone: presetMember?.phone || '',
      password: '',
      role,
      linkedSrDsrId: presetMember?.id || '',
      assignedRoutes: presetMember?.routeArea ? [presetMember.routeArea] : [],
      isActive: presetMember ? presetMember.status === 'ACTIVE' : true,
      permissions: [...(ROLE_PRESET_PERMISSIONS[role] || ['DASHBOARD', 'SR_DSR'])],
      subPermissions: [...(ROLE_PRESET_SUB_PERMISSIONS[role] || ['SR_DSR_ADD'])],
      notes: presetMember?.notes || '',
    });
    setIsUserModalOpen(true);
  };

  const openEditModal = (u: UserAccount) => {
    if (!canManage) {
      showToast(bn ? 'SR/DSR ইউজার এডিট করার পারমিশন নেই।' : 'You do not have permission to edit SR/DSR users.', 'error');
      return;
    }
    if (u.role === 'ADMIN' && !isAdmin) {
      showToast(bn ? 'এডমিন অ্যাকাউন্ট সম্পাদনা করা যাবে না।' : 'Cannot edit Admin accounts.', 'error');
      return;
    }
    const role: SrDsrRole = isSrDsrRole(u.role) ? (u.role as SrDsrRole) : 'SR';
    setEditingUser(u);
    setShowPassword(false);
    setCreateLinkedProfile(false);
    setInlineNewRoute('');
    setUserForm({
      fullName: u.fullName || '',
      username: u.username || '',
      email: u.email || '',
      phone: u.phone || '',
      password: '',
      role,
      linkedSrDsrId: u.linkedSrDsrId || '',
      assignedRoutes: getUserRoutes(u),
      isActive: u.isActive,
      permissions: [...(u.permissions || [])],
      subPermissions: [...(u.subPermissions || [])],
      notes: u.notes || '',
    });
    setIsUserModalOpen(true);
  };

  const handleRoleSelectInForm = (newRole: SrDsrRole) => {
    setUserForm(prev => ({
      ...prev,
      role: newRole,
      permissions: [...(ROLE_PRESET_PERMISSIONS[newRole] || ['DASHBOARD', 'SR_DSR'])],
      subPermissions: [...(ROLE_PRESET_SUB_PERMISSIONS[newRole] || ['SR_DSR_ADD'])],
    }));
  };

  const handleToggleFormPerm = (permId: string, isModule?: boolean) => {
    if (permId === 'SR_DSR_MANAGE_USERS' && !isAdmin) {
      showToast(bn ? 'শুধুমাত্র এডমিন এই পারমিশন দিতে পারবেন।' : 'Only Admin can grant user-management permission.', 'error');
      return;
    }
    setUserForm(prev => {
      if (isModule) {
        const exists = prev.permissions.includes(permId);
        return {
          ...prev,
          permissions: exists ? prev.permissions.filter(p => p !== permId) : [...prev.permissions, permId],
        };
      }
      const exists = prev.subPermissions.includes(permId);
      return {
        ...prev,
        subPermissions: exists ? prev.subPermissions.filter(p => p !== permId) : [...prev.subPermissions, permId],
      };
    });
  };

  const handleToggleAssignedRoute = (route: string) => {
    setUserForm(prev => {
      const exists = prev.assignedRoutes.some(r => r.toLowerCase() === route.toLowerCase());
      return {
        ...prev,
        assignedRoutes: exists
          ? prev.assignedRoutes.filter(r => r.toLowerCase() !== route.toLowerCase())
          : [...prev.assignedRoutes, route],
      };
    });
  };

  const handleAddInlineRoute = () => {
    const trimmed = inlineNewRoute.trim();
    if (!trimmed) return;
    if (onQuickAddRoute(trimmed)) {
      setUserForm(prev => ({
        ...prev,
        assignedRoutes: prev.assignedRoutes.some(r => r.toLowerCase() === trimmed.toLowerCase())
          ? prev.assignedRoutes
          : [...prev.assignedRoutes, trimmed],
      }));
    }
    setInlineNewRoute('');
  };

  const handleSaveUser = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;

    const cleanName = userForm.fullName.trim();
    const cleanUsername = userForm.username.trim().toLowerCase().replace(/\s+/g, '');
    if (!cleanName || !cleanUsername) {
      showToast(bn ? 'পূর্ণ নাম এবং ইউজারনেম অবশ্যই দিন।' : 'Full name and username are required.', 'error');
      return;
    }

    const duplicateUsername = users.some(
      u => u.username.toLowerCase() === cleanUsername && u.id !== editingUser?.id
    );
    if (duplicateUsername) {
      showToast(
        bn ? `ইউজারনেম "@${cleanUsername}" আগেই ব্যবহৃত হয়েছে। অন্য একটি দিন।` : `Username "@${cleanUsername}" is already taken.`,
        'error'
      );
      return;
    }

    if (!editingUser && userForm.password.trim().length < 4) {
      showToast(
        bn ? 'নতুন অ্যাকাউন্টের জন্য কমপক্ষে ৪ অক্ষরের পাসওয়ার্ড দিন।' : 'Password must be at least 4 characters.',
        'error'
      );
      return;
    }

    if (editingUser && userForm.password.trim() && userForm.password.trim().length < 4) {
      showToast(
        bn ? 'নতুন পাসওয়ার্ড কমপক্ষে ৪ অক্ষরের হতে হবে।' : 'New password must be at least 4 characters.',
        'error'
      );
      return;
    }

    let linkedId = userForm.linkedSrDsrId || undefined;
    const primaryRoute = userForm.assignedRoutes[0] || undefined;

    // Auto-create linked SR/DSR profile if requested
    if (!editingUser && !linkedId && createLinkedProfile) {
      if (!userForm.phone.trim()) {
        showToast(bn ? 'নতুন SR/DSR প্রোফাইল তৈরি করতে মোবাইল নম্বর দিন।' : 'Phone number is required to create a linked SR/DSR profile.', 'error');
        return;
      }
      const createdMember = addSrDsrMember({
        name: cleanName,
        phone: userForm.phone.trim(),
        role: userForm.role,
        routeArea: primaryRoute,
        status: userForm.isActive ? 'ACTIVE' : 'INACTIVE',
        notes: userForm.notes.trim() || undefined,
      });
      linkedId = createdMember.id;
    } else if (linkedId) {
      // Keep linked SR/DSR member role, route, and status synced
      updateSrDsrMember(linkedId, {
        role: userForm.role,
        routeArea: primaryRoute,
        status: userForm.isActive ? 'ACTIVE' : 'INACTIVE',
      });
    }

    const basePerms = userForm.permissions.includes('SR_DSR')
      ? userForm.permissions
      : [...userForm.permissions, 'SR_DSR'];

    const safeSubPerms = isAdmin
      ? userForm.subPermissions
      : userForm.subPermissions.filter(p => p !== 'SR_DSR_MANAGE_USERS');

    const payload: Partial<UserAccount> = {
      fullName: cleanName,
      username: cleanUsername,
      email: userForm.email.trim(),
      phone: userForm.phone.trim(),
      role: userForm.role as UserRole,
      isActive: userForm.isActive,
      permissions: basePerms,
      subPermissions: safeSubPerms,
      linkedSrDsrId: linkedId,
      assignedRoutes: userForm.assignedRoutes,
      notes: userForm.notes.trim() || undefined,
    };

    if (userForm.password.trim()) {
      payload.password = userForm.password.trim();
    }

    if (editingUser) {
      updateUser(editingUser.id, payload);
      logActivity({
        actionType: 'USER_ACTION',
        title: `Updated SR/DSR User @${cleanUsername}`,
        description: `Updated role (${userForm.role}), routes (${userForm.assignedRoutes.join(', ') || 'None'}), status (${userForm.isActive ? 'Active' : 'Inactive'}).`,
        severity: 'info',
        targetId: editingUser.id,
        targetName: cleanName,
      });
    } else {
      addUser({
        ...(payload as Omit<UserAccount, 'id'>),
        password: userForm.password.trim(),
      });
      logActivity({
        actionType: 'USER_ACTION',
        title: `Created SR/DSR User @${cleanUsername}`,
        description: `Created ${userForm.role} account for ${cleanName} with routes: ${userForm.assignedRoutes.join(', ') || 'None'}.`,
        severity: 'info',
        targetName: cleanName,
      });
    }

    setIsUserModalOpen(false);
  };

  const hasQuickPerm = (u: UserAccount, permId: string, isModule?: boolean): boolean => {
    if (u.role === 'ADMIN' || u.permissions?.includes('ALL')) return true;
    if (isModule) return Boolean(u.permissions?.includes(permId));
    return Boolean(u.subPermissions?.includes(permId) || u.permissions?.includes(permId));
  };

  const handleQuickTogglePerm = (target: UserAccount, permId: string, isModule?: boolean) => {
    if (!canManage) {
      showToast(bn ? 'পারমিশন পরিবর্তনের অনুমতি নেই।' : 'Permission denied.', 'error');
      return;
    }
    if (target.role === 'ADMIN' && !isAdmin) return;
    if (permId === 'SR_DSR_MANAGE_USERS' && !isAdmin) {
      showToast(bn ? 'শুধুমাত্র এডমিন এই পারমিশন পরিবর্তন করতে পারবেন।' : 'Only Admin can change this permission.', 'error');
      return;
    }
    const active = hasQuickPerm(target, permId, isModule);
    const nextPerms = [...(target.permissions || [])];
    const nextSubs = [...(target.subPermissions || [])];

    if (isModule) {
      if (active) {
        updateUser(target.id, { permissions: nextPerms.filter(p => p !== permId) });
      } else {
        if (!nextPerms.includes(permId)) nextPerms.push(permId);
        updateUser(target.id, { permissions: nextPerms });
      }
    } else {
      if (active) {
        updateUser(target.id, {
          subPermissions: nextSubs.filter(p => p !== permId),
          permissions: nextPerms.filter(p => p !== permId),
        });
      } else {
        if (!nextSubs.includes(permId)) nextSubs.push(permId);
        updateUser(target.id, { subPermissions: nextSubs });
      }
    }
  };

  const handleToggleStatus = (target: UserAccount) => {
    if (!canManage) return;
    if (target.id === currentUser.id) {
      showToast(bn ? 'নিজের অ্যাকাউন্ট নিষ্ক্রিয় করা যাবে না।' : 'Cannot deactivate your own account.', 'error');
      return;
    }
    const nextActive = !target.isActive;
    updateUser(target.id, { isActive: nextActive });
    if (target.linkedSrDsrId) {
      updateSrDsrMember(target.linkedSrDsrId, { status: nextActive ? 'ACTIVE' : 'INACTIVE' });
    }
    showToast(
      bn
        ? `${target.fullName} এর অ্যাকাউন্ট ${nextActive ? 'সক্রিয়' : 'স্থগিত'} করা হয়েছে।`
        : `${target.fullName} account ${nextActive ? 'activated' : 'suspended'}.`,
      nextActive ? 'success' : 'info'
    );
  };

  const handleResetPasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetPasswordUser || !canManage) return;
    if (newPasswordInput.trim().length < 4) {
      showToast(bn ? 'পাসওয়ার্ড কমপক্ষে ৪ অক্ষরের হতে হবে।' : 'Password must be at least 4 characters.', 'error');
      return;
    }
    updateUser(resetPasswordUser.id, { password: newPasswordInput.trim() });
    logActivity({
      actionType: 'USER_ACTION',
      title: `Reset Password for @${resetPasswordUser.username}`,
      description: `Admin reset password for SR/DSR user ${resetPasswordUser.fullName}.`,
      severity: 'warning',
      targetId: resetPasswordUser.id,
      targetName: resetPasswordUser.fullName,
    });
    showToast(
      bn ? `@${resetPasswordUser.username} এর পাসওয়ার্ড সফলভাবে আপডেট হয়েছে।` : `Password updated for @${resetPasswordUser.username}.`,
      'success'
    );
    setResetPasswordUser(null);
    setNewPasswordInput('');
  };

  const handleConfirmSwitch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!switchAuthUser) return;
    const ok = switchUser(switchAuthUser.id, switchPasswordInput);
    if (ok) {
      setSwitchAuthUser(null);
      setSwitchPasswordInput('');
    }
  };

  const handleConfirmApplyRolePreset = () => {
    if (!applyPresetRole || !canManage) return;
    const targets = srDsrUsers.filter(u => u.role === applyPresetRole);
    const perms = ROLE_PRESET_PERMISSIONS[applyPresetRole] || ['DASHBOARD', 'SR_DSR'];
    const subs = ROLE_PRESET_SUB_PERMISSIONS[applyPresetRole] || ['SR_DSR_ADD'];
    targets.forEach(u => {
      updateUser(u.id, { permissions: [...perms], subPermissions: [...subs] });
    });
    showToast(
      bn
        ? `${targets.length} জন ${applyPresetRole} ইউজারে রোল প্রিসেট প্রয়োগ করা হয়েছে।`
        : `Applied ${applyPresetRole} preset to ${targets.length} user(s).`,
      'success'
    );
    setApplyPresetRole(null);
  };

  const handleExportCsv = () => {
    const header = ['Full Name', 'Username', 'Role', 'Phone', 'Email', 'Assigned Routes', 'Linked Code', 'Status', 'Modules Count'];
    const rows = filteredUsers.map(u => {
      const linked = u.linkedSrDsrId ? srDsrMembers.find(m => m.id === u.linkedSrDsrId) : null;
      return [
        u.fullName,
        u.username,
        u.role,
        u.phone || '',
        u.email || '',
        getUserRoutes(u).join(' | '),
        linked?.code || '',
        u.isActive ? 'ACTIVE' : 'INACTIVE',
        String(u.permissions?.length || 0),
      ]
        .map(v => `"${String(v).replace(/"/g, '""')}"`)
        .join(',');
    });
    const csv = '\uFEFF' + [header.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sr_dsr_users_roles_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePrintRoster = () => {
    openPrintModal({
      type: 'REPORT',
      title: bn ? 'SR & DSR ইউজার ও রোল ডিরেক্টরি' : 'SR & DSR Users & Roles Directory',
      data: {
        reportTitle: bn ? 'SR & DSR ইউজার ম্যানেজমেন্ট ও রোল তালিকা' : 'SR & DSR USER MANAGEMENT & ROLES REPORT',
        period: `${bn ? 'মোট অ্যাকাউন্ট:' : 'Total Accounts:'} ${filteredUsers.length}`,
        columns: [
          { header: bn ? 'নাম' : 'Name', key: 'name' },
          { header: bn ? 'ইউজারনেম' : 'Username', key: 'username' },
          { header: bn ? 'রোল' : 'Role', key: 'role' },
          { header: bn ? 'মোবাইল' : 'Phone', key: 'phone' },
          { header: bn ? 'নির্ধারিত রুট' : 'Assigned Routes', key: 'routes' },
          { header: bn ? 'স্ট্যাটাস' : 'Status', key: 'status', align: 'center' },
        ],
        rows: filteredUsers.map(u => ({
          name: u.fullName,
          username: `@${u.username}`,
          role: getRoleDisplayLabel(u.role, bn ? 'bn' : 'en'),
          phone: u.phone || '—',
          routes: getUserRoutes(u).join(', ') || '—',
          status: u.isActive ? (bn ? 'সক্রিয়' : 'Active') : (bn ? 'স্থগিত' : 'Inactive'),
        })),
      },
    });
  };

  const getRoleBadgeClass = (role: string) => {
    if (role === 'SR') return 'bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800';
    if (role === 'DSR') return 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800';
    return 'bg-purple-100 text-purple-800 border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800';
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-indigo-600 text-white shadow-sm shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
              {bn ? 'SR & DSR ইউজার ম্যানেজমেন্ট ও রোল কন্ট্রোল (Master)' : 'SR & DSR User Management & Roles (Master)'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {bn
                ? 'SR ও DSR দের জন্য আলাদা লগইন আইডি, পাসওয়ার্ড, রুট লক, রোল প্রিসেট এবং প্রতিটি অ্যাকশন পারমিশন নিয়ন্ত্রণ করুন।'
                : 'Manage dedicated SR & DSR login accounts, passwords, route locks, role presets, and granular permissions.'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-emerald-600" />
            {bn ? 'CSV' : 'CSV'}
          </button>
          <button
            type="button"
            onClick={handlePrintRoster}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5 text-indigo-600" />
            {bn ? 'প্রিন্ট' : 'Print'}
          </button>
          {canManage && (
            <button
              type="button"
              onClick={() => openCreateModal()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              {bn ? 'নতুন SR/DSR ইউজার' : 'New SR/DSR User'}
            </button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: bn ? 'মোট অ্যাকাউন্ট' : 'Total Accounts', value: kpis.total, color: 'text-indigo-700 dark:text-indigo-300', bg: 'bg-indigo-50/70 dark:bg-indigo-950/30 border-indigo-200/70 dark:border-indigo-900/50' },
          { label: bn ? 'সক্রিয়' : 'Active', value: kpis.active, color: 'text-emerald-700 dark:text-emerald-300', bg: 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200/70 dark:border-emerald-900/50' },
          { label: bn ? 'স্থগিত / নিষ্ক্রিয়' : 'Suspended', value: kpis.inactive, color: 'text-rose-700 dark:text-rose-300', bg: 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200/70 dark:border-rose-900/50' },
          { label: bn ? 'SR ইউজার' : 'SR Users', value: kpis.srCount, color: 'text-blue-700 dark:text-blue-300', bg: 'bg-blue-50/70 dark:bg-blue-950/30 border-blue-200/70 dark:border-blue-900/50' },
          { label: bn ? 'DSR ইউজার' : 'DSR Users', value: kpis.dsrCount, color: 'text-teal-700 dark:text-teal-300', bg: 'bg-teal-50/70 dark:bg-teal-950/30 border-teal-200/70 dark:border-teal-900/50' },
          { label: bn ? 'লিংকবিহীন প্রোফাইল' : 'Unlinked Profiles', value: kpis.unlinked, color: 'text-amber-700 dark:text-amber-300', bg: 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200/70 dark:border-amber-900/50' },
        ].map(stat => (
          <div key={stat.label} className={`rounded-xl border p-3 ${stat.bg}`}>
            <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">{stat.label}</p>
            <p className={`text-xl font-black mt-0.5 ${stat.color}`}>{stat.value}</p>
          </div>
        ))}
      </div>

      {/* Sub-view switcher */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setPanelView('users')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition-all ${
            panelView === 'users'
              ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
              : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          {bn ? `ইউজার তালিকা (${srDsrUsers.length})` : `Users (${srDsrUsers.length})`}
        </button>
        <button
          type="button"
          onClick={() => setPanelView('roles')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition-all ${
            panelView === 'roles'
              ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
              : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50'
          }`}
        >
          <Sliders className="w-3.5 h-3.5" />
          {bn ? 'রোল ও পারমিশন ম্যাট্রিক্স' : 'Roles & Permission Matrix'}
        </button>
        <button
          type="button"
          onClick={() => setPanelView('unlinked')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition-all ${
            panelView === 'unlinked'
              ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
              : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50'
          }`}
        >
          <Link2 className="w-3.5 h-3.5" />
          {bn ? `লিংকবিহীন প্রোফাইল (${unlinkedMembers.length})` : `Unlinked Profiles (${unlinkedMembers.length})`}
        </button>
      </div>

      {/* USERS LIST VIEW */}
      {panelView === 'users' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
          {/* Filters */}
          <div className="p-4 border-b border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            <div className="relative lg:col-span-2">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder={bn ? 'নাম, ইউজারনেম, ফোন বা রুট খুঁজুন...' : 'Search name, username, phone, route...'}
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
              />
            </div>
            <select
              value={roleFilter}
              onChange={e => setRoleFilter(e.target.value as 'ALL' | SrDsrRole)}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
            >
              <option value="ALL">{bn ? 'সকল রোল' : 'All Roles'}</option>
              <option value="SR">{bn ? 'শুধু SR' : 'SR Only'}</option>
              <option value="DSR">{bn ? 'শুধু DSR' : 'DSR Only'}</option>
              <option value="SR_DSR">{bn ? 'SR & DSR (উভয়)' : 'SR & DSR (Both)'}</option>
            </select>
            <select
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'INACTIVE')}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
            >
              <option value="ALL">{bn ? 'সকল স্ট্যাটাস' : 'All Status'}</option>
              <option value="ACTIVE">{bn ? 'সক্রিয়' : 'Active'}</option>
              <option value="INACTIVE">{bn ? 'স্থগিত' : 'Suspended'}</option>
            </select>
            <select
              value={routeFilter}
              onChange={e => setRouteFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
            >
              <option value="ALL">{bn ? 'সকল রুট / টেরিটরি' : 'All Routes'}</option>
              {allRouteOptions.map(r => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 font-bold border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-3 px-4">{bn ? 'ইউজার ও প্রোফাইল' : 'User & Profile'}</th>
                  <th className="py-3 px-4">{bn ? 'রোল' : 'Role'}</th>
                  <th className="py-3 px-4">{bn ? 'নির্ধারিত রুট / টেরিটরি' : 'Assigned Route(s)'}</th>
                  <th className="py-3 px-4 text-center">{bn ? 'দ্রুত পারমিশন টগল' : 'Quick Permissions'}</th>
                  <th className="py-3 px-4 text-center">{bn ? 'স্ট্যাটাস' : 'Status'}</th>
                  <th className="py-3 px-4 text-center">{bn ? 'অ্যাকশন' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-slate-400">
                      <p className="font-semibold">
                        {bn ? 'এখনো কোনো SR/DSR ইউজার অ্যাকাউন্ট তৈরি হয়নি।' : 'No SR/DSR user accounts found.'}
                      </p>
                      {canManage && unlinkedMembers.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setPanelView('unlinked')}
                          className="mt-2 inline-flex items-center gap-1 text-indigo-600 font-bold hover:underline cursor-pointer"
                        >
                          <Link2 className="w-3.5 h-3.5" />
                          {bn
                            ? `${unlinkedMembers.length}টি SR/DSR প্রোফাইল থেকে এক ক্লিকে অ্যাকাউন্ট তৈরি করুন`
                            : `Create accounts from ${unlinkedMembers.length} unlinked profile(s)`}
                        </button>
                      )}
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map(u => {
                    const linked = u.linkedSrDsrId ? srDsrMembers.find(m => m.id === u.linkedSrDsrId) : null;
                    const routes = getUserRoutes(u);
                    return (
                      <tr key={u.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 font-black flex items-center justify-center shrink-0">
                              {u.fullName.charAt(0).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                                <span>{u.fullName}</span>
                                {u.id === currentUser.id && (
                                  <span className="text-[10px] px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 font-bold">
                                    {bn ? 'আপনি' : 'You'}
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] font-mono text-indigo-600 dark:text-indigo-400">
                                @{u.username}
                                {u.phone ? ` • ${u.phone}` : ''}
                              </div>
                              {linked && (
                                <div className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1 mt-0.5">
                                  <Link2 className="w-3 h-3" />
                                  {linked.name} ({linked.code})
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-lg border text-[11px] font-bold ${getRoleBadgeClass(u.role)}`}>
                            {getRoleDisplayLabel(u.role, bn ? 'bn' : 'en')}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          {routes.length > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {routes.map(r => (
                                <span
                                  key={r}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200"
                                >
                                  <MapPin className="w-2.5 h-2.5 text-indigo-500" />
                                  {r}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-[11px] text-amber-600 dark:text-amber-400 font-medium">
                              {bn ? 'রুট নির্ধারিত নেই' : 'No route assigned'}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex flex-wrap items-center justify-center gap-1 max-w-[260px] mx-auto">
                            {QUICK_TOGGLES.map(qt => {
                              const active = hasQuickPerm(u, qt.id, qt.isModule);
                              return (
                                <button
                                  key={qt.id}
                                  type="button"
                                  disabled={!canManage}
                                  onClick={() => handleQuickTogglePerm(u, qt.id, qt.isModule)}
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold border inline-flex items-center gap-0.5 transition-all ${
                                    canManage ? 'cursor-pointer' : 'cursor-default'
                                  } ${
                                    active
                                      ? qt.colorClass
                                      : 'bg-slate-100 dark:bg-slate-800 text-slate-400 border-slate-200 dark:border-slate-700 opacity-60'
                                  }`}
                                >
                                  {active ? <Check className="w-2.5 h-2.5" /> : <X className="w-2.5 h-2.5" />}
                                  {bn ? qt.shortBn : qt.shortEn}
                                </button>
                              );
                            })}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-center">
                          <button
                            type="button"
                            disabled={!canManage || u.id === currentUser.id}
                            onClick={() => handleToggleStatus(u)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold ${
                              canManage && u.id !== currentUser.id ? 'cursor-pointer' : 'cursor-default'
                            } ${
                              u.isActive
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                            }`}
                          >
                            {u.isActive ? <UserCheck className="w-3 h-3" /> : <UserX className="w-3 h-3" />}
                            {u.isActive ? (bn ? 'সক্রিয়' : 'Active') : (bn ? 'স্থগিত' : 'Suspended')}
                          </button>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-center gap-1">
                            {u.id !== currentUser.id && u.isActive && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (isAdmin) {
                                    switchUser(u.id);
                                  } else {
                                    setSwitchPasswordInput('');
                                    setSwitchAuthUser(u);
                                  }
                                }}
                                title={bn ? 'এই ইউজার হিসেবে লগইন / সুইচ করুন' : 'Switch to this user'}
                                className="p-1.5 rounded-lg hover:bg-purple-50 dark:hover:bg-purple-950/50 text-purple-600 dark:text-purple-400 cursor-pointer"
                              >
                                {isAdmin ? <LogIn className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                              </button>
                            )}
                            {canManage && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setNewPasswordInput('');
                                    setResetPasswordUser(u);
                                  }}
                                  title={bn ? 'পাসওয়ার্ড রিসেট' : 'Reset Password'}
                                  className="p-1.5 rounded-lg hover:bg-amber-50 dark:hover:bg-amber-950/50 text-amber-600 dark:text-amber-400 cursor-pointer"
                                >
                                  <KeyRound className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEditModal(u)}
                                  title={bn ? 'এডিট ও পারমিশন' : 'Edit & Permissions'}
                                  className="p-1.5 rounded-lg hover:bg-blue-50 dark:hover:bg-blue-950/50 text-blue-600 dark:text-blue-400 cursor-pointer"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                {users.length > 1 && u.id !== currentUser.id && (
                                  <button
                                    type="button"
                                    onClick={() => setDeleteTargetUser(u)}
                                    title={bn ? 'মুছে ফেলুন' : 'Delete User'}
                                    className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/50 text-rose-600 dark:text-rose-400 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ROLE & PERMISSION MATRIX VIEW */}
      {panelView === 'roles' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {(['SR', 'DSR', 'SR_DSR'] as SrDsrRole[]).map(roleKey => {
            const roleUsersCount = srDsrUsers.filter(u => u.role === roleKey).length;
            const modPerms = ROLE_PRESET_PERMISSIONS[roleKey] || [];
            const subPerms = ROLE_PRESET_SUB_PERMISSIONS[roleKey] || [];
            const roleMeta: Record<SrDsrRole, { titleBn: string; titleEn: string; descBn: string; descEn: string; lockBn: string; lockEn: string; accent: string }> = {
              SR: {
                titleBn: 'SR (সেলস রিপ্রেজেন্টেটিভ)',
                titleEn: 'SR (Sales Representative)',
                descBn: 'অর্ডার গ্রহণ, কাস্টমার ভিজিট ও ডেলিভারি/বাকি তথ্য দেখা (বাকি আদায় করতে পারবেন না)।',
                descEn: 'Takes orders, logs visits & views dues (cannot collect due).',
                lockBn: 'রুট লক ও রোল সীমা: শুধু নির্ধারিত রুটের অর্ডার নিবেন; বাকি আদায়ের জন্য SR & DSR রোল প্রয়োজন।',
                lockEn: 'Route & Role Locked: Order taking only; SR & DSR role required to collect due.',
                accent: 'border-blue-200 dark:border-blue-900',
              },
              DSR: {
                titleBn: 'DSR (ডেলিভারি সেলস রিপ্রেজেন্টেটিভ)',
                titleEn: 'DSR (Delivery Sales Representative)',
                descBn: 'অর্ডার ডেলিভারি, স্ট্যাটাস আপডেট, কালেকশন ও রিটার্ন এন্ট্রি পরিচালনা।',
                descEn: 'Handles order deliveries, status updates & collections.',
                lockBn: 'ডেলিভারি ও কালেকশন ফোকাস: শুধু নিজস্ব প্রোফাইল ও অ্যাসাইন করা কাজ দেখবেন।',
                lockEn: 'Delivery Focus: Scoped to own delivery & collection history.',
                accent: 'border-emerald-200 dark:border-emerald-900',
              },
              SR_DSR: {
                titleBn: 'SR & DSR (ডুয়াল রোল)',
                titleEn: 'SR & DSR (Combined Role)',
                descBn: 'অর্ডার নেওয়া, ডেলিভারি, POS এবং কালেকশন — উভয় দায়িত্ব একসাথে।',
                descEn: 'Full order-taking, POS, delivery & collection permissions.',
                lockBn: 'রুট লক সক্রিয়: অর্ডারের সময় শুধু নির্ধারিত রুটের কাস্টমার দেখবেন।',
                lockEn: 'Route Locked: Restricted to assigned route customers.',
                accent: 'border-purple-200 dark:border-purple-900',
              },
            };
            const meta = roleMeta[roleKey];
            return (
              <div key={roleKey} className={`bg-white dark:bg-slate-900 rounded-2xl border-2 ${meta.accent} p-5 flex flex-col gap-4 shadow-xs`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className={`inline-flex px-2.5 py-0.5 rounded-lg border text-[11px] font-black ${getRoleBadgeClass(roleKey)}`}>
                      {roleKey}
                    </span>
                    <h4 className="font-extrabold text-slate-900 dark:text-white mt-2 text-sm">
                      {bn ? meta.titleBn : meta.titleEn}
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      {bn ? meta.descBn : meta.descEn}
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-black text-slate-700 dark:text-slate-200 shrink-0">
                    {roleUsersCount} {bn ? 'জন' : 'users'}
                  </span>
                </div>

                <div className="p-2.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900/50 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 flex items-start gap-1.5">
                  <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{bn ? meta.lockBn : meta.lockEn}</span>
                </div>

                <div className="space-y-1.5 flex-1">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    {bn ? 'ডিফল্ট পারমিশনসমূহ' : 'Default Permissions'}
                  </p>
                  {SR_DSR_MASTER_PERMS.map(p => {
                    const enabled = p.isModule ? modPerms.includes(p.id) : subPerms.includes(p.id);
                    return (
                      <div key={p.id} className="flex items-center justify-between py-1 border-b border-slate-100 dark:border-slate-800/80 last:border-0 text-xs">
                        <span className={enabled ? 'font-semibold text-slate-800 dark:text-slate-200' : 'text-slate-400'}>
                          {bn ? p.labelBn : p.labelEn}
                        </span>
                        {enabled ? (
                          <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-600">
                            <Check className="w-3 h-3" />
                          </span>
                        ) : (
                          <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400">
                            <X className="w-3 h-3" />
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>

                {canManage && roleUsersCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setApplyPresetRole(roleKey)}
                    className="w-full py-2 px-3 rounded-xl bg-slate-100 hover:bg-indigo-600 hover:text-white dark:bg-slate-800 dark:hover:bg-indigo-600 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    {bn ? `সব ${roleKey} ইউজারে প্রিসেট প্রয়োগ করুন` : `Sync Preset to All ${roleKey} Users`}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* UNLINKED SR/DSR PROFILES VIEW */}
      {panelView === 'unlinked' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs">
          {unlinkedMembers.length === 0 ? (
            <div className="py-10 text-center text-sm text-emerald-600 dark:text-emerald-400 font-semibold">
              {bn ? 'সকল SR ও DSR প্রোফাইলের সাথে লগইন অ্যাকাউন্ট লিংক করা আছে।' : 'All SR & DSR profiles already have linked login accounts.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {unlinkedMembers.map(m => (
                <div key={m.id} className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col gap-3 bg-slate-50/50 dark:bg-slate-800/30">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-extrabold text-slate-900 dark:text-white text-sm">{m.name}</p>
                      <p className="text-xs font-mono text-slate-500">{m.code} • {m.phone}</p>
                    </div>
                    <span className={`px-2 py-0.5 rounded-lg border text-[10px] font-bold ${getRoleBadgeClass(m.role)}`}>
                      {m.role}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-indigo-500" />
                    <span>{m.routeArea || (bn ? 'রুট নির্ধারিত নেই' : 'No route assigned')}</span>
                  </div>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => openCreateModal(m)}
                      className="mt-auto w-full py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      {bn ? 'লগইন আইডি তৈরি করুন' : 'Create Login Account'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* CREATE / EDIT USER MODAL */}
      {isUserModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-850 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-indigo-100 dark:bg-indigo-950 text-indigo-600">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                    {editingUser
                      ? (bn ? 'SR/DSR ইউজার ও রোল আপডেট' : 'Edit SR/DSR User & Role')
                      : (bn ? 'নতুন SR/DSR ইউজার তৈরি করুন' : 'Create SR/DSR User Account')}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {bn ? 'লগইন আইডি, রোল, রুট লক এবং মাস্টার পারমিশন নির্ধারণ করুন' : 'Configure credentials, role, route locks, and master permissions'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsUserModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveUser} className="p-6 overflow-y-auto flex-1 space-y-5 text-xs">
              {/* Link existing SR/DSR Member */}
              <div className="p-3.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-900/50 space-y-2">
                <label className="font-bold text-indigo-900 dark:text-indigo-200 flex items-center gap-1.5">
                  <Link2 className="w-3.5 h-3.5" />
                  {bn ? 'SR/DSR প্রোফাইল লিংক করুন' : 'Link SR/DSR Profile'}
                </label>
                <select
                  value={userForm.linkedSrDsrId}
                  onChange={e => {
                    const id = e.target.value;
                    const member = srDsrMembers.find(m => m.id === id);
                    if (member) {
                      setCreateLinkedProfile(false);
                      setUserForm(prev => ({
                        ...prev,
                        linkedSrDsrId: id,
                        fullName: prev.fullName || member.name,
                        phone: prev.phone || member.phone,
                        username: prev.username || suggestUsername(member.name, member.code),
                        role: member.role,
                        assignedRoutes: member.routeArea ? [member.routeArea] : prev.assignedRoutes,
                        permissions: editingUser ? prev.permissions : [...(ROLE_PRESET_PERMISSIONS[member.role] || prev.permissions)],
                        subPermissions: editingUser ? prev.subPermissions : [...(ROLE_PRESET_SUB_PERMISSIONS[member.role] || prev.subPermissions)],
                      }));
                    } else {
                      setUserForm(prev => ({ ...prev, linkedSrDsrId: '' }));
                    }
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-800 text-xs font-semibold"
                >
                  <option value="">
                    {bn ? '-- বিদ্যমান প্রোফাইল নির্বাচন অথবা নিচে নতুন তৈরি করুন --' : '-- Select existing profile or create new --'}
                  </option>
                  {srDsrMembers.map(m => {
                    const takenBy = users.find(u => u.linkedSrDsrId === m.id && u.id !== editingUser?.id);
                    return (
                      <option key={m.id} value={m.id} disabled={Boolean(takenBy)}>
                        {m.name} ({m.role}) - {m.code}{m.routeArea ? ` • ${m.routeArea}` : ''}{takenBy ? ` [${bn ? 'লিংকড:' : 'Linked:'} @${takenBy.username}]` : ''}
                      </option>
                    );
                  })}
                </select>
                {!editingUser && !userForm.linkedSrDsrId && (
                  <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-indigo-800 dark:text-indigo-300 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={createLinkedProfile}
                      onChange={e => setCreateLinkedProfile(e.target.checked)}
                      className="rounded text-indigo-600"
                    />
                    {bn ? 'একসাথে নতুন SR/DSR প্রোফাইলও স্বয়ংক্রিয়ভাবে তৈরি করুন' : 'Also auto-create a linked SR/DSR profile'}
                  </label>
                )}
              </div>

              {/* Credentials & Basic Info */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    {bn ? 'পূর্ণ নাম *' : 'Full Name *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={userForm.fullName}
                    onChange={e => setUserForm(p => ({ ...p, fullName: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    {bn ? 'ইউজারনেম (লগইন আইডি) *' : 'Username (Login ID) *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={userForm.username}
                    onChange={e => setUserForm(p => ({ ...p, username: e.target.value }))}
                    placeholder="e.g. sr_rahim"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    {bn ? 'মোবাইল নম্বর *' : 'Phone Number *'}
                  </label>
                  <input
                    type="text"
                    required={!editingUser && createLinkedProfile && !userForm.linkedSrDsrId}
                    value={userForm.phone}
                    onChange={e => setUserForm(p => ({ ...p, phone: e.target.value }))}
                    placeholder="01XXXXXXXXX"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    {bn ? 'ইমেইল (ঐচ্ছিক)' : 'Email (Optional)'}
                  </label>
                  <input
                    type="email"
                    value={userForm.email}
                    onChange={e => setUserForm(p => ({ ...p, email: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    {editingUser
                      ? (bn ? 'নতুন পাসওয়ার্ড (ফাঁকা রাখলে আগেরটাই থাকবে)' : 'New Password (blank keeps current)')
                      : (bn ? 'পাসওয়ার্ড *' : 'Password *')}
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required={!editingUser}
                      value={userForm.password}
                      onChange={e => setUserForm(p => ({ ...p, password: e.target.value }))}
                      placeholder={editingUser ? '••••••' : (bn ? 'কমপক্ষে ৪ অক্ষর' : 'Min 4 characters')}
                      className="w-full pl-3 pr-9 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(v => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    {bn ? 'রোল নির্বাচন করুন *' : 'Select Role *'}
                  </label>
                  <select
                    value={userForm.role}
                    onChange={e => handleRoleSelectInForm(e.target.value as SrDsrRole)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold text-indigo-700 dark:text-indigo-300"
                  >
                    <option value="SR">{bn ? 'SR (সেলস রিপ্রেজেন্টেটিভ)' : 'SR (Sales Representative)'}</option>
                    <option value="DSR">{bn ? 'DSR (ডেলিভারি সেলস রিপ্রেজেন্টেটিভ)' : 'DSR (Delivery Representative)'}</option>
                    <option value="SR_DSR">{bn ? 'SR & DSR (উভয় দায়িত্ব)' : 'SR & DSR (Both)'}</option>
                  </select>
                </div>
              </div>

              {/* Assigned Routes */}
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <MapPin className="w-4 h-4 text-indigo-600" />
                    {bn ? 'নির্ধারিত রুট / টেরিটরি (একাধিক নির্বাচন করা যাবে)' : 'Assigned Routes / Territories'}
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={inlineNewRoute}
                      onChange={e => setInlineNewRoute(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddInlineRoute();
                        }
                      }}
                      placeholder={bn ? 'নতুন রুট লিখুন...' : 'New route...'}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs w-36"
                    />
                    <button
                      type="button"
                      onClick={handleAddInlineRoute}
                      className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      {bn ? 'যুক্ত' : 'Add'}
                    </button>
                  </div>
                </div>
                {allRouteOptions.length === 0 ? (
                  <p className="text-[11px] text-amber-600">
                    {bn ? 'কোনো রুট তৈরি করা নেই। উপরের বক্সে নতুন রুট লিখুন।' : 'No routes yet. Add one above.'}
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {allRouteOptions.map(route => {
                      const selected = userForm.assignedRoutes.some(r => r.toLowerCase() === route.toLowerCase());
                      return (
                        <button
                          key={route}
                          type="button"
                          onClick={() => handleToggleAssignedRoute(route)}
                          className={`px-3 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-all ${
                            selected
                              ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                              : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {selected && <Check className="w-3 h-3" />}
                          {route}
                        </button>
                      );
                    })}
                  </div>
                )}
                {savedRoutes.length === 0 && userForm.assignedRoutes.length > 0 && (
                  <p className="text-[10px] text-slate-500">
                    {bn ? 'নির্বাচিত রুটটি লিংকড SR/DSR প্রোফাইলে স্বয়ংক্রিয়ভাবে সংরক্ষিত হবে।' : 'Selected route syncs to the linked SR/DSR profile.'}
                  </p>
                )}
              </div>

              {/* Master Permissions Checklist */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="font-extrabold text-slate-900 dark:text-white">
                    {bn ? 'মাস্টার পারমিশন কন্ট্রোল' : 'Master Permission Controls'}
                  </label>
                  <button
                    type="button"
                    onClick={() => handleRoleSelectInForm(userForm.role)}
                    className="text-[11px] font-bold text-indigo-600 hover:underline cursor-pointer"
                  >
                    {bn ? `${userForm.role} ডিফল্ট রিসেট` : `Reset ${userForm.role} Defaults`}
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {SR_DSR_MASTER_PERMS.map(perm => {
                    const checked = perm.isModule
                      ? userForm.permissions.includes(perm.id)
                      : userForm.subPermissions.includes(perm.id);
                    const locked = perm.id === 'SR_DSR_MANAGE_USERS' && !isAdmin;
                    return (
                      <div
                        key={perm.id}
                        onClick={() => !locked && handleToggleFormPerm(perm.id, perm.isModule)}
                        className={`p-2.5 rounded-xl border flex items-start justify-between gap-2 transition-all ${
                          locked ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
                        } ${
                          checked
                            ? 'bg-indigo-50/80 dark:bg-indigo-950/40 border-indigo-300 dark:border-indigo-800'
                            : 'bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-slate-800 dark:text-slate-100">
                            {bn ? perm.labelBn : perm.labelEn}
                          </p>
                          <p className="text-[10px] text-slate-500">{bn ? perm.descBn : perm.descEn}</p>
                        </div>
                        <div
                          className={`w-4.5 h-4.5 rounded-md flex items-center justify-center shrink-0 mt-0.5 ${
                            checked ? 'bg-indigo-600 text-white' : 'bg-slate-200 dark:bg-slate-700 text-transparent'
                          }`}
                        >
                          <Check className="w-3 h-3" />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <label className="inline-flex items-center gap-2 font-bold text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={userForm.isActive}
                  onChange={e => setUserForm(p => ({ ...p, isActive: e.target.checked }))}
                  className="w-4 h-4 rounded text-indigo-600"
                />
                {bn ? 'অ্যাকাউন্ট সক্রিয় (লগইন করার অনুমতি আছে)' : 'Active account (allowed to log in)'}
              </label>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsUserModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold cursor-pointer"
                >
                  {bn ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer"
                >
                  {editingUser ? (bn ? 'আপডেট সংরক্ষণ' : 'Save Changes') : (bn ? 'ইউজার তৈরি করুন' : 'Create User')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* RESET PASSWORD MODAL */}
      {resetPasswordUser && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form onSubmit={handleResetPasswordSubmit} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-sm p-5 space-y-4">
            <h4 className="font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-amber-600" />
              {bn ? 'পাসওয়ার্ড রিসেট করুন' : 'Reset Password'}
            </h4>
            <p className="text-xs text-slate-500">
              {resetPasswordUser.fullName} (<span className="font-mono font-bold">@{resetPasswordUser.username}</span>)
            </p>
            <input
              type="password"
              required
              minLength={4}
              value={newPasswordInput}
              onChange={e => setNewPasswordInput(e.target.value)}
              placeholder={bn ? 'নতুন পাসওয়ার্ড (কমপক্ষে ৪ অক্ষর)' : 'New password (min 4 chars)'}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetPasswordUser(null)}
                className="px-3 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-xs font-bold cursor-pointer"
              >
                {bn ? 'বাতিল' : 'Cancel'}
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer"
              >
                {bn ? 'রিসেট করুন' : 'Update Password'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* NON-ADMIN SWITCH PASSWORD MODAL */}
      {switchAuthUser && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form onSubmit={handleConfirmSwitch} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-sm p-5 space-y-4">
            <h4 className="font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-2">
              <Lock className="w-4 h-4 text-purple-600" />
              {bn ? 'অ্যাকাউন্ট সুইচ করুন' : 'Switch Account'}
            </h4>
            <p className="text-xs text-slate-500">
              {bn
                ? `"${switchAuthUser.fullName}" অ্যাকাউন্টে প্রবেশ করতে পাসওয়ার্ড দিন:`
                : `Enter password for "${switchAuthUser.fullName}":`}
            </p>
            <input
              type="password"
              required
              value={switchPasswordInput}
              onChange={e => setSwitchPasswordInput(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSwitchAuthUser(null)}
                className="px-3 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-xs font-bold cursor-pointer"
              >
                {bn ? 'বাতিল' : 'Cancel'}
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold cursor-pointer"
              >
                {bn ? 'সুইচ করুন' : 'Switch'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* DELETE USER CONFIRM MODAL */}
      {deleteTargetUser && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-sm p-5 space-y-4">
            <h4 className="font-extrabold text-sm text-rose-600 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4" />
              {bn ? 'ইউজার মুছে ফেলবেন?' : 'Delete User Account?'}
            </h4>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {bn
                ? `"${deleteTargetUser.fullName}" (@${deleteTargetUser.username}) ইউজার অ্যাকাউন্টটি স্থায়ীভাবে মুছে ফেলা হবে।`
                : `User "${deleteTargetUser.fullName}" (@${deleteTargetUser.username}) will be deleted.`}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTargetUser(null)}
                className="px-3 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-xs font-bold cursor-pointer"
              >
                {bn ? 'বাতিল' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => {
                  deleteUser(deleteTargetUser.id);
                  setDeleteTargetUser(null);
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
              >
                {bn ? 'হ্যাঁ, মুছে ফেলুন' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* APPLY ROLE PRESET CONFIRM MODAL */}
      {applyPresetRole && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-sm p-5 space-y-4">
            <h4 className="font-extrabold text-sm text-indigo-700 dark:text-indigo-300 flex items-center gap-2">
              <RefreshCw className="w-4 h-4" />
              {bn ? 'রোল প্রিসেট প্রয়োগ করবেন?' : 'Apply Role Preset?'}
            </h4>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {bn
                ? `সকল ${applyPresetRole} ইউজারের পারমিশন ডিফল্ট প্রিসেট অনুযায়ী রিসেট হবে।`
                : `All ${applyPresetRole} users will have their permissions reset to default preset.`}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setApplyPresetRole(null)}
                className="px-3 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-xs font-bold cursor-pointer"
              >
                {bn ? 'বাতিল' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={handleConfirmApplyRolePreset}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
              >
                {bn ? 'প্রয়োগ করুন' : 'Apply Preset'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
