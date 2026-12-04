package mx.portaltransporte.repository;

import java.util.List;
import java.util.UUID;
import mx.portaltransporte.domain.WorkOrderItem;
import org.springframework.data.jpa.repository.JpaRepository;

public interface WorkOrderItemRepository extends JpaRepository<WorkOrderItem, UUID> {
  List<WorkOrderItem> findByWorkOrderIdOrderByPositionAsc(UUID workOrderId);
  List<WorkOrderItem> findByWorkOrderIdInOrderByPositionAsc(List<UUID> workOrderIds);
  void deleteByWorkOrderId(UUID workOrderId);
}
