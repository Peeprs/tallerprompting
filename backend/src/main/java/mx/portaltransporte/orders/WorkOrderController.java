package mx.portaltransporte.orders;

import jakarta.validation.Valid;
import java.nio.charset.StandardCharsets;
import java.security.Principal;
import java.util.List;
import java.util.UUID;
import org.springframework.http.*;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

// Actor: RECEPCIONISTA registra/corrige, ADMINISTRADOR cancela, MECANICO dictamina.
// Rutas de ordenes con UUID opacos. Tecnica: permisos por rol y folio generado en servidor.
@RestController @RequestMapping("/api/v1")
public class WorkOrderController {
  private final WorkOrderService service;
  public WorkOrderController(WorkOrderService service) { this.service = service; }

  // Registra la recepcion con evidencia y confirmacion. Actor: RECEPCIONISTA.
  @PostMapping(value = "/orders", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
  @PreAuthorize("hasAnyRole('ADMINISTRADOR','RECEPCIONISTA')")
  public ResponseEntity<WorkOrderDtos.OrderResponse> create(@Valid @RequestPart("order") WorkOrderDtos.CreateOrderRequest request,
      @RequestPart(value = "evidence", required = false) List<MultipartFile> evidence, Principal principal) {
    return ResponseEntity.status(HttpStatus.CREATED).body(service.create(request, evidence, principal.getName()));
  }

  // Pagina ordenes segun rol. Actor: ADMINISTRADOR/RECEPCIONISTA (todas) o MECANICO (asignadas).
  @GetMapping("/orders")
  @PreAuthorize("hasAnyRole('ADMINISTRADOR','RECEPCIONISTA','MECANICO')")
  public WorkOrderDtos.OrderPageResponse list(@RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "10") int size,
      @RequestParam(required = false) String status, @RequestParam(required = false) UUID clientId, @RequestParam(required = false) String search, Principal principal) {
    return service.list(page, size, status, clientId, search, principal.getName());
  }

  // Mecanicos disponibles. Actor: RECEPCIONISTA. Tecnica: solo id y usuario.
  @GetMapping("/orders/mechanics")
  @PreAuthorize("hasAnyRole('ADMINISTRADOR','RECEPCIONISTA')")
  public List<WorkOrderDtos.MechanicResponse> mechanics(@RequestParam(required = false) UUID orderId) { return service.mechanics(orderId); }

  // Detalle de la orden. Actor: ADMINISTRADOR/RECEPCIONISTA o MECANICO asignado.
  @GetMapping("/orders/{id}")
  @PreAuthorize("hasAnyRole('ADMINISTRADOR','RECEPCIONISTA','MECANICO')")
  public WorkOrderDtos.OrderResponse get(@PathVariable UUID id, Principal principal) { return service.get(id, principal.getName()); }

  // Corrige datos de ingreso. Actor: RECEPCIONISTA.
  @PutMapping("/orders/{id}")
  @PreAuthorize("hasAnyRole('ADMINISTRADOR','RECEPCIONISTA')")
  public WorkOrderDtos.OrderResponse update(@PathVariable UUID id, @Valid @RequestBody WorkOrderDtos.UpdateOrderRequest request, Principal principal) {
    return service.update(id, request, principal.getName());
  }

