package mx.portaltransporte.domain.factory;

import mx.portaltransporte.domain.WorkOrder;
import mx.portaltransporte.domain.WorkOrderEvidence;

// Actor: RECEPCIONISTA adjunta evidencia. Fabrica concreta de WorkOrderEvidence.
public class WorkOrderEvidenceFactory implements EntityFactory<WorkOrderEvidence, WorkOrderEvidenceFactory.EvidenceParams> {
  public record EvidenceParams(WorkOrder workOrder, short position, byte[] content, String mimeType, String fileName) { }
  @Override public WorkOrderEvidence create(EvidenceParams params) {
    return new WorkOrderEvidence(params.workOrder(), params.position(), params.content(), params.mimeType(), params.fileName());
  }
}
