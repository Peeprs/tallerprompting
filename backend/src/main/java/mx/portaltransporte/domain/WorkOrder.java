package mx.portaltransporte.domain;

import jakarta.persistence.*;
import java.sql.Types;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;
import mx.portaltransporte.orders.WorkOrderPolicy;
import org.hibernate.annotations.JdbcTypeCode;

// Actor: RECEPCIONISTA registra y corrige; ADMINISTRADOR cancela; MECANICO dictamina.
// Orden de taller. Tecnica: folio unico, estados controlados, evidencia, firmas y PDF adjuntos.
@Entity @Table(name = "work_order")
public class WorkOrder {
  @Id @JdbcTypeCode(Types.BINARY) private UUID id;
  @Column(nullable = false, unique = true, length = 24) private String folio;
  @ManyToOne(optional = false, fetch = FetchType.LAZY) @JoinColumn(name = "client_id") private ClientRecord client;
  @ManyToOne(optional = false, fetch = FetchType.LAZY) @JoinColumn(name = "vehicle_id") private Vehicle vehicle;
  @ManyToOne(fetch = FetchType.LAZY) @JoinColumn(name = "workshop_id") private Workshop workshop;
  @Column(nullable = false, length = 24) private String status;
  @Column(name = "mileage_km") private Integer mileageKm;
  @Column(name = "fuel_percent", nullable = false) private short fuelPercent;
  @Column(nullable = false, length = 1200) private String symptoms;
  @Column(name = "entry_date", nullable = false) private LocalDate entryDate;
  @Column(name = "exit_date") private LocalDate exitDate;
  @Column(length = 2000) private String diagnosis;
  @Column(name = "replaced_parts", length = 2000) private String replacedParts;
  @ManyToOne(fetch = FetchType.LAZY) @JoinColumn(name = "responsible_user_id") private UserAccount responsible;
  @ManyToOne(optional = false, fetch = FetchType.LAZY) @JoinColumn(name = "received_by_id") private UserAccount receivedBy;
  @Column(name = "order_confirmed", nullable = false) private boolean orderConfirmed;
  @JdbcTypeCode(Types.LONGVARBINARY) @Column(name = "client_signature_blob") private byte[] clientSignature;
  @Column(name = "client_signature_mime", length = 40) private String clientSignatureMime;
  @JdbcTypeCode(Types.LONGVARBINARY) @Column(name = "business_signature_blob") private byte[] businessSignature;
  @Column(name = "business_signature_mime", length = 40) private String businessSignatureMime;
  @JdbcTypeCode(Types.LONGVARBINARY) @Column(name = "pdf_blob") private byte[] pdfBlob;
  @Column(name = "pdf_name", length = 160) private String pdfName;
  @Column(name = "transferred_at") private Instant transferredAt;
  @Column(name = "quoted_at") private Instant quotedAt;
  @Column(name = "delivered_at") private Instant deliveredAt;
  @Column(name = "cancelled_at") private Instant cancelledAt;
  @Column(name = "cancel_reason", length = 280) private String cancelReason;
  @Column(name = "created_at", nullable = false) private Instant createdAt;
  @Column(name = "updated_at", nullable = false) private Instant updatedAt;

  protected WorkOrder() { }

  // Crea una orden confirmada y ligada a cliente/vehiculo. Actor: RECEPCIONISTA. Tecnica: nace RECIBIDA.
  public WorkOrder(String folio, ClientRecord client, Vehicle vehicle, Workshop workshop, Integer mileageKm, short fuelPercent, String symptoms, LocalDate entryDate, LocalDate exitDate, boolean orderConfirmed, UserAccount receivedBy) {
    this.id = UuidV7.next(); this.folio = folio; this.client = client; this.vehicle = vehicle; this.workshop = workshop;
    this.status = WorkOrderPolicy.STATUS_RECEIVED; this.mileageKm = mileageKm; this.fuelPercent = fuelPercent; this.symptoms = symptoms;
    this.entryDate = entryDate; this.exitDate = exitDate; this.orderConfirmed = orderConfirmed; this.receivedBy = receivedBy;
    this.createdAt = Instant.now(); this.updatedAt = this.createdAt;
  }

