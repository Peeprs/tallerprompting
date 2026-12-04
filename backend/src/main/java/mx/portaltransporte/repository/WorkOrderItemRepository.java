package mx.portaltransporte.repository;

import java.util.List;
import java.util.UUID;
import mx.portaltransporte.domain.WorkOrderItem;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

public interface WorkOrderItemRepository extends JpaRepository<WorkOrderItem, UUID> {
  List<WorkOrderItem> findByWorkOrderIdOrderByPositionAsc(UUID workOrderId);
  List<WorkOrderItem> findByWorkOrderIdInOrderByPositionAsc(List<UUID> workOrderIds);
  @Modifying
  @Query("delete from WorkOrderItem i where i.workOrder.id = :workOrderId")
  void deleteByWorkOrderId(UUID workOrderId);
}
