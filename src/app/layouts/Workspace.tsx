import { useEffect, useMemo, useRef, useState } from 'react';
import type { AuthResponse } from '../../types';
import { trackEvent } from '../../telemetry';
import { Icon } from '../../components/Icon';
import { ClientsSection } from '../../components/ClientsSection';
import { RolesSection } from '../../components/RolesSection';
import { VehiclesSection } from '../../components/VehiclesSection';
import { WorkshopSection } from '../../components/WorkshopSection';
import { OrdersSection } from '../../components/OrdersSection';
import type { Notice } from '../../types';

type Section = 'summary' | 'clients' | 'vehicles' | 'workshops' | 'orders' | 'users';
// Etiquetas de navegacion. Tecnica: sin ids en URL, estado en memoria por rol.
const sectionLinks: Record<Section, string> = {
  summary: 'resumen', orders: 'ordenes', clients: 'clientes', vehicles: 'vehiculos', workshops: 'talleres', users: 'roles'
};

const labels: Record<Section, string> = { summary: 'Resumen', clients: 'Clientes', vehicles: 'Vehículos', workshops: 'Talleres', orders: 'Órdenes', users: 'Asignar Roles' };

// Area privada por rol. Actor: ADMINISTRADOR muta talleres y roles; RECEPCIONISTA registra clientes y vehiculos.
// Tecnica: sin cuenta no se renderiza (guard en App), sesion por cookie HttpOnly.
export function Workspace({ account, onLogout, onNotice, loggingOut }: { account: AuthResponse; onLogout: () => void; loggingOut: boolean; onNotice: (notice: Notice) => void }) {
  const previousSection = useRef<Section | null>(null);
  // Permisos por rol asignado. Tecnica: la UI oculta, el servidor autoriza (403 = modal sin permiso).
  const canManageUsers = account.roles.includes('ADMINISTRADOR');
  const canRegisterRecords = canManageUsers || account.roles.includes('RECEPCIONISTA');
  // Solo ADMINISTRADOR muta talleres. Tecnica: recepcionista ve activos para asociar clientes.
  const canMutateWorkshops = canManageUsers;
  // MECANICO solo ve sus ordenes asignadas. Tecnica: el servidor restringe la consulta.
  const isMechanic = account.roles.includes('MECANICO');
  const canViewOrders = canRegisterRecords || isMechanic;
  // Icono por seccion. Actor: sistema. Tecnica: solo SVG, sin emojis.
  const sectionIcon = (option: Section) =>
    option === 'clients' ? <Icon name="people" /> : option === 'vehicles' ? <Icon name="car" /> : option === 'workshops' ? <Icon name="wrench" /> : option === 'orders' ? <Icon name="clipboard" /> : <Icon name="shield" />;
  // Opciones visibles segun rol. Tecnica: TRANSPORTISTA consulta, MECANICO solo ordenes.
  const options = useMemo(() => {
    if (isMechanic && !canRegisterRecords) return ['summary', 'orders'] as Section[];
    if (!canRegisterRecords) return ['summary', 'clients', 'vehicles', 'workshops'] as Section[];
    return ['summary', 'orders', 'clients', 'vehicles', 'workshops', ...(canManageUsers ? ['users'] : [])] as Section[];
  }, [isMechanic, canRegisterRecords, canManageUsers]);
  const [section, setSection] = useState<Section>(() => {
    const requested = new URLSearchParams(window.location.search).get('seccion');
    return options.find((option) => sectionLinks[option] === requested) ?? 'summary';
  });
  const showingOrders = section === 'orders' && canViewOrders;

  const navigate = (target: Section) => {
    const url = new URL(window.location.href);
    url.searchParams.set('seccion', sectionLinks[target]);
    window.history.replaceState(null, '', url);
    setSection(target);
  };

  useEffect(() => {
    if (previousSection.current === section) return;
    previousSection.current = section;
    trackEvent('ui.navigation', { section, roles_count: account.roles.length });
  }, [section, account.roles.length]);

  return <main className={showingOrders ? "workspace workshopOrders" : "workspace"}>
    <aside className="sidebar"><a className="brand" href="#inicio"><span className="brandMark"><Icon name="car" size={22} /></span><span>Portal de Transporte</span></a>
      <nav aria-label="Navegación principal">{options.map(option => <button key={option} className={section === option ? 'navItem active' : 'navItem'} aria-current={section === option ? 'page' : undefined} onClick={() => navigate(option)}>{sectionIcon(option)}{labels[option]}</button>)}</nav>
      <div className="accountBox"><strong>{account.displayName}</strong><span>{account.roles.join(' · ')}</span><button className="textButton" disabled={loggingOut} onClick={onLogout}>{loggingOut ? 'Cerrando sesión…' : 'Cerrar sesión'}</button></div>
    </aside>
    <section className="workspaceContent"><header className="workspaceHeader"><div>{!showingOrders && <p className="eyebrow">Área autorizada</p>}<h1>{labels[section]}</h1></div></header>
      {section === 'summary' && <section className="overview">
        <div className="welcome"><h2>Hola, {account.displayName}.</h2><span>Elige la sección que necesitas.</span></div>
        {options.filter((option) => option !== 'summary').map((option) => <article key={option}>
          {sectionIcon(option)}
          <h3><button type="button" className="inlineButton" onClick={() => navigate(option)}>{labels[option]}</button></h3>
        </article>)}
      </section>}
      {showingOrders && <OrdersSection roles={account.roles} username={account.displayName} onNotice={onNotice} onAssignRoles={canManageUsers ? () => navigate('users') : undefined} />}
      {section === 'users' && canManageUsers && <RolesSection onNotice={onNotice} />}
      {section === 'vehicles' && <VehiclesSection canMutate={canRegisterRecords} onNotice={onNotice} />}
      {section === 'workshops' && <WorkshopSection canMutate={canMutateWorkshops} onNotice={onNotice} />}
      {section === 'clients' && (canRegisterRecords ? <ClientsSection canMutate={canRegisterRecords} onNotice={onNotice} /> : <section className="emptyState"><div><Icon name="people" size={34} /></div><h2>Sin permiso</h2><p>Tu rol no puede registrar clientes.</p></section>)}
    </section>
  </main>;
}
