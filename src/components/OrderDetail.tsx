// Actor: RECEPCIONISTA corrige y traspasa; ADMINISTRADOR cancela; MECANICO dictamina.
// Detalle de la orden. Técnica: pestañas por etapa, acciones por rol y refresco tras cada mutación.
import { useEffect, useState } from 'react';
import { ORDER_STATUS_LABELS, ordersApi, pdfReadiness, type Mechanic, type OrderRow, type QuoteLine } from '../api/ordersApi';
import type { Notice } from '../types';
import { Icon } from './Icon';
import { SignaturePad } from './SignaturePad';

const money = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });
const date = (value: string | null) => (value ? new Date(`${value}T00:00:00`).toLocaleDateString('es-MX') : 'Pendiente');
const stamp = (value: string | null) => (value ? new Date(value).toLocaleString('es-MX') : 'Sin registro');

type Tab = 'ingreso' | 'diagnostico' | 'cotizacion' | 'cierre';
const tabs: Array<{ id: Tab; label: string }> = [
  { id: 'ingreso', label: 'Ingreso y evidencia' },
  { id: 'diagnostico', label: 'Diagnóstico' },
  { id: 'cotizacion', label: 'Cotización' },
  { id: 'cierre', label: 'Firmas y cierre' }
];

interface Props {
  order: OrderRow;
  roles: string[];
  username: string;
  onClose: () => void;
  onUpdate: (order: OrderRow) => void;
  onNotice: (notice: Notice) => void;
  onAssignRoles?: () => void;
}

