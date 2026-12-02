package mx.portaltransporte.domain;

import jakarta.persistence.*;
import java.sql.Types;
import java.util.UUID;
import org.hibernate.annotations.JdbcTypeCode;

// Actor: RECEPCIONISTA adjunta evidencia de la recepcion.
// Evidencia fotografica de la orden. Tecnica: imagen binaria con posicion estable.
@Entity @Table(name = "work_order_evidence")
public class WorkOrderEvidence {
  @Id @JdbcTypeCode(Types.BINARY) private UUID id;
  @ManyToOne(optional = false, fetch = FetchType.LAZY) @JoinColumn(name = "work_order_id") private WorkOrder workOrder;
  @Column(nullable = false) private short position;
  @JdbcTypeCode(Types.LONGVARBINARY) @Column(name = "evidence_blob", nullable = false) private byte[] evidenceBlob;
  @Column(name = "evidence_mime", nullable = false, length = 40) private String evidenceMime;
  @Column(name = "evidence_name", nullable = false, length = 160) private String evidenceName;

  protected WorkOrderEvidence() { }

  public WorkOrderEvidence(WorkOrder workOrder, short position, byte[] evidenceBlob, String evidenceMime, String evidenceName) {
    this.id = UuidV7.next(); this.workOrder = workOrder; this.position = position;
    this.evidenceBlob = evidenceBlob; this.evidenceMime = evidenceMime; this.evidenceName = evidenceName;
  }

  public UUID getId() { return id; }
  public WorkOrder getWorkOrder() { return workOrder; }
  public short getPosition() { return position; }
  public byte[] getEvidenceBlob() { return evidenceBlob; }
  public String getEvidenceMime() { return evidenceMime; }
  public String getEvidenceName() { return evidenceName; }
}
