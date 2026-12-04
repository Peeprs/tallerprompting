import { SearchableSelect } from './SearchableSelect';
// Actor: ADMINISTRADOR y RECEPCIONISTA gestionan; MECANICO consulta las asignadas.
// Sección de órdenes de taller. Técnica: paginación validada, filtro por estado, acciones explícitas y detalle modal.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ORDER_PAGE_SIZE, ORDER_STATUS_LABELS, ordersApi, pdfReadiness, saveBlob, type OrderPage, type OrderRow, type OrderStatus } from '../api/ordersApi';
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
  const [status, setStatus] = useState(() => {
    const initial = new URLSearchParams(window.location.search).get('estado');
    return statuses.find((value) => value === initial) ?? '';
  });
  const [search, setSearch] = useState('');
  const [searchInput, setSearchInput] = useState(search);
  const [loadFailed, setLoadFailed] = useState(false);
  const requestNumber = useRef(0);
  const [showForm, setShowForm] = useState(false);
  const [showPdfChecklist, setShowPdfChecklist] = useState(false);
  const [selected, setSelected] = useState<OrderRow | null>(null);
  const [pending, setPending] = useState(false);
  const [pdfPending, setPdfPending] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<OrderRow | null>(null);

  const canManage = roles.includes('ADMINISTRADOR') || roles.includes('RECEPCIONISTA');
  const isAdmin = roles.includes('ADMINISTRADOR');

  const load = useCallback(async (requested: number) => {
    const request = ++requestNumber.current;
    setPending(true);
    setLoadFailed(false);
    try {
      const fresh = await ordersApi.list(requested, ORDER_PAGE_SIZE, status || undefined, undefined, search || undefined);
      if (request !== requestNumber.current) return;
      setPage(fresh);
      setCurrent(requested);
    } catch {
      if (request === requestNumber.current) setLoadFailed(true);
    } finally {
      if (request === requestNumber.current) setPending(false);
    }
  }, [search, status]);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (status) url.searchParams.set('estado', status);
    else url.searchParams.delete('estado');
    window.history.replaceState(null, '', url);
    void load(1);
    return () => { requestNumber.current += 1; };
  }, [load, status]);

  const reload = (target = current) => { void load(target); };
  const patchOrder = (updated: OrderRow) => {
    setPage((previous) => {
      if (!previous) return previous;
      if (status && updated.status !== status) return {
        ...previous,
        totalElements: Math.max(0, previous.totalElements - 1),
        content: previous.content.filter((row) => row.id !== updated.id)
      };
      return { ...previous, content: previous.content.map((row) => row.id === updated.id ? updated : row) };
    });
    if (status && updated.status !== status) reload(1);
  };

  const refresh = (updated: OrderRow) => {
    setSelected(updated);
    patchOrder(updated);
  };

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
      setPage((previous) => previous && { ...previous, content: previous.content.map((row) => row.id === order.id ? { ...row, hasPdf: true } : row) });
    } catch {
      onNotice({ kind: 'error', title: 'No se pudo generar', message: 'Verifica que la cotización esté confirmada y que tenga refacciones, evidencia y diagnóstico.' });
    } finally { setPdfPending(null); }
  };

  const closed = (order: OrderRow) => order.status === 'ENTREGADA' || order.status === 'CANCELADA';

  const orders = page?.content ?? [];
  const totalPages = page?.totalPages ?? 0;
  const totalElements = page?.totalElements ?? 0;

  return <section className="rolesSection">
    <div className="clientTableTools">
      <form className="ordersSearch" role="search" onSubmit={(event) => {
        event.preventDefault();
        setSearch(searchInput.trim());
      }}>
        <label className="field"><span className="fieldLabel">Folio o placa</span><input className="selectInput" type="search" maxLength={32} value={searchInput} onChange={(event) => setSearchInput(event.target.value)} /></label>
        <button className="rowAction" type="submit">Buscar</button>
      </form>
      <SearchableSelect id="ordersStatus" label="Filtrar por estado" value={status}
        onChange={(value) => setStatus(statuses.find((status) => status === value) ?? '')}
        options={statuses.map((value) => ({ value, label: ORDER_STATUS_LABELS[value] }))} placeholder="Todas" clearLabel="Todas" />
      {canManage && <button className="primaryButton" onClick={() => setShowForm(true)}><Icon name="clipboard" size={18} /> Registrar recepción</button>}
    </div>
    {showForm && <OrderDialog onNotice={onNotice} onClose={() => setShowForm(false)} onSaved={(order) => {
      setShowForm(false);
      if (current !== 1 || !page || pending) { reload(1); return; }
      if ((status && status !== order.status) || (search && ![order.folio, order.plate].some((value) => value.toUpperCase().includes(search.toUpperCase())))) return;
      setPage({ ...page, totalElements: page.totalElements + 1, totalPages: Math.ceil((page.totalElements + 1) / ORDER_PAGE_SIZE),
        content: [order, ...page.content.filter((row) => row.id !== order.id)].slice(0, ORDER_PAGE_SIZE) });
    }} />}
    <article className="dataCard" aria-busy={pending}>
      <div className="tableHeader"><h3>Órdenes de taller ({totalElements})</h3>{totalPages > 0 && <p className="hint">Página {current} de {totalPages}</p>}</div>
      <div className="ordersTableScroll" role="region" tabIndex={0} aria-label="Listado de órdenes">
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
            <button type="button" className="rowAction" title="Abrir orden" onClick={() => { setShowPdfChecklist(false); setSelected(order); }}><Icon name="eye" size={16} /> Abrir</button>
            {canManage && order.status !== 'CANCELADA' && <button type="button" className="rowAction primary" title={pdfReadiness(order).ready ? 'Generar PDF' : `Falta: ${pdfReadiness(order).missing.join(', ')}`} disabled={pdfPending !== null} onClick={() => {
              if (pdfReadiness(order).ready) void generatePdf(order);
              else { setShowPdfChecklist(true); setSelected(order); }
            }}><Icon name="file" size={16} /> {pdfPending === order.id ? 'Generando…' : pdfReadiness(order).ready ? 'PDF' : 'Requisitos PDF'}</button>}
            {isAdmin && !closed(order) && <button type="button" className="rowAction danger" title="Cancelar orden" onClick={() => setCancelTarget(order)}>Cancelar</button>}
          </td>
        </tr>)}
      </tbody></table>
      </div>
      {loadFailed && <div role="status" className="ordersLoadStatus">No se pudo cargar la lista. <button type="button" className="rowAction" onClick={() => reload(1)}>Reintentar</button></div>}
      {!orders.length && !pending && !loadFailed && <p className="hint">{status || search ? 'No hay órdenes que coincidan con los filtros.' : 'Aún no hay órdenes registradas o asignadas a tu usuario.'}</p>}
      {pending && <p className="hint" role="status">Cargando órdenes…</p>}
      <Pager current={current} totalPages={totalPages} label="Paginación de órdenes" onPage={(number) => { if (!pending && isValidPage(number, totalPages)) void load(number); }} />
    </article>
    {selected && <OrderDetail order={selected} initialTab={showPdfChecklist ? 'cierre' : 'ingreso'} roles={roles} username={username} onClose={() => setSelected(null)} onUpdate={refresh} onNotice={onNotice} onAssignRoles={onAssignRoles} />}
    {cancelTarget && <CancelOrderDialog order={cancelTarget} onClose={() => setCancelTarget(null)} onCancelled={(updated) => { setCancelTarget(null); patchOrder(updated); }} onNotice={onNotice} />}
  </section>;
}
