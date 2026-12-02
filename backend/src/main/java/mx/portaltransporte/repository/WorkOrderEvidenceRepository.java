package mx.portaltransporte.repository;

import java.util.List;
import java.util.UUID;
import mx.portaltransporte.domain.WorkOrderEvidence;
import org.springframework.data.jpa.repository.JpaRepository;

public interface WorkOrderEvidenceRepository extends JpaRepository<WorkOrderEvidence, UUID> {
  List<WorkOrderEvidence> findByWorkOrderIdOrderByPositionAsc(UUID workOrderId);
  long countByWorkOrderId(UUID workOrderId);
  void deleteByWorkOrderId(UUID workOrderId);
}
