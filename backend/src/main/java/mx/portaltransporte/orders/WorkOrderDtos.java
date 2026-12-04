package mx.portaltransporte.orders;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public final class WorkOrderDtos {
  private WorkOrderDtos() { }

  // Alta de orden: cliente y vehiculo ligados, ingreso y confirmacion. Actor: RECEPCIONISTA.
  public record CreateOrderRequest(@NotNull UUID clientId, @NotNull UUID vehicleId, @Min(0) Integer mileageKm,
    @NotNull @Min(0) @Max(100) Integer fuelPercent, @NotBlank @Size(max = 1200) String symptoms,
    @NotNull LocalDate entryDate, LocalDate exitDate, boolean orderConfirmed) { }

  // Correccion de datos de ingreso. Actor: RECEPCIONISTA.
  public record UpdateOrderRequest(@Min(0) Integer mileageKm, @NotNull @Min(0) @Max(100) Integer fuelPercent,
    @NotBlank @Size(max = 1200) String symptoms, @NotNull LocalDate entryDate, LocalDate exitDate, boolean orderConfirmed) { }

  // Refaccion de la cotizacion. Actor: RECEPCIONISTA. Tecnica: cantidad y precio unitario.
  public record OrderItemRequest(@NotBlank @Size(max = 200) String description,
    @NotNull @Min(1) @Max(WorkOrderPolicy.MAX_QUANTITY) Integer quantity,
    @NotNull @DecimalMin("0.00") @DecimalMax("9999999.99") @Digits(integer = 10, fraction = 2) BigDecimal unitPrice) { }

  // Cotizacion completa 1..N. Tecnica: reemplaza el conjunto anterior.
  public record QuoteRequest(@NotNull @Size(max = WorkOrderPolicy.MAX_ITEMS) List<@Valid OrderItemRequest> items) { }

  // Responsable del area de diagnostico. Actor: RECEPCIONISTA.
  public record ResponsibleRequest(@NotNull UUID userId) { }
  // Dictamen del experto. Actor: MECANICO asignado o ADMINISTRADOR.
  public record DiagnosisRequest(@Size(max = 2000) String diagnosis, @Size(max = 2000) String replacedParts) { }
  // Cancelacion con motivo. Actor: solo ADMINISTRADOR.
  public record CancelRequest(@NotBlank @Size(max = 280) String reason) { }
  // Entrega final al cliente. Actor: RECEPCIONISTA. Tecnica: fija la fecha de salida real.
  public record DeliverRequest(LocalDate exitDate) { }
  // Firmas como data URL. Actor: RECEPCIONISTA. Tecnica: al menos una firma requerida.
  public record SignatureRequest(String clientSignature, String businessSignature) { }

  // Renglon de cotizacion resuelto. Actor: sistema.
  public record OrderItemResponse(UUID id, String description, int quantity, BigDecimal unitPrice, BigDecimal lineTotal) { }
  // Metadatos de evidencia (sin binario). Actor: sistema.
  public record EvidenceResponse(UUID id, short position, String name, String mimeType) { }
  // Mecanico disponible para asignar. Actor: RECEPCIONISTA. Tecnica: solo id y usuario.
  public record MechanicResponse(UUID id, String username) { }

  // Orden completa con totales y adjuntos. Actor: sistema.
  public record OrderResponse(UUID id, String folio, String status, UUID clientId, String clientName,
    UUID vehicleId, String plate, String vin, String brand, String model, short year,
    UUID workshopId, String workshopName, Integer mileageKm, short fuelPercent, String symptoms,
    LocalDate entryDate, LocalDate exitDate, String diagnosis, String replacedParts, UUID responsibleUserId, String responsibleName,
    String receivedByName, boolean orderConfirmed, Instant transferredAt, Instant quotedAt, Instant deliveredAt,
    Instant cancelledAt, String cancelReason, Instant createdAt, Instant updatedAt,
    BigDecimal subtotal, BigDecimal tax, BigDecimal total, List<OrderItemResponse> items,
    List<EvidenceResponse> evidence, boolean hasClientSignature, boolean hasBusinessSignature,
    boolean hasPdf, String pdfName) { }

  // Pagina validada. Actor: sistema.
  public record OrderPageResponse(List<OrderResponse> content, int page, int size, long totalElements, int totalPages) { }
}
