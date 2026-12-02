// Actor: ADMINISTRADOR y RECEPCIONISTA gestionan; MECANICO consulta las asignadas.
// Sección de órdenes de taller. Técnica: paginación validada, filtro por estado, acciones explícitas y detalle modal.
import { useEffect, useState } from 'react';
import { ORDER_STATUS_LABELS, ordersApi, pdfReadiness, saveBlob, type OrderPage, type OrderRow, type OrderStatus } from '../api/ordersApi';
import type { Notice } from '../types';
import { isValidPage } from '../utils/validation';
import { CancelOrderDialog } from './CancelOrderDialog';
import { Icon } from './Icon';
import { OrderDetail } from './OrderDetail';
import { OrderDialog } from './OrderDialog';
import { Pager } from './Pager';

const statuses: OrderStatus[] = ['RECIBIDA', 'EN_DIAGNOSTICO', 'COTIZADA', 'ENTREGADA', 'CANCELADA'];
const money = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });
const shortDate = (value: string | null) => (value ? new Date(`${value}T00:00:00`).toLocaleDateString('es-MX') : 'Pendiente');

interface Props {
  roles: string[];
  username: string;
  onNotice: (notice: Notice) => void;
  onAssignRoles?: () => void;
}

export function OrdersSection({ roles, username, onNotice, onAssignRoles }: Props) {
  const [page, setPage] = useState<OrderPage | null>(null);
  const [current, setCurrent] = useState(1);
  const [status, setStatus] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [selected, setSelected] = useState<OrderRow | null>(null);
  const [pending, setPending] = useState(false);
  const [pdfPending, setPdfPending] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<OrderRow | null>(null);

  const canManage = roles.includes('ADMINISTRADOR') || roles.includes('RECEPCIONISTA');
  const isAdmin = roles.includes('ADMINISTRADOR');

  // Carga una página validada. Actor: sistema. Técnica: reinicia a la primera al cambiar el filtro.
  const load = async (requested: number) => {
    const total = page?.totalPages ?? 0;
    if (!isValidPage(requested, total)) return;
    setPending(true);
    try {
      const fresh = await ordersApi.list(requested, 10, status || undefined);
      setPage(fresh);
      setCurrent(requested);
    } catch {
      onNotice({ kind: 'error', title: 'Sin acceso', message: 'No se pudo cargar la página de órdenes.' });
    } finally { setPending(false); }
  };

  useEffect(() => { void load(1); }, [status]);

  const reload = (target = current) => { void load(Math.max(1, target)); };
  const refresh = (updated: OrderRow) => { setSelected(updated); reload(current); };

  // Genera y descarga el PDF desde la fila. Actor: ADMINISTRADOR o RECEPCIONISTA.
  const generatePdf = async (order: OrderRow) => {
    const readiness = pdfReadiness(order);
    if (!readiness.ready) {
      onNotice({ kind: 'error', title: 'PDF incompleto', message: `Falta: ${readiness.missing.join(', ')}.` });
      return;
    }
    setPdfPending(order.id);
    try {
      saveBlob(await ordersApi.generatePdf(order.id), `orden-${order.folio}.pdf`);
      onNotice({ kind: 'success', title: 'PDF generado', message: `El documento de ${order.folio} quedó descargado y en el histórico.` });
      reload(current);
    } catch {
      onNotice({ kind: 'error', title: 'No se pudo generar', message: 'Completa refacciones, diagnóstico y firmas antes de reintentar.' });
    } finally { setPdfPending(null); }
  };

  const closed = (order: OrderRow) => order.status === 'ENTREGADA' || order.status === 'CANCELADA';

  const orders = page?.content ?? [];
  const totalPages = page?.totalPages ?? 0;
  const totalElements = page?.totalElements ?? 0;

  return <section className="rolesSection">
    <div className="clientTableTools">
      <label className="field"><span className="fieldLabel">Filtrar por estado</span><select className="selectInput" value={status} onChange={(event) => { setPage(null); setStatus(event.target.value); }}><option value="">Todas</option>{statuses.map((item) => <option key={item} value={item}>{ORDER_STATUS_LABELS[item]}</option>)}</select></label>
      {canManage && <button className="primaryButton" onClick={() => setShowForm(true)}><Icon name="clipboard" size={18} /> Registrar recepción</button>}
    </div>
    {showForm && <OrderDialog onNotice={onNotice} onClose={() => setShowForm(false)} onSaved={() => { setShowForm(false); setPage(null); reload(1); }} />}
    <article className="dataCard">
      <div className="tableHeader"><h3>Órdenes de taller ({totalElements})</h3>{totalPages > 0 && <p className="hint">Página {current} de {totalPages}</p>}</div>
      <table className="dataTable"><thead><tr><th>Folio</th><th>Estado</th><th>Cliente</th><th>Vehículo</th><th>Entrada</th><th>Responsable</th><th>Total</th><th>Acciones</th></tr></thead><tbody>
        {orders.map((order) => <tr key={order.id}>
          <td><strong>{order.folio}</strong></td>
          <td><span className={`statusBadge ${order.status.toLowerCase()}`}>{ORDER_STATUS_LABELS[order.status]}</span></td>
          <td>{order.clientName}</td>
          <td>{order.plate} · {order.brand} {order.model}</td>
          <td>{shortDate(order.entryDate)}</td>
          <td>{order.responsibleName ?? 'Sin asignar'}</td>
          <td>{money.format(Number(order.total))}</td>
          <td className="rowActions">
            <button type="button" className="rowAction" title="Abrir orden" onClick={() => setSelected(order)}><Icon name="eye" size={16} /> Abrir</button>
            {canManage && <button type="button" className="rowAction primary" title={pdfReadiness(order).ready ? 'Generar PDF' : `Falta: ${pdfReadiness(order).missing.join(', ')}`} disabled={pdfPending === order.id || !pdfReadiness(order).ready} onClick={() => void generatePdf(order)}><Icon name="file" size={16} /> {pdfPending === order.id ? 'Generando…' : 'PDF'}</button>}
            {isAdmin && !closed(order) && <button type="button" className="rowAction danger" title="Cancelar orden" onClick={() => setCancelTarget(order)}>Cancelar</button>}
          </td>
        </tr>)}
      </tbody></table>
      {!orders.length && !pending && <p className="hint">Aún no hay órdenes registradas o asignadas a tu usuario.</p>}
      {pending && <p className="hint">Cargando órdenes…</p>}
      <Pager current={current} totalPages={totalPages} label="Paginación de órdenes" onPage={(number) => void load(number)} />
    </article>
    {selected && <OrderDetail order={selected} roles={roles} username={username} onClose={() => setSelected(null)} onUpdate={refresh} onNotice={onNotice} onAssignRoles={onAssignRoles} />}
    {cancelTarget && <CancelOrderDialog order={cancelTarget} onClose={() => setCancelTarget(null)} onCancelled={() => { setCancelTarget(null); reload(current); }} onNotice={onNotice} />}
  </section>;
}