export function OrderDetail({ order, roles, username, onClose, onUpdate, onNotice, onAssignRoles }: Props) {
  const [current, setCurrent] = useState(order);
  const [tab, setTab] = useState<Tab>('ingreso');
  const [mechanics, setMechanics] = useState<Mechanic[]>([]);
  const [mechanicsLoaded, setMechanicsLoaded] = useState(false);
  const [responsibleId, setResponsibleId] = useState(order.responsibleUserId ?? '');
  const [diagnosis, setDiagnosis] = useState(order.diagnosis ?? '');
  const [quote, setQuote] = useState<QuoteLine[]>(order.items.map((item) => ({ description: item.description, quantity: item.quantity, unitPrice: item.unitPrice })));
  const [clientSignature, setClientSignature] = useState<string | null>(null);
  const [businessSignature, setBusinessSignature] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [exitDate, setExitDate] = useState(order.exitDate ?? '');
  const [mileage, setMileage] = useState(order.mileageKm == null ? '' : String(order.mileageKm));
  const [fuel, setFuel] = useState(order.fuelPercent);
  const [symptoms, setSymptoms] = useState(order.symptoms);
  const [entryDate, setEntryDate] = useState(order.entryDate);
  const [pending, setPending] = useState(false);

  const canManage = roles.includes('ADMINISTRADOR') || roles.includes('RECEPCIONISTA');
  const isAdmin = roles.includes('ADMINISTRADOR');
  const isMechanic = roles.includes('MECANICO');
  const closed = current.status === 'ENTREGADA' || current.status === 'CANCELADA';
  // Solo el mecánico asignado o el administrador dictaminan.
  const canDiagnose = isAdmin || (isMechanic && current.responsibleName === username);

  useEffect(() => { setCurrent(order); }, [order]);
  useEffect(() => {
    if (!canManage) return;
    void ordersApi.mechanics()
      .then((list) => setMechanics(list))
      .catch(() => undefined)
      .finally(() => setMechanicsLoaded(true));
  }, [canManage]);

  const run = async (action: () => Promise<OrderRow | void>, success: Notice, failure: Notice) => {
    setPending(true);
    let updated: OrderRow | void;
    try {
      updated = await action();
    } catch {
      onNotice(failure);
      setPending(false);
      return;
    }
    // La mutación ya se guardó: el refresco de la lista nunca debe ocultar el éxito.
    if (updated) setCurrent(updated);
    onNotice(success);
    setPending(false);
    if (updated) {
      try { onUpdate(updated); } catch { /* refresco best-effort */ }
    }
  };

  const saveIntake = () => run(
    () => ordersApi.update(current.id, { mileageKm: mileage.trim() === '' ? null : Number(mileage), fuelPercent: fuel, symptoms: symptoms.trim(), entryDate, exitDate: exitDate || null, orderConfirmed: current.orderConfirmed }),
    { kind: 'success', title: 'Datos corregidos', message: 'Los datos de ingreso se actualizaron.' },
    { kind: 'error', title: 'No se pudo corregir', message: 'Verifica las fechas y los datos del ingreso.' }
  );

  const assign = () => run(
    () => ordersApi.assignResponsible(current.id, responsibleId),
    { kind: 'success', title: 'Responsable asignado', message: 'El mecánico quedó vinculado a la orden.' },
    { kind: 'error', title: 'No se pudo asignar', message: 'Elige un usuario con rol de mecánico.' }
  );

  const transfer = () => run(
    () => ordersApi.transfer(current.id, responsibleId),
    { kind: 'success', title: 'Traspaso registrado', message: 'La orden pasó al área de diagnóstico.' },
    { kind: 'error', title: 'No se pudo traspasar', message: 'La orden debe estar recibida y con un mecánico válido.' }
  );

  const saveDiagnosis = () => run(
    () => ordersApi.diagnosis(current.id, diagnosis.trim()),
    { kind: 'success', title: 'Dictamen guardado', message: 'El diagnóstico técnico quedó registrado.' },
    { kind: 'error', title: 'No se pudo guardar', message: 'Solo el mecánico asignado o el administrador pueden dictaminar.' }
  );

  const saveQuote = () => {
    const lines = quote.filter((line) => line.description.trim() !== '');
    return run(
      () => ordersApi.saveQuote(current.id, lines.map((line) => ({ description: line.description.trim(), quantity: line.quantity, unitPrice: line.unitPrice }))),
      { kind: 'success', title: 'Cotización guardada', message: 'Las refacciones quedaron registradas con su IVA.' },
      { kind: 'error', title: 'No se pudo guardar', message: 'Revisa descripción, cantidad y precio de cada refacción.' }
    );
  };

  const confirmQuote = () => {
    const lines = quote.filter((line) => line.description.trim() !== '');
    return run(
      async () => {
        await ordersApi.saveQuote(current.id, lines.map((line) => ({ description: line.description.trim(), quantity: line.quantity, unitPrice: line.unitPrice })));
        return ordersApi.confirmQuote(current.id);
      },
      { kind: 'success', title: 'Cotización confirmada', message: 'La orden quedó cotizada con las refacciones capturadas.' },
      { kind: 'error', title: 'No se pudo confirmar', message: 'La orden debe estar en diagnóstico y tener al menos una refacción válida.' }
    );
  };

  const saveSignatures = () => run(
    () => ordersApi.saveSignatures(current.id, clientSignature, businessSignature),
    { kind: 'success', title: 'Firmas guardadas', message: 'Las firmas quedaron adjuntas a la orden.' },
    { kind: 'error', title: 'No se pudieron guardar', message: 'Captura al menos una firma.' }
  );

  const deliver = () => run(
    () => ordersApi.deliver(current.id, exitDate || null),
    { kind: 'success', title: 'Orden entregada', message: 'La orden quedó cerrada y el vehículo liberado.' },
    { kind: 'error', title: 'No se pudo entregar', message: 'La fecha de salida no puede ser anterior a la entrada.' }
  );

  const cancel = () => run(
    () => ordersApi.cancel(current.id, cancelReason.trim()),
    { kind: 'success', title: 'Orden cancelada', message: 'La cancelación quedó registrada.' },
    { kind: 'error', title: 'No se pudo cancelar', message: 'Solo el administrador cancela órdenes abiertas.' }
  );

  const addEvidence = async (files: File[]) => {
    if (!files.length) return;
    setPending(true);
    try {
      await ordersApi.addEvidence(current.id, files);
      const fresh = await ordersApi.get(current.id);
      setCurrent(fresh);
      onUpdate(fresh);
      onNotice({ kind: 'success', title: 'Evidencia agregada', message: 'Las fotografías se sumaron a la orden.' });
    } catch {
      onNotice({ kind: 'error', title: 'No se pudo adjuntar', message: 'Máximo 6 evidencias de 15 MB en PNG, JPEG o WebP.' });
    } finally { setPending(false); }
  };

  const quoteTotals = quote.reduce((acc, line) => {
    const lineTotal = (Number.isFinite(line.quantity) ? line.quantity : 0) * (Number.isFinite(line.unitPrice) ? line.unitPrice : 0);
    return acc + lineTotal;
  }, 0);
  const quoteTax = quoteTotals * 0.16;
  const readiness = pdfReadiness(current);

  return <div className="modalBackdrop"><section className="recordDialog orderDetail" role="dialog" aria-modal="true" aria-labelledby="orderDetailTitle">
    <button className="iconButton" type="button" aria-label="Cerrar detalle de orden" onClick={onClose}><Icon name="close" /></button>

    <header className="orderHeader">
      <div>
        <p className="eyebrow">Orden de taller</p>
        <h2 id="orderDetailTitle">{current.folio}</h2>
        <p><span className={`statusBadge ${current.status.toLowerCase()}`}>{ORDER_STATUS_LABELS[current.status]}</span> · {current.clientName} · {current.plate}</p>
      </div>
    </header>

    <div className="orderMeta">
      <div><span>Vehículo</span><strong>{current.brand} {current.model} {current.year}</strong></div>
      <div><span>VIN / No. serie</span><strong>{current.vin ?? 'No registrado'}</strong></div>
      <div><span>Taller</span><strong>{current.workshopName ?? 'Sin taller'}</strong></div>
      <div><span>Entrada</span><strong>{date(current.entryDate)}</strong></div>
      <div><span>Responsable</span><strong>{current.responsibleName ?? 'Sin asignar'}</strong></div>
      <div><span>Total cotizado</span><strong>{money.format(Number(current.total))}</strong></div>
    </div>

    {canManage && <p className={readiness.ready ? 'orderReady' : 'orderBlocked'}>{readiness.ready ? 'La orden está lista: genera el PDF desde el botón PDF de la lista.' : `Para generar el PDF desde la lista falta: ${readiness.missing.join(' · ')}.`}</p>}

    <nav className="orderTabs" role="tablist" aria-label="Etapas de la orden">
      {tabs.map((item, index) => <button key={item.id} type="button" role="tab" aria-selected={tab === item.id} className={tab === item.id ? 'orderTab active' : 'orderTab'} onClick={() => setTab(item.id)}>
        <span>{index + 1}</span>{item.label}
      </button>)}
    </nav>

    {tab === 'ingreso' && <div className="orderPanel">
      <section className="orderSection orderSectionFirst"><h3>Datos de ingreso</h3>
        <div className="formRow">
          <label className="field"><span className="fieldLabel">Kilometraje (km)</span><input className="selectInput" type="number" min={0} value={mileage} disabled={!canManage || closed} onChange={(event) => setMileage(event.target.value)} /></label>
          <label className="field"><span className="fieldLabel">Combustible: {fuel}%</span><input type="range" min={0} max={100} step={5} value={fuel} disabled={!canManage || closed} onChange={(event) => setFuel(Number(event.target.value))} /></label>
          <label className="field"><span className="fieldLabel">Entrada</span><input className="selectInput" type="date" value={entryDate} disabled={!canManage || closed} onChange={(event) => setEntryDate(event.target.value)} /></label>
          <label className="field"><span className="fieldLabel">Salida</span><input className="selectInput" type="date" min={entryDate} value={exitDate} disabled={!canManage || closed} onChange={(event) => setExitDate(event.target.value)} /></label>
        </div>
        <label className="field"><span className="fieldLabel">Síntomas reportados</span><textarea className="selectInput" rows={3} maxLength={1200} value={symptoms} disabled={!canManage || closed} onChange={(event) => setSymptoms(event.target.value)} /></label>
        {canManage && !closed && <div className="orderActions"><button type="button" className="secondaryActionBtn" disabled={pending} onClick={() => void saveIntake()}>Corregir datos</button></div>}
      </section>

      <section className="orderSection"><h3>Evidencia fotográfica ({current.evidence.length}/6)</h3>
        <div className="evidenceGrid">{current.evidence.map((item) => <a key={item.id} href={ordersApi.evidenceUrl(current.id, item.id)} target="_blank" rel="noreferrer"><img src={ordersApi.evidenceUrl(current.id, item.id)} alt={item.name} /></a>)}</div>
        {!current.evidence.length && <p className="hint">Sin evidencia adjunta.</p>}
        {canManage && !closed && current.evidence.length < 6 && <label className="field"><span className="fieldLabel">Agregar evidencia</span><input className="selectInput" type="file" accept="image/png,image/jpeg,image/webp" multiple onChange={(event) => void addEvidence(Array.from(event.target.files ?? []).slice(0, 6 - current.evidence.length))} /></label>}
      </section>
    </div>}

    {tab === 'diagnostico' && <div className="orderPanel">
      <section className="orderSection orderSectionFirst"><h3>Asignación y traspaso</h3>
        {mechanicsLoaded && mechanics.length === 0 && <div className="orderEmpty">
          <Icon name="user" size={20} />
          <div><strong>No hay mecánicos disponibles</strong><p>Asigna el rol MECANICO a un usuario para vincularlo como responsable de diagnóstico.</p></div>
          {onAssignRoles && <button type="button" className="secondaryActionBtn" onClick={onAssignRoles}>Ir a Asignar Roles</button>}
        </div>}
        <div className="formRow">
          <label className="field"><span className="fieldLabel">Mecánico responsable</span><select className="selectInput" value={responsibleId} disabled={!canManage || closed || !mechanics.length} onChange={(event) => setResponsibleId(event.target.value)}><option value="">{mechanics.length ? 'Elige un mecánico…' : 'Sin mecánicos con rol asignado'}</option>{mechanics.map((mechanic) => <option key={mechanic.id} value={mechanic.id}>{mechanic.username}</option>)}</select></label>
          <div className="inlineActions">
            <button type="button" className="secondaryActionBtn" disabled={!canManage || closed || !responsibleId || pending} onClick={() => void assign()}>Asignar</button>
            <button type="button" className="primaryButton" disabled={!canManage || closed || !responsibleId || pending || current.status !== 'RECIBIDA'} onClick={() => void transfer()}>Traspasar a diagnóstico</button>
          </div>
        </div>
        <p className="hint">Traspaso interno: {stamp(current.transferredAt)}. Estado actual: {ORDER_STATUS_LABELS[current.status]}.</p>
      </section>

      <section className="orderSection"><h3>Dictamen del experto</h3>
        <label className="field"><span className="fieldLabel">Diagnóstico técnico</span><textarea className="selectInput" rows={6} maxLength={2000} value={diagnosis} disabled={!canDiagnose || closed} onChange={(event) => setDiagnosis(event.target.value)} placeholder="Describe la causa, el trabajo requerido y las observaciones." /></label>
        {canDiagnose && !closed && <div className="orderActions"><button type="button" className="secondaryActionBtn" disabled={pending} onClick={() => void saveDiagnosis()}>Guardar dictamen</button></div>}
      </section>
    </div>}

    {tab === 'cotizacion' && <div className="orderPanel">
      <section className="orderSection orderSectionFirst"><h3>Refacciones y cotización</h3>
        <table className="dataTable quoteTable"><thead><tr><th>Descripción</th><th>Cantidad</th><th>Precio unitario</th><th>Importe</th>{canManage && !closed && <th></th>}</tr></thead><tbody>
          {quote.map((line, index) => <tr key={index}><td><input className="selectInput" value={line.description} disabled={!canManage || closed} maxLength={200} onChange={(event) => setQuote(quote.map((row, i) => i === index ? { ...row, description: event.target.value } : row))} /></td><td><input className="selectInput" type="number" min={1} max={999} value={line.quantity} disabled={!canManage || closed} onChange={(event) => setQuote(quote.map((row, i) => i === index ? { ...row, quantity: Number(event.target.value) } : row))} /></td><td><input className="selectInput" type="number" min={0} step="0.01" value={line.unitPrice} disabled={!canManage || closed} onChange={(event) => setQuote(quote.map((row, i) => i === index ? { ...row, unitPrice: Number(event.target.value) } : row))} /></td><td className="alignRight">{money.format((line.quantity || 0) * (line.unitPrice || 0))}</td>{canManage && !closed && <td className="rowActions"><button type="button" className="iconAction danger" title="Quitar refacción" aria-label="Quitar refacción" onClick={() => setQuote(quote.filter((_, i) => i !== index))}><Icon name="close" size={16} /></button></td>}</tr>)}
          {!quote.length && <tr><td colSpan={canManage && !closed ? 5 : 4} className="hint">Aún no hay refacciones capturadas.</td></tr>}
        </tbody></table>
        {canManage && !closed && <div className="orderActions"><button type="button" className="textButton" onClick={() => setQuote([...quote, { description: '', quantity: 1, unitPrice: 0 }])}><Icon name="plus" size={16} /> Agregar refacción</button></div>}
        <div className="orderTotals"><span>Subtotal: <strong>{money.format(quoteTotals)}</strong></span><span>IVA (16%): <strong>{money.format(quoteTax)}</strong></span><span>Total: <strong>{money.format(quoteTotals + quoteTax)}</strong></span></div>
        {canManage && !closed && (current.status === 'COTIZADA'
          ? <p className="orderReady">Cotización confirmada. Continúa con las firmas y el cierre de la orden.</p>
          : <>
              <div className="orderActions">
                <button type="button" className="secondaryActionBtn" disabled={pending} onClick={() => void saveQuote()}>Guardar cotización</button>
                <button type="button" className="primaryButton" disabled={pending || current.status !== 'EN_DIAGNOSTICO' || !quote.some((line) => line.description.trim() !== '')} title={current.status !== 'EN_DIAGNOSTICO' ? 'Primero traspasa la orden a diagnóstico' : 'Guarda y confirma la cotización'} onClick={() => void confirmQuote()}>{pending ? 'Guardando…' : 'Confirmar cotización'}</button>
                {current.status === 'RECIBIDA' && <button type="button" className="textButton" onClick={() => setTab('diagnostico')}>Ir a diagnóstico</button>}
              </div>
              {current.status === 'RECIBIDA' && <p className="hint">Para confirmar la cotización, primero asigna el mecánico y traspasa la orden a diagnóstico.</p>}
              {current.status === 'EN_DIAGNOSTICO' && <p className="hint">Al confirmar se guardan las refacciones capturadas y la orden pasa a Cotizada.</p>}
            </>)}
        <p className="hint">Cotización registrada: {money.format(Number(current.subtotal))} + IVA {money.format(Number(current.tax))} = <strong>{money.format(Number(current.total))}</strong>.</p>
      </section>
    </div>}

    {tab === 'cierre' && <div className="orderPanel">
      {canManage && <section className="orderSection orderSectionFirst"><h3>Requisitos para generar el PDF</h3>
        <ul className="orderChecklist">
          <li className={current.status === 'COTIZADA' || current.status === 'ENTREGADA' ? 'done' : ''}><Icon name={current.status === 'COTIZADA' || current.status === 'ENTREGADA' ? 'check' : 'close'} size={15} /> Cotización confirmada</li>
          <li className={current.items.length ? 'done' : ''}><Icon name={current.items.length ? 'check' : 'close'} size={15} /> Al menos una refacción</li>
          <li className={current.evidence.length ? 'done' : ''}><Icon name={current.evidence.length ? 'check' : 'close'} size={15} /> Al menos una evidencia</li>
          <li className={current.diagnosis?.trim() ? 'done' : ''}><Icon name={current.diagnosis?.trim() ? 'check' : 'close'} size={15} /> Dictamen del experto</li>
          <li className={current.hasClientSignature ? 'done' : ''}><Icon name={current.hasClientSignature ? 'check' : 'close'} size={15} /> Firma del cliente</li>
          <li className={current.hasBusinessSignature ? 'done' : ''}><Icon name={current.hasBusinessSignature ? 'check' : 'close'} size={15} /> Firma del negocio</li>
        </ul>
      </section>}

      <section className="orderSection"><h3>Firmas</h3>
        {canManage && !closed ? <div className="formRow">
          <SignaturePad label={current.hasClientSignature ? 'Firma del cliente (ya registrada)' : 'Firma del cliente'} value={clientSignature} onChange={setClientSignature} />
          <SignaturePad label={current.hasBusinessSignature ? 'Firma del negocio (ya registrada)' : 'Firma del negocio'} value={businessSignature} onChange={setBusinessSignature} />
        </div> : <div className="signatureStatus">
          <span>Cliente: {current.hasClientSignature ? 'firmada' : 'pendiente'}</span>
          <span>Negocio: {current.hasBusinessSignature ? 'firmada' : 'pendiente'}</span>
        </div>}
        {canManage && !closed && <div className="orderActions"><button type="button" className="secondaryActionBtn" disabled={pending || (!clientSignature && !businessSignature)} onClick={() => void saveSignatures()}>Guardar firmas</button></div>}
      </section>

      <section className="orderSection"><h3>Entrega del vehículo</h3>
        <div className="formRow">
          <label className="field"><span className="fieldLabel">Fecha de salida</span><input className="selectInput" type="date" min={entryDate} value={exitDate} disabled={!canManage || closed} onChange={(event) => setExitDate(event.target.value)} /></label>
          {canManage && !closed && <div className="inlineActions"><button type="button" className="primaryButton" disabled={pending} onClick={() => void deliver()}>Entregar orden</button></div>}
        </div>
        {current.deliveredAt && <p className="hint">Entregada el {stamp(current.deliveredAt)}.</p>}
      </section>

      {isAdmin && !closed && <section className="orderSection"><h3>Cancelación</h3>
        <label className="field"><span className="fieldLabel">Motivo de cancelación</span><input className="selectInput" maxLength={280} value={cancelReason} onChange={(event) => setCancelReason(event.target.value)} placeholder="Describe el motivo" /></label>
        <div className="orderActions"><button type="button" className="textButton danger" disabled={pending || !cancelReason.trim()} onClick={() => void cancel()}>Cancelar orden</button></div>
      </section>}

      {(current.cancelledAt || closed) && <section className="orderSection"><h3>Registro de cierre</h3>
        {current.deliveredAt && <p className="hint">Entrega: {stamp(current.deliveredAt)}.</p>}
        {current.cancelledAt && <p className="hint">Cancelación: {stamp(current.cancelledAt)}. Motivo: {current.cancelReason}</p>}
        <p className="hint">Estado final: {ORDER_STATUS_LABELS[current.status]}.</p>
      </section>}
    </div>}
  </section></div>;
}
