export class Authorization {
  constructor(store, config) {
    this.store = store;
    this.config = config;
  }

  async resolveUser(headers) {
    if (this.config.storageDriver !== "supabase") {
      return (
        headers["x-sharedbrain-user"] ??
        headers["X-SharedBrain-User"] ??
        this.config.localAdmin
      );
    }

    const authorization =
      headers.authorization ?? headers.Authorization ?? "";
    const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
    if (!token) {
      throw Object.assign(new Error("Supabase bearer token is required"), {
        status: 401
      });
    }
    if (!this.config.supabaseUrl || !this.config.supabasePublishableKey) {
      throw Object.assign(new Error("Supabase Auth is not configured"), {
        status: 503
      });
    }

    const response = await fetch(`${this.config.supabaseUrl}/auth/v1/user`, {
      headers: {
        apikey: this.config.supabasePublishableKey,
        authorization: `Bearer ${token}`
      }
    });
    if (!response.ok) {
      throw Object.assign(new Error("Invalid or expired Supabase session"), {
        status: 401
      });
    }
    const user = await response.json();
    if (!user?.id) {
      throw Object.assign(new Error("Supabase session has no user id"), {
        status: 401
      });
    }
    return user.id;
  }

  isSystemAdmin(userId) {
    return (
      userId === this.config.localAdmin ||
      this.config.systemAdminUserIds.has(userId)
    );
  }

  async requireProject(userId, projectId, requiredRole = "viewer") {
    if (!projectId) throw Object.assign(new Error("project_id is required"), { status: 400 });
    if (this.isSystemAdmin(userId)) return { role: "owner" };
    const memberships = await this.store.list(
      "memberships",
      (row) => row.user_id === userId && row.project_id === projectId
    );
    const membership = memberships[0];
    if (!membership) {
      throw Object.assign(new Error("Project access denied"), { status: 403 });
    }
    const rank = { viewer: 1, contributor: 2, maintainer: 3, owner: 4 };
    if ((rank[membership.role] ?? 0) < (rank[requiredRole] ?? 0)) {
      throw Object.assign(new Error("Insufficient project role"), { status: 403 });
    }
    return membership;
  }
}
