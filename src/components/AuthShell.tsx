import type { ReactNode } from 'react';
import type { LoginDesign } from './LoginForm';
import { Icon } from './Icon';

export function AuthShell({ children, design = 'classic' }: { children: ReactNode; design?: LoginDesign }) {
  const workshop = design === 'workshop';
  return <main className={workshop ? "authPage workshopLogin" : "authPage"}>
    <aside className="brandPanel">
      <a className="brand" href="#inicio" aria-label="Portal de Transporte, inicio"><span className="brandMark"><Icon name="car" size={25} /></span><span>Portal de Transporte</span></a>
      {workshop ? <div className="workshopEntrance">
        <h1>Portal <br />del taller</h1>
        <p>Clientes, vehículos y órdenes de servicio.</p>
        <div className="workshopDoor" aria-hidden="true"><Icon name="car" size={92} /></div>
      </div> : <div className="brandContent">
        <p className="eyebrow">Gestión segura</p>
        <h1>Información clara para cada trayecto.</h1>
        <p>Administra clientes, vehículos y acceso del equipo desde un lugar protegido y fácil de usar.</p>
      </div>}
      <div className="securityNote"><Icon name="shield" size={19} /><span>Acceso protegido y controlado por roles.</span></div>
    </aside>
    <section className="formPanel">{children}</section>
  </main>;
}
