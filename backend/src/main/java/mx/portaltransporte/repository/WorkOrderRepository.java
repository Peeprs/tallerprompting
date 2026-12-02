package mx.portaltransporte.repository;

import java.util.Collection;
import java.util.List;
import java.util.UUID;
import mx.portaltransporte.domain.WorkOrder;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

public interface WorkOrderRepository extends JpaRepository<WorkOrder, UUID> {
  Page<WorkOrder> findByStatus(String status, Pageable pageable);
  Page<WorkOrder> findByResponsibleId(UUID responsibleId, Pageable pageable);
  Page<WorkOrder> findByResponsibleIdAndStatus(UUID responsibleId, String status, Pageable pageable);
  Page<WorkOrder> findByClientId(UUID clientId, Pageable pageable);
  Page<WorkOrder> findByClientIdAndStatus(UUID clientId, String status, Pageable pageable);
  boolean existsByVehicleIdAndStatusNotIn(UUID vehicleId, Collection<String> closedStatuses);
  boolean existsByFolio(String folio);
  List<WorkOrder> findByClientIdOrderByCreatedAtDesc(UUID clientId);
}
