package mx.portaltransporte.domain.factory;

import java.math.BigDecimal;
import mx.portaltransporte.domain.WorkOrder;
import mx.portaltransporte.domain.WorkOrderItem;

// Actor: RECEPCIONISTA captura refacciones. Fabrica concreta de WorkOrderItem.
public class WorkOrderItemFactory implements EntityFactory<WorkOrderItem, WorkOrderItemFactory.ItemParams> {
  public record ItemParams(WorkOrder workOrder, short position, String description, int quantity, BigDecimal unitPrice) { }
  @Override public WorkOrderItem create(ItemParams params) {
    return new WorkOrderItem(params.workOrder(), params.position(), params.description(), params.quantity(), params.unitPrice());
  }
}
