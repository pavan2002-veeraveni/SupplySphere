export interface ApiEnvelope<T> {
  success: boolean;
  message: string;
  data: T;
  meta: {
    requestId: string;
    pagination?: {
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    };
  };
  error?: {
    code: string;
    details: unknown[];
  };
}

export interface SessionUser {
  id: string;
  organizationId: string;
  email: string;
  firstName: string;
  lastName: string;
  roles: string[];
  permissions: string[];
  plantIds: string[];
  warehouseIds: string[];
  supplierId: string | null;
  approvalLimit: number;
}