  // Adjunta evidencia adicional. Actor: RECEPCIONISTA.
  @PostMapping(value = "/orders/{id}/evidence", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
  @PreAuthorize("hasAnyRole('ADMINISTRADOR','RECEPCIONISTA')")
  public List<WorkOrderDtos.EvidenceResponse> addEvidence(@PathVariable UUID id, @RequestPart("evidence") List<MultipartFile> evidence, Principal principal) {
    return service.addEvidence(id, evidence, principal.getName());
  }

  // Entrega una imagen de evidencia. Actor: rol con visibilidad sobre la orden.
  @GetMapping("/orders/{id}/evidence/{evidenceId}")
  @PreAuthorize("hasAnyRole('ADMINISTRADOR','RECEPCIONISTA','MECANICO')")
  public ResponseEntity<byte[]> evidence(@PathVariable UUID id, @PathVariable UUID evidenceId, Principal principal) {
    WorkOrderService.EvidenceFile file = service.evidenceFile(id, evidenceId, principal.getName());
    return ResponseEntity.ok().contentType(MediaType.parseMediaType(file.mime())).header(HttpHeaders.CONTENT_DISPOSITION, "inline; filename=\"" + file.name() + "\"").body(file.content());
  }

  // Asigna el responsable de diagnostico. Actor: RECEPCIONISTA.
  @PatchMapping("/orders/{id}/responsible")
  @PreAuthorize("hasAnyRole('ADMINISTRADOR','RECEPCIONISTA')")
  public WorkOrderDtos.OrderResponse assignResponsible(@PathVariable UUID id, @Valid @RequestBody WorkOrderDtos.ResponsibleRequest request, Principal principal) {
    return service.assignResponsible(id, request.userId(), principal.getName());
  }

  // Registra la entrega interna a diagnostico. Actor: RECEPCIONISTA.
  @PatchMapping("/orders/{id}/transfer")
  @PreAuthorize("hasAnyRole('ADMINISTRADOR','RECEPCIONISTA')")
  public WorkOrderDtos.OrderResponse transfer(@PathVariable UUID id, @Valid @RequestBody WorkOrderDtos.ResponsibleRequest request, Principal principal) {
    return service.transfer(id, request.userId(), principal.getName());
  }

  // Registra el dictamen. Actor: MECANICO asignado o ADMINISTRADOR.
  @PatchMapping("/orders/{id}/diagnosis")
  @PreAuthorize("hasAnyRole('ADMINISTRADOR','MECANICO')")
  public WorkOrderDtos.OrderResponse diagnosis(@PathVariable UUID id, @Valid @RequestBody WorkOrderDtos.DiagnosisRequest request, Principal principal) {
    return service.diagnosis(id, request, principal.getName());
  }

  // Reemplaza la cotizacion de refacciones. Actor: RECEPCIONISTA.
  @PutMapping("/orders/{id}/quote")
  @PreAuthorize("hasAnyRole('ADMINISTRADOR','RECEPCIONISTA')")
  public WorkOrderDtos.OrderResponse quote(@PathVariable UUID id, @Valid @RequestBody WorkOrderDtos.QuoteRequest request, Principal principal) {
    return service.saveQuote(id, request, principal.getName());
  }

  // Confirma la cotizacion. Actor: RECEPCIONISTA.
  @PatchMapping("/orders/{id}/quote/confirm")
  @PreAuthorize("hasAnyRole('ADMINISTRADOR','RECEPCIONISTA')")
  public WorkOrderDtos.OrderResponse confirmQuote(@PathVariable UUID id, @Valid @RequestBody(required = false) WorkOrderDtos.QuoteRequest request, Principal principal) {
    return service.confirmQuote(id, request, principal.getName());
  }

  // Guarda firmas de cliente y negocio. Actor: RECEPCIONISTA.
  @PatchMapping("/orders/{id}/signatures")
  @PreAuthorize("hasAnyRole('ADMINISTRADOR','RECEPCIONISTA')")
  public WorkOrderDtos.OrderResponse signatures(@PathVariable UUID id, @Valid @RequestBody WorkOrderDtos.SignatureRequest request, Principal principal) {
    return service.signatures(id, request, principal.getName());
  }

  // Genera y almacena el PDF. Actor: RECEPCIONISTA.
  @PostMapping("/orders/{id}/pdf")
  @PreAuthorize("hasAnyRole('ADMINISTRADOR','RECEPCIONISTA')")
  public ResponseEntity<byte[]> generatePdf(@PathVariable UUID id, Principal principal) {
    byte[] pdf = service.generatePdf(id, principal.getName());
    return pdfResponse(pdf, "orden-" + id + ".pdf");
  }

  // Descarga el PDF almacenado. Actor: rol con visibilidad sobre la orden.
  @GetMapping("/orders/{id}/pdf")
  @PreAuthorize("hasAnyRole('ADMINISTRADOR','RECEPCIONISTA','MECANICO')")
  public ResponseEntity<byte[]> pdf(@PathVariable UUID id, Principal principal) {
    WorkOrderService.PdfFile file = service.pdfFile(id, principal.getName());
    return pdfResponse(file.content(), file.name());
  }

  // Marca la orden como entregada. Actor: RECEPCIONISTA.
  @PatchMapping("/orders/{id}/deliver")
  @PreAuthorize("hasAnyRole('ADMINISTRADOR','RECEPCIONISTA')")
  public WorkOrderDtos.OrderResponse deliver(@PathVariable UUID id, @RequestBody(required = false) WorkOrderDtos.DeliverRequest request, Principal principal) {
    return service.deliver(id, request == null ? new WorkOrderDtos.DeliverRequest(null) : request, principal.getName());
  }

  // Cancela la orden con motivo. Actor: solo ADMINISTRADOR.
  @PatchMapping("/orders/{id}/cancel")
  @PreAuthorize("hasRole('ADMINISTRADOR')")
  public WorkOrderDtos.OrderResponse cancel(@PathVariable UUID id, @Valid @RequestBody WorkOrderDtos.CancelRequest request, Principal principal) {
    return service.cancel(id, request.reason(), principal.getName());
  }

  // Ordenes historicas del cliente. Actor: ADMINISTRADOR o RECEPCIONISTA.
  @GetMapping("/clients/{clientId}/orders")
  @PreAuthorize("hasAnyRole('ADMINISTRADOR','RECEPCIONISTA')")
  public List<WorkOrderDtos.OrderResponse> byClient(@PathVariable UUID clientId, Principal principal) {
    return service.byClient(clientId, principal.getName());
  }

  private ResponseEntity<byte[]> pdfResponse(byte[] pdf, String name) {
    String safe = name == null ? "orden.pdf" : name.replaceAll("[^a-zA-Z0-9._-]", "_");
    return ResponseEntity.ok().contentType(MediaType.APPLICATION_PDF)
      .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.inline().filename(safe, StandardCharsets.UTF_8).build().toString())
      .body(pdf);
  }
}
