package mx.portaltransporte.domain.factory;

import java.time.LocalDate;
import mx.portaltransporte.domain.WorkOrderFolio;

// Actor: sistema genera el folio diario. Fabrica concreta de WorkOrderFolio.
public class WorkOrderFolioFactory implements EntityFactory<WorkOrderFolio, LocalDate> {
  @Override public WorkOrderFolio create(LocalDate date) { return new WorkOrderFolio(date); }
}
