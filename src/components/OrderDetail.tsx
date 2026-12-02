// Actor: RECEPCIONISTA corrige y traspasa; ADMINISTRADOR cancela; MECANICO dictamina.
// Detalle de la orden. Técnica: acciones condicionadas por rol y estado, con refresco tras cada mutación.
import { useEffect, useState } from 'react';
import { ORDER_STATUS_LABELS, ordersApi, saveBlob, type Mechanic, type OrderRow, type QuoteLine } from '../api/ordersApi';
import type { Notice } from '../types';
import { Icon } from './Icon';
import { SignaturePad } from './SignaturePad';

const money = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });
const date = (value: string | null) => (value ? new Date(`${value}T00:00:00`).toLocaleDateString('es-MX') : 'Pendiente');
const stamp = (value: string | null) => (value ? new Date(value).toLocaleString('es-MX') : 'Sin registro');

interface Props {
  order: OrderRow;
  roles: string[];
  username: string;
  onClose: () => void;
  onUpdate: (order: OrderRow) => void;
  onNotice: (notice: Notice) => void;
}

export function OrderDetail({ order, roles, username, onClose, onUpdate, onNotice }: Props) {
  const [current, setCurrent] = useState(order);
  const [mechanics, setMechanics] = useState<Mechanic[]>([]);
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
    void ordersApi.mechanics().then(setMechanics).catch(() => undefined);
  }, [canManage]);

  const run = async (action: () => Promise<OrderRow | void>, success: Notice, failure: Notice) => {
    setPending(true);
    try {
      const updated = await action();
      if (updated) { setCurrent(updated); onUpdate(updated); }
      onNotice(success);
    } catch {
      onNotice(failure);
    } finally { setPending(false); }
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

  const confirmQuote = () => run(
    () => ordersApi.confirmQuote(current.id),
    { kind: 'success', title: 'Cotización confirmada', message: 'La orden quedó cotizada.' },
    { kind: 'error', title: 'No se pudo confirmar', message: 'La orden debe estar en diagnóstico y tener refacciones.' }
  );

  const saveSignatures = () => run(
    () => ordersApi.saveSignatures(current.id, clientSignature, businessSignature),
    { kind: 'success', title: 'Firmas guardadas', message: 'Las firmas quedaron adjuntas a la orden.' },
    { kind: 'error', title: 'No se pudieron guardar', message: 'Captura al menos una firma.' }
  );

  const generatePdf = async () => {
    setPending(true);
    try {
      const blob = await ordersApi.generatePdf(current.id);
      saveBlob(blob, `orden-${current.folio}.pdf`);
      const fresh = await ordersApi.get(current.id);
      setCurrent(fresh);
      onUpdate(fresh);
      onNotice({ kind: 'success', title: 'PDF generado', message: 'El documento quedó en el histórico del cliente.' });
    } catch {
      onNotice({ kind: 'error', title: 'No se pudo generar', message: 'Revisa la sesión e intenta de nuevo.' });
    } finally { setPending(false); }
  };

  const downloadPdf = async () => {
    setPending(true);
    try { saveBlob(await ordersApi.pdf(current.id), `orden-${current.folio}.pdf`); }
    catch { onNotice({ kind: 'error', title: 'PDF no disponible', message: 'Genera el PDF antes de descargarlo.' }); }
    finally { setPending(false); }
  };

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

  return <div className="modalBackdrop"><section className="recordDialog orderDetail" role="dialog" aria-modal="true" aria-labelledby="orderDetailTitle">
    <button className="iconButton" type="button" aria-label="Cerrar detalle de orden" onClick={onClose}><Icon name="close" /></button>
    <header><p className="eyebrow">Orden de taller</p><h2 id="orderDetailTitle">{current.folio}</h2><p><span className={`statusBadge ${current.status.toLowerCase()}`}>{ORDER_STATUS_LABELS[current.status]}</span> · {current.clientName} · {current.plate}</p></header>

    <div className="orderMeta">
      <div><span>Vehículo</span><strong>{current.brand} {current.model} {current.year}</strong></div>
      <div><span>VIN / No. serie</span><strong>{current.vin ?? 'No registrado'}</strong></div>
      <div><span>Taller</span><strong>{current.workshopName ?? 'Sin taller'}</strong></div>
      <div><span>Recibió</span><strong>{current.receivedByName}</strong></div>
      <div><span>Entrada</span><strong>{date(current.entryDate)}</strong></div>
      <div><span>Salida</span><strong>{date(current.exitDate)}</strong></div>
      <div><span>Responsable de diagnóstico</span><strong>{current.responsibleName ?? 'Sin asignar'}</strong></div>
      <div><span>Traspaso interno</span><strong>{stamp(current.transferredAt)}</strong></div>
    </div>

    <section className="orderSection"><h3>Datos de ingreso</h3>
      <div className="formRow">
        <label className="field"><span className="fieldLabel">Kilometraje (km)</span><input className="selectInput" type="number" min={0} value={mileage} disabled={!canManage || closed} onChange={(event) => setMileage(event.target.value)} /></label>
        <label className="field"><span className="fieldLabel">Combustible: {fuel}%</span><input type="range" min={0} max={100} step={5} value={fuel} disabled={!canManage || closed} onChange={(event) => setFuel(Number(event.target.value))} /></label>
        <label className="field"><span className="fieldLabel">Entrada</span><input className="selectInput" type="date" value={entryDate} disabled={!canManage || closed} onChange={(event) => setEntryDate(event.target.value)} /></label>
        <label className="field"><span className="fieldLabel">Salida</span><input className="selectInput" type="date" min={entryDate} value={exitDate} disabled={!canManage || closed} onChange={(event) => setExitDate(event.target.value)} /></label>
      </div>
      <label className="field"><span className="fieldLabel">Síntomas reportados</span><textarea className="selectInput" rows={2} maxLength={1200} value={symptoms} disabled={!canManage || closed} onChange={(event) => setSymptoms(event.target.value)} /></label>
      {canManage && !closed && <div className="orderActions"><button type="button" className="secondaryActionBtn" disabled={pending} onClick={() => void saveIntake()}>Corregir datos</button></div>}
    </section>

    <section className="orderSection"><h3>Evidencia ({current.evidence.length}/6)</h3>
      <div className="evidenceGrid">{current.evidence.map((item) => <a key={item.id} href={ordersApi.evidenceUrl(current.id, item.id)} target="_blank" rel="noreferrer"><img src={ordersApi.evidenceUrl(current.id, item.id)} alt={item.name} /></a>)}</div>
      {!current.evidence.length && <p className="hint">Sin evidencia adjunta.</p>}
      {canManage && !closed && <label className="field"><span className="fieldLabel">Agregar evidencia (máx. 6 acumuladas)</span><input className="selectInput" type="file" accept="image/png,image/jpeg,image/webp" multiple onChange={(event) => void addEvidence(Array.from(event.target.files ?? []))} /></label>}
    </section>

    <section className="orderSection"><h3>Asignación y traspaso</h3>
      <div className="formRow">
        <label className="field"><span className="fieldLabel">Mecánico responsable</span><select className="selectInput" value={responsibleId} disabled={!canManage || closed} onChange={(event) => setResponsibleId(event.target.value)}><option value="">Elige un mecánico…</option>{mechanics.map((mechanic) => <option key={mechanic.id} value={mechanic.id}>{mechanic.username}</option>)}</select></label>
        <div className="inlineActions">
          <button type="button" className="secondaryActionBtn" disabled={!canManage || closed || !responsibleId || pending} onClick={() => void assign()}>Asignar</button>
          <button type="button" className="primaryButton" disabled={!canManage || closed || !responsibleId || pending || current.status !== 'RECIBIDA'} onClick={() => void transfer()}>Traspasar a diagnóstico</button>
        </div>
      </div>
    </section>

    <section className="orderSection"><h3>Diagnóstico técnico</h3>
      <label className="field"><span className="fieldLabel">Dictamen del experto</span><textarea className="selectInput" rows={3} maxLength={2000} value={diagnosis} disabled={!canDiagnose || closed} onChange={(event) => setDiagnosis(event.target.value)} /></label>
      {canDiagnose && !closed && <div className="orderActions"><button type="button" className="secondaryActionBtn" disabled={pending} onClick={() => void saveDiagnosis()}>Guardar dictamen</button></div>}
    </section>

    <section className="orderSection"><h3>Refacciones y cotización</h3>
      <table className="dataTable quoteTable"><thead><tr><th>Descripción</th><th>Cantidad</th><th>Precio unitario</th><th>Importe</th>{canManage && !closed && <th></th>}</tr></thead><tbody>
        {quote.map((line, index) => <tr key={index}><td><input className="selectInput" value={line.description} disabled={!canManage || closed} maxLength={200} onChange={(event) => setQuote(quote.map((row, i) => i === index ? { ...row, description: event.target.value } : row))} /></td><td><input className="selectInput" type="number" min={1} max={999} value={line.quantity} disabled={!canManage || closed} onChange={(event) => setQuote(quote.map((row, i) => i === index ? { ...row, quantity: Number(event.target.value) } : row))} /></td><td><input className="selectInput" type="number" min={0} step="0.01" value={line.unitPrice} disabled={!canManage || closed} onChange={(event) => setQuote(quote.map((row, i) => i === index ? { ...row, unitPrice: Number(event.target.value) } : row))} /></td><td className="alignRight">{money.format((line.quantity || 0) * (line.unitPrice || 0))}</td>{canManage && !closed && <td className="rowActions"><button type="button" className="iconAction danger" title="Quitar refacción" aria-label="Quitar refacción" onClick={() => setQuote(quote.filter((_, i) => i !== index))}><Icon name="close" size={16} /></button></td>}</tr>)}
        {!quote.length && <tr><td colSpan={canManage && !closed ? 5 : 4} className="hint">Aún no hay refacciones capturadas.</td></tr>}
      </tbody></table>
      {canManage && !closed && <div className="orderActions"><button type="button" className="textButton" onClick={() => setQuote([...quote, { description: '', quantity: 1, unitPrice: 0 }])}><Icon name="plus" size={16} /> Agregar refacción</button></div>}
      <div className="orderTotals"><span>Subtotal: <strong>{money.format(quoteTotals)}</strong></span><span>IVA (16%): <strong>{money.format(quoteTax)}</strong></span><span>Total: <strong>{money.format(quoteTotals + quoteTax)}</strong></span></div>
      {canManage && !closed && <div className="orderActions"><button type="button" className="secondaryActionBtn" disabled={pending} onClick={() => void saveQuote()}>Guardar cotización</button><button type="button" className="primaryButton" disabled={pending || current.status !== 'EN_DIAGNOSTICO'} onClick={() => void confirmQuote()}>Confirmar cotización</button></div>}
    </section>

    <section className="orderSection"><h3>Firmas</h3>
      <div className="formRow">
        <SignaturePad label={current.hasClientSignature ? 'Firma del cliente (ya registrada)' : 'Firma del cliente'} value={clientSignature} onChange={setClientSignature} />
        <SignaturePad label={current.hasBusinessSignature ? 'Firma del negocio (ya registrada)' : 'Firma del negocio'} value={businessSignature} onChange={setBusinessSignature} />
      </div>
      {canManage && !closed && <div className="orderActions"><button type="button" className="secondaryActionBtn" disabled={pending || (!clientSignature && !businessSignature)} onClick={() => void saveSignatures()}>Guardar firmas</button></div>}
    </section>

    <section className="orderSection"><h3>Documento y cierre</h3>
      <div className="orderActions">
        <button type="button" className="primaryButton" disabled={!canManage || pending} onClick={() => void generatePdf()}>Generar PDF</button>
        {current.hasPdf && <button type="button" className="secondaryActionBtn" disabled={pending} onClick={() => void downloadPdf()}>Descargar PDF</button>}
        {canManage && !closed && <button type="button" className="secondaryActionBtn" disabled={pending} onClick={() => void deliver()}>Entregar orden</button>}
        {isAdmin && !closed && <button type="button" className="textButton danger" disabled={pending} onClick={() => void cancel()}>Cancelar orden</button>}
      </div>
      {isAdmin && !closed && <label className="field"><span className="fieldLabel">Motivo de cancelación</span><input className="selectInput" maxLength={280} value={cancelReason} onChange={(event) => setCancelReason(event.target.value)} placeholder="Describe el motivo" /></label>}
      {current.cancelledAt && <p className="hint">Cancelada el {stamp(current.cancelledAt)}: {current.cancelReason}</p>}
      <p className="hint">Cotización guardada: {money.format(Number(current.subtotal))} + IVA {money.format(Number(current.tax))} = {money.format(Number(current.total))}. Estado: {ORDER_STATUS_LABELS[current.status]}.</p>
    </section>
  </section></div>;
}
