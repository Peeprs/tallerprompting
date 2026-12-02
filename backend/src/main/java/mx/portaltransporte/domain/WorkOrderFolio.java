package mx.portaltransporte.domain;

import jakarta.persistence.*;
import java.time.LocalDate;

// Actor: sistema genera el folio diario de las ordenes.
// Contador diario de folios. Tecnica: fecha como llave y bloqueo pesimista en el repositorio.
@Entity @Table(name = "work_order_folio")
public class WorkOrderFolio {
  @Id @Column(name = "seq_date", nullable = false) private LocalDate seqDate;
  @Column(name = "last_number", nullable = false) private int lastNumber;

  protected WorkOrderFolio() { }

  public WorkOrderFolio(LocalDate seqDate) { this.seqDate = seqDate; this.lastNumber = 0; }

  public LocalDate getSeqDate() { return seqDate; }
  public int getLastNumber() { return lastNumber; }
  // Reserva el siguiente consecutivo del dia. Actor: sistema. Tecnica: incremento controlado por transaccion.
  public int nextNumber() { this.lastNumber = this.lastNumber + 1; return this.lastNumber; }
}
