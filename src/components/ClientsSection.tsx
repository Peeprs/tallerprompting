// Actor: RECEPCIONISTA o ADMINISTRADOR gestionan clientes; TRANSPORTISTA solo consulta.
// Administracion de clientes con paginacion validada. Tecnica: pagina base 1 con 10 registros,
// cache-aside de paginas en memoria con eviccion al mutar (skill de cacheo).
import { useEffect, useRef, useState } from 'react';
import { CLIENT_PAGE_SIZE, recordsApi, type ClientItem, type ClientPage } from '../api/recordsApi';
import { workshopsApi, type StatusItem } from '../api/workshopsApi';
import type { Notice } from '../types';
import { isValidPage } from '../utils/validation';
import { trackEvent } from '../telemetry';
import { ClientDialog } from './ClientDialog';
import { ConfirmDialog } from './ConfirmDialog';
import { Icon } from './Icon';
import { Pager } from './Pager';

export function ClientsSection({ canMutate, onNotice }: { canMutate: boolean; onNotice: (notice: Notice) => void }) {
  const [page, setPage] = useState<ClientPage | null>(null);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const requestNumber = useRef(0);
  const [current, setCurrent] = useState(1);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<ClientItem | null>(null);
  const [confirmStatus, setConfirmStatus] = useState<{ client: ClientItem; code: 'ACTIVO' | 'BAJA' } | null>(null);
  const [statuses, setStatuses] = useState<StatusItem[]>([]);
  const [pending, setPending] = useState(false);
  const [exportPending, setExportPending] = useState(false);
  const loadPage = async (requested: number) => {
    const total = page?.totalPages ?? 0;
    if (!isValidPage(requested, total)) return;
    const request = ++requestNumber.current;
    setPending(true);
    try {
      const fresh = await recordsApi.listClients(requested, CLIENT_PAGE_SIZE, false, search);
      if (request !== requestNumber.current) return;
      setPage(fresh);
      setCurrent(requested);
    } catch {
      if (request !== requestNumber.current) return;
      onNotice({ kind: 'error', title: 'Sin acceso', message: 'No se pudo cargar la página de clientes.' });
    } finally {
      if (request === requestNumber.current) setPending(false);
    }
  };

  // Carga inicial y catalogo de estatus. Actor: sistema. Tecnica: una lectura por recurso.
  useEffect(() => {
    workshopsApi.listStatuses()
      .then(setStatuses)
      .catch(() => onNotice({ kind: 'error', title: 'Sin catálogo', message: 'No se pudo cargar el estatus.' }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void loadPage(1);
    return () => { requestNumber.current += 1; };
    // La consulta aplicada reinicia la paginación.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  // Recarga tras mutar. Actor: sistema. Tecnica: evicta y vuelve a la pagina actual (o la primera).
  const reload = (target = current) => {
    void loadPage(Math.max(1, target));
  };

  // Exporta todas las páginas autorizadas a un libro XLSX. Actor: usuario con acceso a clientes.
  const exportClients = async () => {
    setExportPending(true);
    try {
      const allClients = await recordsApi.listAllClients();
      const { createClientsWorkbook } = await import('../utils/clientExcel');
      const workbook = createClientsWorkbook(allClients);
      const url = URL.createObjectURL(workbook);
      const link = document.createElement('a');
      link.href = url;
      link.download = `clientes-${new Date().toISOString().slice(0, 10)}.xlsx`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      trackEvent('clients.export.completed', { 'clients.count': allClients.length, 'file.format': 'xlsx' });
      onNotice({ kind: 'success', title: 'Exportación lista', message: `Se descargó el archivo Excel con ${allClients.length} clientes.` });
    } catch {
      trackEvent('clients.export.failed', { 'error.type': 'client_export_error' }, 'error');
      onNotice({ kind: 'error', title: 'No se pudo exportar', message: 'Verifica tu sesión e intenta descargar el archivo nuevamente.' });
    } finally {
      setExportPending(false);
    }
  };

  const patchClient = (client: ClientItem) => {
    requestNumber.current += 1;
    setPending(false);
    setPage((previous) => previous && { ...previous,
      content: previous.content.map((row) => row.id === client.id ? client : row)
    });
  };

  // Da de baja o reactiva con el catalogo global. Actor: RECEPCIONISTA o ADMINISTRADOR.
  const changeStatus = async (client: ClientItem, code: 'ACTIVO' | 'BAJA') => {
    const statusId = statuses.find((item) => item.code === code)?.id;
    if (!statusId) {
      onNotice({ kind: 'error', title: 'Sin catálogo', message: 'No se encontró el estatus en el catálogo.' });
      return;
    }
    try {
      const updated = await recordsApi.changeClientStatus(client.id, statusId);
      onNotice({
        kind: 'success',
        title: code === 'BAJA' ? 'Cliente dado de baja' : 'Cliente reactivado',
        message: `El cliente ${client.name} quedó ${code === 'BAJA' ? 'dado de baja' : 'reactivado'}.`
      });
      setConfirmStatus(null);
      patchClient(updated);
    } catch {
      setConfirmStatus(null);
      onNotice({ kind: 'error', title: 'No se pudo cambiar el estatus', message: 'Verifica tu sesión e intenta de nuevo.' });
    }
  };

  const clients = page?.content ?? [];
  const totalPages = page?.totalPages ?? 0;
  const totalElements = page?.totalElements ?? 0;

  return <section className="rolesSection">
    {canMutate && <div><button className="primaryButton" onClick={() => { setEditing(null); setShowForm(true); }}><Icon name="people" size={18} /> Registrar cliente</button></div>}
    {canMutate && (showForm || editing) && <ClientDialog initial={editing ?? undefined} onNotice={onNotice} onClose={() => { setShowForm(false); setEditing(null); }} onSaved={(saved) => {
      setShowForm(false);
      setEditing(null);
      if (saved && editing?.name === saved.name && !search) patchClient(saved);
      else reload(editing && !search ? current : 1);
    }} />}
    <article className="dataCard">
      <div className="tableHeader"><h3>Clientes registrados ({totalElements})</h3>
        <div className="clientTableTools">{totalPages > 0 && <p className="hint">Página {current} de {totalPages}</p>}<button type="button" className="exportButton" disabled={exportPending || pending || (!search && totalElements === 0)} onClick={() => void exportClients()}>{exportPending ? 'Preparando Excel…' : 'Exportar todos a Excel'}</button></div></div>
      <form className="catalogSearch" role="search" onSubmit={(event) => {
        event.preventDefault();
        setSearch(searchInput.trim());
      }}>
        <label className="field"><span className="fieldLabel">Nombre o contacto</span>
          <input className="selectInput" type="search" maxLength={120} value={searchInput} onChange={(event) => setSearchInput(event.target.value)} />
        </label>
        <button type="submit" className="rowAction">Buscar</button>
      </form>
      <div className="catalogTableScroll" role="region" tabIndex={0} aria-label="Listado de clientes">
      <table className="dataTable"><thead><tr><th>Nombre del cliente</th><th>Medios de contacto</th><th>Taller registrado</th><th>Estatus</th>{canMutate && <th>Acciones</th>}</tr></thead><tbody>
        {clients.map((client) => {
          const principal = client.contacts.find((contact) => contact.primary) ?? client.contacts[0];
          const rest = client.contacts.filter((contact) => contact !== principal);
          const inactive = client.statusCode !== 'ACTIVO';
          return <tr key={client.id} className={inactive ? 'rowInactive' : undefined}>
            <td><strong>{client.name}</strong></td>
            <td><span className="contactPrincipal">{principal?.value}</span>
              {rest.map((contact, index) => <span key={index} className="contactSecondary">{contact.name ? `${contact.name} · ` : ''}{contact.value}</span>)}
            </td>
            <td>{client.workshopName || 'Sin taller'}</td>
            <td><span className={`statusBadge ${inactive ? 'inactive' : 'active'}`}>{client.statusLabel || client.statusCode}</span></td>
            {canMutate && <td className="rowActions">
              <button type="button" className="iconAction" title="Editar" aria-label={`Editar ${client.name}`} onClick={() => { setEditing(client); setShowForm(false); }}><Icon name="eye" size={17} /></button>
              {inactive
                ? <button type="button" className="iconAction" title="Reactivar" aria-label={`Reactivar ${client.name}`} onClick={() => setConfirmStatus({ client, code: 'ACTIVO' })}><Icon name="check" size={17} /></button>
                : <button type="button" className="iconAction danger" title="Dar de baja" aria-label={`Dar de baja ${client.name}`} onClick={() => setConfirmStatus({ client, code: 'BAJA' })}><Icon name="lock" size={17} /></button>}
            </td>}
          </tr>;
        })}
      </tbody></table>
      </div>
      {!clients.length && !pending && <p className="hint">{search ? 'No hay clientes que coincidan con la búsqueda.' : 'Aún no hay clientes. Regístralos con el botón superior.'}</p>}
      {pending && <p className="hint">Cargando página…</p>}
      <Pager current={current} totalPages={totalPages} label="Paginación de clientes" onPage={(number) => void loadPage(number)} />
      {confirmStatus && <ConfirmDialog
        title={confirmStatus.code === 'BAJA' ? 'Dar de baja al cliente' : 'Reactivar al cliente'}
        target={`${confirmStatus.code === 'BAJA' ? 'el cliente' : 'al cliente'} ${confirmStatus.client.name}`}
        confirmLabel={confirmStatus.code === 'BAJA' ? 'Dar de baja' : 'Reactivar'}
        onConfirm={() => void changeStatus(confirmStatus.client, confirmStatus.code)}
        onCancel={() => setConfirmStatus(null)} />}
    </article>
  </section>;
}
