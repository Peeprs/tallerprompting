package mx.portaltransporte.repository;

import jakarta.persistence.LockModeType;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import mx.portaltransporte.domain.UserAccount;
import mx.portaltransporte.domain.WorkOrder;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

public interface WorkOrderRepository extends JpaRepository<WorkOrder, UUID>, JpaSpecificationExecutor<WorkOrder> {
  Page<WorkOrder> findByStatus(String status, Pageable pageable);
  Page<WorkOrder> findByResponsibleId(UUID responsibleId, Pageable pageable);
  Page<WorkOrder> findByResponsibleIdAndStatus(UUID responsibleId, String status, Pageable pageable);
  Page<WorkOrder> findByClientId(UUID clientId, Pageable pageable);
  Page<WorkOrder> findByClientIdAndStatus(UUID clientId, String status, Pageable pageable);
  @Query("select distinct o.responsible.id from WorkOrder o where o.responsible is not null "
    + "and o.status not in :closed and (:orderId is null or o.id <> :orderId)")
  List<UUID> busyMechanicIds(UUID orderId, Collection<String> closed);

  // La disponibilidad exige una lectura actual después de bloquear al mecánico.
  @Lock(LockModeType.PESSIMISTIC_WRITE)
  @Query("select o from WorkOrder o where o.responsible = :mechanic and o.id <> :orderId and o.status not in :closed")
  List<WorkOrder> findOpenOrdersForAssignment(UserAccount mechanic, UUID orderId, Collection<String> closed);

  @Lock(LockModeType.PESSIMISTIC_WRITE)
  @Query("select o from WorkOrder o where o.id = :orderId")
  Optional<WorkOrder> findForQuote(UUID orderId);

  boolean existsByVehicleIdAndStatusNotIn(UUID vehicleId, Collection<String> closedStatuses);
  boolean existsByFolio(String folio);
  List<WorkOrder> findByClientIdOrderByCreatedAtDesc(UUID clientId);
}
