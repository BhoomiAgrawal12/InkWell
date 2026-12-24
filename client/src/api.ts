export type Role = "owner" | "editor" | "viewer";

export interface User {
  id: number;
  email: string;
  name: string;
}

export interface DocSummary {
  id: string;
  title: string;
  updated_at: string;
  role: Role;
  share_count?: number;
  owner_name?: string;
  owner_email?: string;
}

export interface Doc {
  id: string;
  title: string;
  content: string;
  version: number;
  updated_at: string;
  role: Role;
  owner_id: number;
  owner_name: string;
  owner_email: string;
}

export interface Share {
  user_id: number;
  name: string;
  email: string;
  role: "viewer" | "editor";
}

export interface Version {
  id: number;
  version: number;
  title: string;
  saved_at: string;
  saved_by_name: string | null;
}

export interface VersionDetail extends Version {
  content: string;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const isForm = init.body instanceof FormData;
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      credentials: "same-origin",
      ...init,
      headers: isForm || !init.body ? init.headers : { "Content-Type": "application/json", ...init.headers },
    });
  } catch {
    throw new ApiError(0, "Can't reach the server. Check your connection and try again.");
  }
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, body.error ?? `Request failed (${res.status})`);
  return body as T;
}

const json = (body: unknown) => JSON.stringify(body);

export const api = {
  me: () => request<{ user: User }>("/auth/me"),
  login: (email: string, password: string) =>
    request<{ user: User }>("/auth/login", { method: "POST", body: json({ email, password }) }),
  logout: () => request<void>("/auth/logout", { method: "POST" }),

  listDocs: () => request<{ owned: DocSummary[]; shared: DocSummary[] }>("/documents"),
  createDoc: () => request<Doc>("/documents", { method: "POST", body: json({}) }),
  getDoc: (id: string) => request<Doc>(`/documents/${id}`),
  updateDoc: (id: string, patch: { title?: string; content?: string; version: number }) =>
    request<Doc>(`/documents/${id}`, { method: "PATCH", body: json(patch) }),
  deleteDoc: (id: string) => request<void>(`/documents/${id}`, { method: "DELETE" }),
  importDoc: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request<Doc>("/documents/import", { method: "POST", body: form });
  },

  listVersions: (id: string) => request<{ versions: Version[] }>(`/documents/${id}/versions`),
  getVersion: (id: string, versionId: number) => request<VersionDetail>(`/documents/${id}/versions/${versionId}`),
  restoreVersion: (id: string, versionId: number, version: number) =>
    request<Doc>(`/documents/${id}/versions/${versionId}/restore`, { method: "POST", body: json({ version }) }),

  listUsers: () => request<{ users: User[] }>("/users"),
  listShares: (id: string) => request<{ shares: Share[] }>(`/documents/${id}/shares`),
  share: (id: string, email: string, role: Share["role"]) =>
    request<{ shares: Share[] }>(`/documents/${id}/shares`, { method: "POST", body: json({ email, role }) }),
  unshare: (id: string, userId: number) =>
    request<{ shares: Share[] }>(`/documents/${id}/shares/${userId}`, { method: "DELETE" }),
};
