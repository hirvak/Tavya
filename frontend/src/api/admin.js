import apiClient from './client';

/**
 * Fetches aggregate application statistics for administrators (`GET /admin/stats`).
 */
export async function fetchAdminStats({ signal } = {}) {
  const response = await apiClient.get('/admin/stats', { signal });
  return response.data;
}

/**
 * Fetches paginated user account metadata for administrators (`GET /admin/users`).
 * Supports filtering by `role` ('USER' | 'ADMIN'), `isActive` (boolean), and search `q`.
 */
export async function fetchAdminUsers({
  role,
  isActive,
  q,
  limit = 50,
  offset = 0,
  signal,
} = {}) {
  const params = { limit, offset };

  if (role === 'USER' || role === 'ADMIN') {
    params.role = role;
  }
  if (typeof isActive === 'boolean') {
    params.is_active = isActive;
  }
  if (typeof q === 'string' && q.trim()) {
    params.q = q.trim();
  }

  const response = await apiClient.get('/admin/users', {
    params,
    signal,
  });
  return response.data;
}

/**
 * Assigns a role ('USER' | 'ADMIN') to a user (`PATCH /admin/users/{userId}/role`).
 */
export async function updateAdminUserRole(userId, role) {
  const response = await apiClient.patch(`/admin/users/${userId}/role`, {
    role,
  });
  return response.data;
}

/**
 * Activates or deactivates a user account (`PATCH /admin/users/{userId}/status`).
 */
export async function updateAdminUserStatus(userId, isActive) {
  const response = await apiClient.patch(`/admin/users/${userId}/status`, {
    is_active: isActive,
  });
  return response.data;
}

/**
 * Fetches paginated, filterable admin audit logs (`GET /admin/audit-logs`).
 */
export async function fetchAdminAuditLogs({
  action,
  actorUserId,
  targetUserId,
  actorQ,
  targetQ,
  dateFrom,
  dateTo,
  limit = 25,
  offset = 0,
  signal,
} = {}) {
  const params = { limit, offset };

  if (typeof action === 'string' && action.trim()) {
    params.action = action.trim();
  }
  if (Number.isInteger(actorUserId) && actorUserId > 0) {
    params.actor_user_id = actorUserId;
  }
  if (Number.isInteger(targetUserId) && targetUserId > 0) {
    params.target_user_id = targetUserId;
  }
  if (typeof actorQ === 'string' && actorQ.trim()) {
    params.actor_q = actorQ.trim();
  }
  if (typeof targetQ === 'string' && targetQ.trim()) {
    params.target_q = targetQ.trim();
  }
  if (typeof dateFrom === 'string' && dateFrom.trim()) {
    params.date_from = dateFrom.trim();
  }
  if (typeof dateTo === 'string' && dateTo.trim()) {
    params.date_to = dateTo.trim();
  }

  const response = await apiClient.get('/admin/audit-logs', {
    params,
    signal,
  });
  return response.data;
}
