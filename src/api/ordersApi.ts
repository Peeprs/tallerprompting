import { afterCatalogWrite, readCatalog } from './catalogCache';
// Actor: RECEPCIONISTA registra/corrige, ADMINISTRADOR cancela, MECANICO dictamina.
// Cliente HTTP de órdenes de taller. Técnica: mismo origen, cookie de sesión y timeout compartido.
import { fetchWithTimeout, mapStatusError, multipartRequest } from './http';
import { PAGE_SIZE } from '../constants/pagination';

export const ORDER_PAGE_SIZE = PAGE_SIZE;

export type OrderStatus = 'RECIBIDA' | 'EN_DIAGNOSTICO' | 'COTIZADA' | 'ENTREGADA' | 'CANCELADA';

export interface OrderItem {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface EvidenceItem {
  id: string;
  position: number;
  name: string;
  mimeType: string;
}

export interface OrderRow {
  id: string;
  folio: string;
  status: OrderStatus;
  clientId: string;
  clientName: string;
  vehicleId: string;
  plate: string;
  vin: string | null;
  brand: string;
  model: string;
  year: number;
  workshopId: string | null;
  workshopName: string | null;
  mileageKm: number | null;
  fuelPercent: number;
  symptoms: string;
  entryDate: string;
  exitDate: string | null;
  diagnosis: string | null;
  replacedParts: string | null;
  responsibleUserId: string | null;
  responsibleName: string | null;
  receivedByName: string;
  orderConfirmed: boolean;
  transferredAt: string | null;
  quotedAt: string | null;
  deliveredAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  createdAt: string;
  updatedAt: string;
  subtotal: number;
  tax: number;
  total: number;
  items: OrderItem[];
  evidence: EvidenceItem[];
  hasClientSignature: boolean;
  hasBusinessSignature: boolean;
  hasPdf: boolean;
  pdfName: string | null;
}

export interface OrderPage {
  content: OrderRow[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

export interface Mechanic {
  id: string;
  username: string;
}

export interface QuoteLine {
  description: string;
  quantity: number;
  unitPrice: number;
}

const request = async <T>(path: string, init: RequestInit = {}): Promise<T> => {
  const response = await fetchWithTimeout(`/api/v1/${path}`, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    ...init
  });
  if (response.status === 204) return undefined as T;
  if (!response.ok) throw mapStatusError(response.status);
  return response.json() as Promise<T>;
};

const form = (order: Record<string, unknown>, evidence: File[]): FormData => {
  const data = new FormData();
  data.append('order', new Blob([JSON.stringify(order)], { type: 'application/json' }));
  evidence.forEach((file) => data.append('evidence', file));
  return data;
};

// Descarga binaria autenticada del PDF. Actor: sistema. Técnica: blob + enlace temporal.
const download = async (path: string, method: 'GET' | 'POST'): Promise<Blob> => {
  const response = await fetchWithTimeout(`/api/v1/${path}`, { method, credentials: 'include' });
  if (!response.ok) throw mapStatusError(response.status);
  return response.blob();
};

export const ordersApi = {
  list: (page = 1, size = ORDER_PAGE_SIZE, status?: string, clientId?: string, search?: string) => {
    const query = new URLSearchParams({ page: String(page), size: String(size) });
    if (status) query.set('status', status);
    if (clientId) query.set('clientId', clientId);
    if (search) query.set('search', search);
    return readCatalog('orders', query.toString(), () => request<OrderPage>(`orders?${query}`, { method: 'GET' }));
  },
  get: (id: string) => request<OrderRow>(`orders/${id}`, { method: 'GET' }),
  mechanics: (orderId: string) => readCatalog('mechanics', orderId, () => request<Mechanic[]>(`orders/mechanics?orderId=${encodeURIComponent(orderId)}`, { method: 'GET' }), 10_000),
  create: (order: Record<string, unknown>, evidence: File[]) => afterCatalogWrite(multipartRequest<OrderRow>('orders', form(order, evidence), 'POST'), 'orders'),
  update: (id: string, order: Record<string, unknown>) => afterCatalogWrite(request<OrderRow>(`orders/${id}`, { method: 'PUT', body: JSON.stringify(order) }), 'orders'),
  addEvidence: (id: string, files: File[]) => {
    const data = new FormData();
    files.forEach((file) => data.append('evidence', file));
    return afterCatalogWrite(multipartRequest<EvidenceItem[]>(`orders/${id}/evidence`, data, 'POST'), 'orders');
  },
  assignResponsible: (id: string, userId: string) => afterCatalogWrite(request<OrderRow>(`orders/${id}/responsible`, { method: 'PATCH', body: JSON.stringify({ userId }) }), 'orders', 'mechanics'),
  transfer: (id: string, userId: string) => afterCatalogWrite(request<OrderRow>(`orders/${id}/transfer`, { method: 'PATCH', body: JSON.stringify({ userId }) }), 'orders', 'mechanics'),
  diagnosis: (id: string, diagnosis: string, replacedParts: string) => afterCatalogWrite(request<OrderRow>(`orders/${id}/diagnosis`, { method: 'PATCH', body: JSON.stringify({ diagnosis, replacedParts }) }), 'orders'),
  saveQuote: (id: string, items: QuoteLine[]) => afterCatalogWrite(request<OrderRow>(`orders/${id}/quote`, { method: 'PUT', body: JSON.stringify({ items }) }), 'orders'),
  confirmQuote: (id: string) => afterCatalogWrite(request<OrderRow>(`orders/${id}/quote/confirm`, { method: 'PATCH' }), 'orders'),
  saveSignatures: (id: string, clientSignature: string | null, businessSignature: string | null) =>
    afterCatalogWrite(request<OrderRow>(`orders/${id}/signatures`, { method: 'PATCH', body: JSON.stringify({ clientSignature, businessSignature }) }), 'orders'),
  deliver: (id: string, exitDate: string | null) => afterCatalogWrite(request<OrderRow>(`orders/${id}/deliver`, { method: 'PATCH', body: JSON.stringify({ exitDate }) }), 'orders', 'mechanics'),
  cancel: (id: string, reason: string) => afterCatalogWrite(request<OrderRow>(`orders/${id}/cancel`, { method: 'PATCH', body: JSON.stringify({ reason }) }), 'orders', 'mechanics'),
  generatePdf: (id: string) => afterCatalogWrite(download(`orders/${id}/pdf`, 'POST'), 'orders'),
  pdf: (id: string) => download(`orders/${id}/pdf`, 'GET'),
  evidenceUrl: (orderId: string, evidenceId: string) => `/api/v1/orders/${orderId}/evidence/${evidenceId}`
};

// Guarda un blob como archivo descargable. Actor: sistema. Técnica: enlace temporal y revocación.
export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  RECIBIDA: 'Recibida',
  EN_DIAGNOSTICO: 'En diagnóstico',
  COTIZADA: 'Cotizada',
  ENTREGADA: 'Entregada',
  CANCELADA: 'Cancelada'
};

// Requisitos para emitir el PDF. Actor: RECEPCIONISTA. Técnica: espejo de la validación del backend.
export function pdfReadiness(order: OrderRow): { ready: boolean; missing: string[] } {
  const missing: string[] = [];
  if (order.status !== 'COTIZADA' && order.status !== 'ENTREGADA') missing.push('Confirmar la cotización');
  if (!order.items.length) missing.push('Al menos una refacción');
  if (!order.evidence.length) missing.push('Al menos una evidencia');
  if (!order.diagnosis?.trim()) missing.push('Dictamen del experto');
  if (!order.hasClientSignature) missing.push('Firma del cliente');
  if (!order.hasBusinessSignature) missing.push('Firma del negocio');
  return { ready: missing.length === 0, missing };
}
