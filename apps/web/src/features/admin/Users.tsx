'use client';

import type { AdminUserRow } from '@irl/shared';
import Link from 'next/link';
import { useState } from 'react';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/features/social/ui/ConfirmDialog';
import { useDebounced } from '@/features/social/ui/EntitySearch';
import { ChoiceCards } from '@/features/social/ui/Form';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { routes } from '@/lib/routes';
import { AdminHeader, DataTable, FilterBar, FilterSelect, ReasonDialog, SearchBox, useAdminAction, useAdminList, useDateText, type Column, type ReasonRequest } from './ui';

const ROLE = { user: 'admin.users.roleUser', moderator: 'admin.users.roleModerator', admin: 'admin.users.roleAdmin' } as const;
const STATUS = { active: 'admin.users.statusActive', suspended: 'admin.users.statusSuspended', deleted: 'admin.users.statusDeleted' } as const;

function RoleDialog({ user, onClose }: { user: AdminUserRow; onClose: () => void }) {
  const { t } = useI18n();
  const { run } = useAdminAction();
  const [role, setRole] = useState(user.role);
  return (
    <ConfirmDialog
      open
      onClose={onClose}
      title={t('admin.users.roleTitle', { name: user.displayName })}
      body={t('admin.users.roleBody')}
      confirmLabel={t('admin.common.save')}
      disabled={role === user.role}
      onConfirm={() => run(() => browserApi().admin.setRole(user.id, role), t('admin.users.roleChanged'))}
    >
      <ChoiceCards label={t('admin.users.role')} value={role} onChange={setRole} options={(['user', 'moderator', 'admin'] as const).map((r) => ({ id: r, title: t(ROLE[r]) }))} />
    </ConfirmDialog>
  );
}

export function Users({ userId, isAdmin }: { userId: string; isAdmin: boolean }) {
  const { t } = useI18n();
  const { date, dateTime } = useDateText();
  const { run } = useAdminAction();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [role, setRole] = useState('');
  const [reason, setReason] = useState<ReasonRequest | null>(null);
  const [roleFor, setRoleFor] = useState<AdminUserRow | null>(null);
  const q = useDebounced(search.trim());
  const list = useAdminList(['users', q, status, role], (cursor) => browserApi().admin.users({ q: q || undefined, status: status || undefined, role: role || undefined, cursor }));

  const suspend = (user: AdminUserRow) =>
    setReason({
      title: t('admin.users.suspendTitle', { name: user.displayName }),
      body: t('admin.users.suspendBody'),
      confirmLabel: t('admin.users.suspend'),
      danger: true,
      required: true,
      onConfirm: (text) => run(() => browserApi().admin.suspendUser(user.id, text ?? ''), t('admin.users.suspended')),
    });
  const restore = (user: AdminUserRow) =>
    setReason({
      title: t('admin.users.restoreTitle', { name: user.displayName }),
      body: t('admin.users.restoreBody'),
      confirmLabel: t('admin.common.restore'),
      onConfirm: (text) => run(() => browserApi().admin.restoreUser(user.id, text), t('admin.users.restored')),
    });

  const columns: Column<AdminUserRow>[] = [
    {
      key: 'user',
      header: t('admin.common.name'),
      cell: (u) => (
        <div className="flex min-w-48 items-center gap-3">
          <Avatar user={u} size={40} />
          <div className="min-w-0">
            {u.status === 'active' ? (
              <Link href={routes.user(u.username) ?? '#'} className="block font-extrabold hover:underline">
                {u.displayName}
              </Link>
            ) : (
              <span className="block font-extrabold">{u.displayName}</span>
            )}
            <span className="block text-caption text-fg-2">@{u.username}</span>
            {u.email ? <span className="block break-all text-caption text-fg-3">{u.email}</span> : null}
          </div>
        </div>
      ),
    },
    { key: 'role', header: t('admin.users.role'), cell: (u) => <Badge tone={u.role === 'user' ? 'neutral' : 'violet'}>{t(ROLE[u.role])}</Badge> },
    { key: 'status', header: t('admin.common.status'), cell: (u) => <Badge tone={u.status === 'active' ? 'success' : u.status === 'suspended' ? 'danger' : 'neutral'}>{t(STATUS[u.status])}</Badge> },
    { key: 'reports', header: t('admin.common.reports'), cell: (u) => (u.reportCount > 0 ? <Badge tone="danger">{u.reportCount}</Badge> : '0') },
    { key: 'joined', header: t('admin.users.joined'), cell: (u) => <span className="whitespace-nowrap">{date(u.createdAt)}</span> },
    { key: 'seen', header: t('admin.users.lastSeen'), cell: (u) => <span className="whitespace-nowrap">{u.lastSeenAt ? dateTime(u.lastSeenAt) : t('admin.users.never')}</span> },
    {
      key: 'actions',
      header: t('admin.common.actions'),
      cell: (u) =>
        u.id === userId || u.status === 'deleted' ? (
          '—'
        ) : (
          <div className="flex gap-2">
            {u.status === 'suspended' ? (
              <Button size="sm" variant="secondary" onClick={() => restore(u)}>
                {t('admin.common.restore')}
              </Button>
            ) : (
              <Button size="sm" variant="ghost" onClick={() => suspend(u)}>
                {t('admin.users.suspend')}
              </Button>
            )}
            {isAdmin ? (
              <Button size="sm" variant="ghost" onClick={() => setRoleFor(u)}>
                {t('admin.users.changeRole')}
              </Button>
            ) : null}
          </div>
        ),
    },
  ];

  return (
    <>
      <AdminHeader title={t('admin.users.title')} />
      <FilterBar>
        <SearchBox value={search} onChange={setSearch} placeholder={t('admin.users.searchPlaceholder')} />
        <FilterSelect label={t('admin.common.status')} value={status} onChange={setStatus} options={[{ value: '', label: t('admin.common.all') }, ...(['active', 'suspended', 'deleted'] as const).map((s) => ({ value: s, label: t(STATUS[s]) }))]} />
        <FilterSelect label={t('admin.users.role')} value={role} onChange={setRole} options={[{ value: '', label: t('admin.common.all') }, ...(['user', 'moderator', 'admin'] as const).map((r) => ({ value: r, label: t(ROLE[r]) }))]} />
      </FilterBar>
      <DataTable caption={t('admin.users.title')} columns={columns} rows={list.items} rowKey={(u) => u.id} state={list} />
      <ReasonDialog request={reason} onClose={() => setReason(null)} />
      {roleFor ? <RoleDialog user={roleFor} onClose={() => setRoleFor(null)} /> : null}
    </>
  );
}
