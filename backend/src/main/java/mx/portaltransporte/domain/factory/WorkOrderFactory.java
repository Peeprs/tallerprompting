package mx.portaltransporte.domain.factory;

import java.time.LocalDate;
import mx.portaltransporte.domain.ClientRecord;
import mx.portaltransporte.domain.UserAccount;
import mx.portaltransporte.domain.Vehicle;
import mx.portaltransporte.domain.WorkOrder;
import mx.portaltransporte.domain.Workshop;

// Actor: RECEPCIONISTA registra la orden. Fabrica concreta de WorkOrder.
public class WorkOrderFactory implements EntityFactory<WorkOrder, WorkOrderFactory.OrderParams> {
  public record OrderParams(String folio, ClientRecord client, Vehicle vehicle, Workshop workshop, Integer mileageKm, short fuelPercent, String symptoms, LocalDate entryDate, LocalDate exitDate, boolean orderConfirmed, UserAccount receivedBy) { }
  @Override public WorkOrder create(OrderParams params) {
    return new WorkOrder(params.folio(), params.client(), params.vehicle(), params.workshop(), params.mileageKm(), params.fuelPercent(), params.symptoms(), params.entryDate(), params.exitDate(), params.orderConfirmed(), params.receivedBy());
  }
}