  public UUID getId() { return id; }
  public String getFolio() { return folio; }
  public ClientRecord getClient() { return client; }
  public Vehicle getVehicle() { return vehicle; }
  public Workshop getWorkshop() { return workshop; }
  public String getStatus() { return status; }
  public Integer getMileageKm() { return mileageKm; }
  public short getFuelPercent() { return fuelPercent; }
  public String getSymptoms() { return symptoms; }
  public LocalDate getEntryDate() { return entryDate; }
  public LocalDate getExitDate() { return exitDate; }
  public String getReplacedParts() { return replacedParts; }
  public String getDiagnosis() { return diagnosis; }
  public UserAccount getResponsible() { return responsible; }
  public UserAccount getReceivedBy() { return receivedBy; }
  public boolean isOrderConfirmed() { return orderConfirmed; }
  public byte[] getClientSignature() { return clientSignature; }
  public String getClientSignatureMime() { return clientSignatureMime; }
  public byte[] getBusinessSignature() { return businessSignature; }
  public String getBusinessSignatureMime() { return businessSignatureMime; }
  public byte[] getPdfBlob() { return pdfBlob; }
  public String getPdfName() { return pdfName; }
  public Instant getTransferredAt() { return transferredAt; }
  public Instant getQuotedAt() { return quotedAt; }
  public Instant getDeliveredAt() { return deliveredAt; }
  public Instant getCancelledAt() { return cancelledAt; }
  public String getCancelReason() { return cancelReason; }
  public Instant getCreatedAt() { return createdAt; }
  public Instant getUpdatedAt() { return updatedAt; }
  public boolean isClosed() { return WorkOrderPolicy.CLOSED_STATUSES.contains(status); }

  // Corrige datos de ingreso. Actor: RECEPCIONISTA. Tecnica: solo mientras la orden siga abierta.
  public void updateIntake(Integer mileageKm, short fuelPercent, String symptoms, LocalDate entryDate, LocalDate exitDate, boolean orderConfirmed) {
    this.mileageKm = mileageKm; this.fuelPercent = fuelPercent; this.symptoms = symptoms;
    this.entryDate = entryDate; this.exitDate = exitDate; this.orderConfirmed = orderConfirmed; touch();
  }

  // Asigna el responsable que recibira el vehiculo. Actor: RECEPCIONISTA. Tecnica: no traspasa por si sola.
  public void assignResponsible(UserAccount user) { this.responsible = user; touch(); }

  // Registra la entrega interna al area de diagnostico. Actor: RECEPCIONISTA. Tecnica: fecha y responsable.
  public void transferToDiagnosis(UserAccount user) {
    this.responsible = user; this.status = WorkOrderPolicy.STATUS_DIAGNOSIS; this.transferredAt = Instant.now(); touch();
  }

  // Guarda el dictamen del experto. Actor: MECANICO asignado o ADMINISTRADOR. Tecnica: sin cambiar de estado.
  public void setDiagnosis(String diagnosis, String replacedParts) {
    this.diagnosis = diagnosis == null ? null : diagnosis.trim();
    if (replacedParts != null) this.replacedParts = replacedParts.isBlank() ? null : replacedParts.trim();
    touch();
  }

  // Confirma la cotizacion de refacciones. Actor: RECEPCIONISTA. Tecnica: estado COTIZADA y fecha.
  public void confirmQuote() { this.status = WorkOrderPolicy.STATUS_QUOTED; this.quotedAt = Instant.now(); touch(); }

  // Cierra la orden como entregada. Actor: RECEPCIONISTA. Tecnica: fija fecha de salida real.
  public void deliver(LocalDate exitDate) {
    this.status = WorkOrderPolicy.STATUS_DELIVERED; this.exitDate = exitDate; this.deliveredAt = Instant.now(); touch();
  }

  // Cancela la orden. Actor: solo ADMINISTRADOR. Tecnica: conserva el registro con motivo y fecha.
  public void cancel(String reason) {
    this.status = WorkOrderPolicy.STATUS_CANCELLED; this.cancelReason = reason == null ? null : reason.trim();
    this.cancelledAt = Instant.now(); touch();
  }

  // Adjunta firmas del cliente y del negocio. Actor: RECEPCIONISTA. Tecnica: imagen binaria con mime.
  public void setSignatures(byte[] client, String clientMime, byte[] business, String businessMime) {
    if (client != null) { this.clientSignature = client; this.clientSignatureMime = clientMime; }
    if (business != null) { this.businessSignature = business; this.businessSignatureMime = businessMime; }
    touch();
  }

  // Guarda el PDF definitivo de la orden. Actor: RECEPCIONISTA. Tecnica: queda adjunto al historico.
  public void setPdf(byte[] pdf, String name) { this.pdfBlob = pdf; this.pdfName = name; touch(); }

  private void touch() { this.updatedAt = Instant.now(); }
}
