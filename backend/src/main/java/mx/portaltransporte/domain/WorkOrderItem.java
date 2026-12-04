package mx.portaltransporte.domain;

import jakarta.persistence.*;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Types;
import java.util.UUID;
import org.hibernate.annotations.JdbcTypeCode;

// Actor: RECEPCIONISTA captura refacciones de la cotizacion; ADMINISTRADOR supervisa.
// Renglon de refaccion de una orden. Tecnica: posicion estable y total por linea sin impuestos.
@Entity @Table(name = "work_order_item")
public class WorkOrderItem {
  @Id @JdbcTypeCode(Types.BINARY) private UUID id;
  @ManyToOne(optional = false, fetch = FetchType.LAZY) @JoinColumn(name = "work_order_id") private WorkOrder workOrder;
  @Column(nullable = false) private short position;
  @Column(nullable = false, length = 200) private String description;
  @Column(nullable = false) private int quantity;
  @Column(name = "unit_price", nullable = false, precision = 12, scale = 2) private BigDecimal unitPrice;

  protected WorkOrderItem() { }

  public WorkOrderItem(WorkOrder workOrder, short position, String description, int quantity, BigDecimal unitPrice) {
    this.id = UuidV7.next(); this.workOrder = workOrder; this.position = position; this.description = description;
    this.quantity = quantity; this.unitPrice = unitPrice;
  }

  public WorkOrder getWorkOrder() { return workOrder; }
  public UUID getId() { return id; }
  public short getPosition() { return position; }
  public String getDescription() { return description; }
  public int getQuantity() { return quantity; }
  public BigDecimal getUnitPrice() { return unitPrice; }
  // Total de la linea: cantidad por precio unitario. Actor: sistema. Tecnica: escala monetaria de 2 decimales.
  public BigDecimal getLineTotal() { return unitPrice.multiply(BigDecimal.valueOf(quantity)).setScale(2, RoundingMode.HALF_UP); }
}
