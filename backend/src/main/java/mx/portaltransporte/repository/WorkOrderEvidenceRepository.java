package mx.portaltransporte.repository;

import java.util.List;
import java.util.UUID;
import mx.portaltransporte.domain.WorkOrderEvidence;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface WorkOrderEvidenceRepository extends JpaRepository<WorkOrderEvidence, UUID> {
  List<WorkOrderEvidence> findByWorkOrderIdOrderByPositionAsc(UUID workOrderId);
  interface EvidenceMetadata {
    UUID getOrderId();
    UUID getId();
    short getPosition();
    String getName();
    String getMimeType();
  }

  @Query("select e.workOrder.id as orderId, e.id as id, e.position as position, "
    + "e.evidenceName as name, e.evidenceMime as mimeType from WorkOrderEvidence e "
    + "where e.workOrder.id in :workOrderIds order by e.position")
  List<EvidenceMetadata> findMetadata(List<UUID> workOrderIds);

  long countByWorkOrderId(UUID workOrderId);
  void deleteByWorkOrderId(UUID workOrderId);
}
