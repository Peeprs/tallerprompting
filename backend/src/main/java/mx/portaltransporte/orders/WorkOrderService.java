package mx.portaltransporte.orders;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.HashSet;
import java.util.Locale;
import java.util.Objects;
import java.util.UUID;
import java.util.stream.Collectors;
import jakarta.persistence.criteria.Predicate;
import mx.portaltransporte.domain.*;
import mx.portaltransporte.domain.factory.*;
import mx.portaltransporte.repository.*;
import mx.portaltransporte.security.CryptoService;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

// Actor: RECEPCIONISTA registra/corrige, ADMINISTRADOR cancela, MECANICO dictamina.
// Servicio de ordenes de taller. Tecnica: folio diario, una orden activa por vehiculo y permisos por rol.
@Service @Transactional
public class WorkOrderService {
  private final WorkOrderRepository orders;
  private final WorkOrderItemRepository items;
  private final WorkOrderEvidenceRepository evidence;
  private final WorkOrderFolioRepository folios;
  private final ClientRecordRepository clients;
  private final VehicleRepository vehicles;
  private final UserAccountRepository users;
  private final ClientVehicleRepository links;
  private final ClientHistoryRepository history;
  private final CryptoService crypto;
  private final WorkOrderPdfService pdfService;
  private final WorkOrderFactory orderFactory = new WorkOrderFactory();
  private final WorkOrderItemFactory itemFactory = new WorkOrderItemFactory();
  private final WorkOrderEvidenceFactory evidenceFactory = new WorkOrderEvidenceFactory();
  private final WorkOrderFolioFactory folioFactory = new WorkOrderFolioFactory();
  private final ClientHistoryFactory historyFactory = new ClientHistoryFactory();

  public WorkOrderService(WorkOrderRepository orders, WorkOrderItemRepository items, WorkOrderEvidenceRepository evidence,
      WorkOrderFolioRepository folios, ClientRecordRepository clients, VehicleRepository vehicles, UserAccountRepository users,
      ClientVehicleRepository links, ClientHistoryRepository history, CryptoService crypto, WorkOrderPdfService pdfService) {
    this.orders = orders; this.items = items; this.evidence = evidence; this.folios = folios; this.clients = clients;
    this.vehicles = vehicles; this.users = users; this.links = links; this.history = history; this.crypto = crypto; this.pdfService = pdfService;
  }

  // Registra la recepcion con folio, evidencia y confirmacion. Actor: RECEPCIONISTA. Tecnica: una orden activa por vehiculo.
  @CacheEvict(value = "clientRows", allEntries = true)
  public WorkOrderDtos.OrderResponse create(WorkOrderDtos.CreateOrderRequest request, List<MultipartFile> files, String actorId) {
    UserAccount actor = actor(actorId);
    ClientRecord client = clients.findById(request.clientId()).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Client not found"));
    if (!mx.portaltransporte.workshops.WorkshopPolicy.ACTIVE_CODE.equals(client.getStatus().getCode())) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Client is not active");
    Vehicle vehicle = vehicles.findById(request.vehicleId()).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Vehicle not found"));
    if (!links.existsByClientIdAndVehicleIdAndEndsOnIsNull(request.clientId(), request.vehicleId())) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Vehicle is not linked to the client");
    if (!request.orderConfirmed()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Order must be confirmed");
    validateDates(request.entryDate(), request.exitDate());
    if (orders.existsByVehicleIdAndStatusNotIn(vehicle.getId(), WorkOrderPolicy.CLOSED_STATUSES)) throw new ResponseStatusException(HttpStatus.CONFLICT, "Vehicle already has an active order");
    List<MultipartFile> valid = cleanFiles(files);
    if (valid.isEmpty()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "At least one evidence photo is required");
    validateEvidence(valid);
    String folio = nextFolio(LocalDate.now());
    WorkOrder order = orders.save(orderFactory.create(new WorkOrderFactory.OrderParams(folio, client, vehicle, client.getWorkshop(), request.mileageKm(), request.fuelPercent().shortValue(), request.symptoms().trim(), request.entryDate(), request.exitDate(), true, actor)));
    short position = 1;
    for (MultipartFile file : valid) saveEvidence(order, position++, file);
    audit(client, WorkOrderPolicy.HISTORY_ORDER, "Orden " + folio + " recibida", actor);
    return toResponse(order);
  }

  // Pagina ordenes segun rol. Actor: ADMINISTRADOR/RECEPCIONISTA ven todas; MECANICO solo las asignadas.
  @Transactional(readOnly = true)
  public WorkOrderDtos.OrderPageResponse list(int page, int size, String status, UUID clientId, String search, String actorId) {
    validatePage(page, size);
    UserAccount actor = actor(actorId);
    String normalized = normalizeStatus(status);
    Pageable pageable = PageRequest.of(page - 1, size, Sort.by(Sort.Direction.DESC, "createdAt"));
    String term = Objects.toString(search, "").strip().toUpperCase(Locale.ROOT);
    if (term.length() > 32) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid search");
    boolean mechanic = isMechanicOnly(actor);
    Page<WorkOrder> found = orders.findAll((root, query, criteria) -> {
      List<Predicate> filters = new ArrayList<>();
      if (mechanic) filters.add(criteria.equal(root.get("responsible").get("id"), actor.getId()));
      if (clientId != null) filters.add(criteria.equal(root.get("client").get("id"), clientId));
      if (normalized != null) filters.add(criteria.equal(root.get("status"), normalized));
      if (!term.isEmpty()) {
        filters.add(criteria.or(
          criteria.gt(criteria.locate(root.get("folio"), term), 0),
          criteria.gt(criteria.locate(root.get("vehicle").get("plate"), term), 0)));
      }
      return criteria.and(filters.toArray(Predicate[]::new));
    }, pageable);
    List<UUID> ids = found.getContent().stream().map(WorkOrder::getId).toList();
    List<WorkOrderDtos.OrderResponse> content = List.of();
    if (!ids.isEmpty()) {
      var rows = items.findByWorkOrderIdInOrderByPositionAsc(ids).stream()
        .collect(Collectors.groupingBy(row -> row.getWorkOrder().getId()));
      var photos = evidence.findMetadata(ids).stream().collect(Collectors.groupingBy(WorkOrderEvidenceRepository.EvidenceMetadata::getOrderId));
      content = found.getContent().stream().map(order -> toResponse(order,
        rows.getOrDefault(order.getId(), List.of()), photos.getOrDefault(order.getId(), List.of()))).toList();
    }
    return new WorkOrderDtos.OrderPageResponse(content, page, size, found.getTotalElements(), found.getTotalPages());
  }

  // Consulta una orden validando visibilidad. Actor: ADMINISTRADOR/RECEPCIONISTA o MECANICO asignado.
  @Transactional(readOnly = true)
  public WorkOrderDtos.OrderResponse get(UUID id, String actorId) {
    WorkOrder order = load(id);
    requireView(order, actor(actorId));
    return toResponse(order);
  }

  // Corrige datos de ingreso. Actor: RECEPCIONISTA. Tecnica: no toca cliente ni vehiculo.
  public WorkOrderDtos.OrderResponse update(UUID id, WorkOrderDtos.UpdateOrderRequest request, String actorId) {
    UserAccount actor = actor(actorId);
    WorkOrder order = load(id);
    requireOpen(order);
    validateDates(request.entryDate(), request.exitDate());
    order.updateIntake(request.mileageKm(), request.fuelPercent().shortValue(), request.symptoms().trim(), request.entryDate(), request.exitDate(), request.orderConfirmed());
    WorkOrder saved = orders.save(order);
    audit(saved.getClient(), WorkOrderPolicy.HISTORY_ORDER_UPDATED, "Datos de ingreso corregidos en " + saved.getFolio(), actor);
    return toResponse(saved);
  }

  // Adjunta evidencia adicional. Actor: RECEPCIONISTA. Tecnica: posicion consecutiva y tope por orden.
  public List<WorkOrderDtos.EvidenceResponse> addEvidence(UUID id, List<MultipartFile> files, String actorId) {
    UserAccount actor = actor(actorId);
    WorkOrder order = load(id);
    requireOpen(order);
    List<MultipartFile> valid = cleanFiles(files);
    if (valid.isEmpty()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Evidence is required");
    long current = evidence.countByWorkOrderId(id);
    if (current + valid.size() > WorkOrderPolicy.MAX_EVIDENCE) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Maximum evidence reached");
    short position = (short) (current + 1);
    List<WorkOrderEvidence> saved = new ArrayList<>();
    for (MultipartFile file : valid) saved.add(saveEvidence(order, position++, file));
    audit(order.getClient(), WorkOrderPolicy.HISTORY_ORDER_UPDATED, "Evidencia agregada a " + order.getFolio(), actor);
    return saved.stream().map(row -> new WorkOrderDtos.EvidenceResponse(row.getId(), row.getPosition(), row.getEvidenceName(), row.getEvidenceMime())).toList();
  }

  // Entrega la imagen de evidencia. Actor: rol con visibilidad sobre la orden.
  @Transactional(readOnly = true)
  public EvidenceFile evidenceFile(UUID orderId, UUID evidenceId, String actorId) {
    WorkOrder order = load(orderId);
    requireView(order, actor(actorId));
    WorkOrderEvidence row = evidence.findById(evidenceId).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Evidence not found"));
    if (!row.getWorkOrder().getId().equals(orderId)) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Evidence not found");
    return new EvidenceFile(row.getEvidenceBlob(), row.getEvidenceMime(), row.getEvidenceName());
  }

  // Asigna el responsable del area de diagnostico. Actor: RECEPCIONISTA. Tecnica: solo usuarios con rol MECANICO.
  public WorkOrderDtos.OrderResponse assignResponsible(UUID id, UUID userId, String actorId) {
    UserAccount actor = actor(actorId);
    WorkOrder order = load(id);
    requireOpen(order);
    order.assignResponsible(availableMechanic(userId, id));
    WorkOrder saved = orders.save(order);
    audit(saved.getClient(), WorkOrderPolicy.HISTORY_ORDER_UPDATED, "Responsable asignado a " + saved.getFolio(), actor);
    return toResponse(saved);
  }

  // Registra la entrega interna al area de diagnostico. Actor: RECEPCIONISTA. Tecnica: exige responsable mecanico.
  public WorkOrderDtos.OrderResponse transfer(UUID id, UUID userId, String actorId) {
    UserAccount actor = actor(actorId);
    WorkOrder order = load(id);
    requireOpen(order);
    if (!WorkOrderPolicy.STATUS_RECEIVED.equals(order.getStatus())) throw new ResponseStatusException(HttpStatus.CONFLICT, "Order is not in reception");
    order.transferToDiagnosis(availableMechanic(userId, id));
    WorkOrder saved = orders.save(order);
    audit(saved.getClient(), WorkOrderPolicy.HISTORY_ORDER_UPDATED, "Traspaso a diagnostico de " + saved.getFolio(), actor);
    return toResponse(saved);
  }

  // Registra el dictamen tecnico. Actor: MECANICO asignado o ADMINISTRADOR. Tecnica: sin cambiar de estado.
  public WorkOrderDtos.OrderResponse diagnosis(UUID id, WorkOrderDtos.DiagnosisRequest request, String actorId) {
    UserAccount actor = actor(actorId);
    WorkOrder order = load(id);
    requireOpen(order);
    if (!isAdmin(actor) && !isAssignedMechanic(order, actor)) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only the assigned mechanic can diagnose");
    order.setDiagnosis(request.diagnosis(), request.replacedParts());
    WorkOrder saved = orders.save(order);
    audit(saved.getClient(), WorkOrderPolicy.HISTORY_ORDER_UPDATED, "Dictamen registrado en " + saved.getFolio(), actor);
    return toResponse(saved);
  }

  // Reemplaza las refacciones de la cotizacion. Actor: RECEPCIONISTA. Tecnica: 1..N renglones con IVA calculado.
  public WorkOrderDtos.OrderResponse saveQuote(UUID id, WorkOrderDtos.QuoteRequest request, String actorId) {
    UserAccount actor = actor(actorId);
    WorkOrder order = lockQuote(id);
    requireOpen(order);
    replaceQuoteItems(order, request.items());
    audit(order.getClient(), WorkOrderPolicy.HISTORY_ORDER_UPDATED, "Cotizacion actualizada en " + order.getFolio(), actor);
    return toResponse(order);
  }

  // Confirma las refacciones nuevas o las ya guardadas en la misma transacción.
  public WorkOrderDtos.OrderResponse confirmQuote(UUID id, WorkOrderDtos.QuoteRequest request, String actorId) {
    UserAccount actor = actor(actorId);
    WorkOrder order = lockQuote(id);
    requireOpen(order);
    if (!WorkOrderPolicy.STATUS_DIAGNOSIS.equals(order.getStatus())) throw new ResponseStatusException(HttpStatus.CONFLICT, "Order must be in diagnosis");
    if (request == null) {
      if (items.findByWorkOrderIdOrderByPositionAsc(id).isEmpty()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Quote is empty");
    } else {
      if (request.items().isEmpty()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Quote is empty");
      replaceQuoteItems(order, request.items());
    }
    order.confirmQuote();
    WorkOrder saved = orders.save(order);
    audit(saved.getClient(), WorkOrderPolicy.HISTORY_ORDER_UPDATED, "Cotizacion confirmada en " + saved.getFolio(), actor);
    return toResponse(saved);
  }

  private WorkOrder lockQuote(UUID id) {
    return orders.findForQuote(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Order not found"));
  }

  private void replaceQuoteItems(WorkOrder order, List<WorkOrderDtos.OrderItemRequest> rows) {
    if (rows.size() > WorkOrderPolicy.MAX_ITEMS) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Too many items");
    for (WorkOrderDtos.OrderItemRequest row : rows) validateItem(row);
    items.deleteByWorkOrderId(order.getId());
    short position = 1;
    for (WorkOrderDtos.OrderItemRequest row : rows) {
      items.save(itemFactory.create(new WorkOrderItemFactory.ItemParams(order, position++, row.description().trim(), row.quantity(), row.unitPrice())));
    }
  }

  // Guarda las firmas del cliente y del negocio. Actor: RECEPCIONISTA. Tecnica: data URL validada.
  public WorkOrderDtos.OrderResponse signatures(UUID id, WorkOrderDtos.SignatureRequest request, String actorId) {
    UserAccount actor = actor(actorId);
    WorkOrder order = load(id);
    requireOpen(order);
    Signature client = decodeSignature(request.clientSignature());
    Signature business = decodeSignature(request.businessSignature());
    if (client == null && business == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "At least one signature is required");
    order.setSignatures(client == null ? null : client.content(), client == null ? null : client.mime(), business == null ? null : business.content(), business == null ? null : business.mime());
    WorkOrder saved = orders.save(order);
    audit(saved.getClient(), WorkOrderPolicy.HISTORY_ORDER_UPDATED, "Firmas registradas en " + saved.getFolio(), actor);
    return toResponse(saved);
  }

  // Genera y almacena el PDF. Actor: RECEPCIONISTA. Tecnica: queda en el historico del cliente.
  public byte[] generatePdf(UUID id, String actorId) {
    UserAccount actor = actor(actorId);
    WorkOrder order = load(id);
    List<WorkOrderItem> rows = items.findByWorkOrderIdOrderByPositionAsc(id);
    List<WorkOrderEvidence> photos = evidence.findByWorkOrderIdOrderByPositionAsc(id);
    requirePdfReady(order, rows, photos);
    Totals totals = totals(rows);
    byte[] pdf = pdfService.render(order, rows, photos, clientName(order.getClient()), workshopName(order.getWorkshop()), order.getResponsible() == null ? null : order.getResponsible().getUsername(), totals.subtotal(), totals.tax(), totals.total());
    order.setPdf(pdf, "orden-" + order.getFolio() + ".pdf");
    orders.save(order);
    audit(order.getClient(), WorkOrderPolicy.HISTORY_ORDER, "PDF de la orden " + order.getFolio() + " generado", actor);
    return pdf;
  }

  // Exige cotizacion confirmada, refacciones, evidencia y dictamen. Actor: sistema.
  private void requirePdfReady(WorkOrder order, List<WorkOrderItem> rows, List<WorkOrderEvidence> photos) {
    if (!WorkOrderPolicy.STATUS_QUOTED.equals(order.getStatus()) && !WorkOrderPolicy.STATUS_DELIVERED.equals(order.getStatus()))
      throw new ResponseStatusException(HttpStatus.CONFLICT, "Quote must be confirmed before generating the PDF");
    if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.CONFLICT, "At least one spare part is required");
    if (photos.isEmpty()) throw new ResponseStatusException(HttpStatus.CONFLICT, "At least one evidence photo is required");
    if (order.getDiagnosis() == null || order.getDiagnosis().isBlank()) throw new ResponseStatusException(HttpStatus.CONFLICT, "Diagnosis is required");
  }

  // Descarga el PDF almacenado. Actor: rol con visibilidad sobre la orden.
  @Transactional(readOnly = true)
  public PdfFile pdfFile(UUID id, String actorId) {
    WorkOrder order = load(id);
    requireView(order, actor(actorId));
    if (order.getPdfBlob() == null || order.getPdfBlob().length == 0) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "PDF not generated");
    return new PdfFile(order.getPdfBlob(), order.getPdfName());
  }

  // Marca la orden como entregada. Actor: RECEPCIONISTA. Tecnica: fija fecha de salida.
  public WorkOrderDtos.OrderResponse deliver(UUID id, WorkOrderDtos.DeliverRequest request, String actorId) {
    UserAccount actor = actor(actorId);
    WorkOrder order = load(id);
    requireOpen(order);
    LocalDate exitDate = request.exitDate() == null ? LocalDate.now() : request.exitDate();
    validateDates(order.getEntryDate(), exitDate);
    order.deliver(exitDate);
    WorkOrder saved = orders.save(order);
    audit(saved.getClient(), WorkOrderPolicy.HISTORY_ORDER_UPDATED, "Orden " + saved.getFolio() + " entregada", actor);
    return toResponse(saved);
  }

  // Cancela la orden. Actor: solo ADMINISTRADOR. Tecnica: conserva motivo y fecha.
  public WorkOrderDtos.OrderResponse cancel(UUID id, String reason, String actorId) {
    UserAccount actor = actor(actorId);
    if (!isAdmin(actor)) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only admin can cancel");
    WorkOrder order = load(id);
    if (order.isClosed()) throw new ResponseStatusException(HttpStatus.CONFLICT, "Order is closed");
    order.cancel(reason);
    WorkOrder saved = orders.save(order);
    audit(saved.getClient(), WorkOrderPolicy.HISTORY_ORDER_CANCELLED, "Orden " + saved.getFolio() + " cancelada", actor);
    return toResponse(saved);
  }

  // Ordenes de un cliente para su historico. Actor: ADMINISTRADOR o RECEPCIONISTA.
  @Transactional(readOnly = true)
  public List<WorkOrderDtos.OrderResponse> byClient(UUID clientId, String actorId) {
    UserAccount actor = actor(actorId);
    if (isMechanicOnly(actor)) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Mechanic cannot list client orders");
    if (!clients.existsById(clientId)) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Client not found");
    return orders.findByClientIdOrderByCreatedAtDesc(clientId).stream().map(this::toResponse).toList();
  }

  // Mecanicos disponibles para asignar. Actor: RECEPCIONISTA. Tecnica: solo usuarios con rol MECANICO.
  @Transactional(readOnly = true)
  public List<WorkOrderDtos.MechanicResponse> mechanics(UUID orderId) {
    var busy = new HashSet<>(orders.busyMechanicIds(orderId, WorkOrderPolicy.CLOSED_STATUSES));
    return users.findByRolesNameOrderByUsernameAsc("MECANICO").stream()
      .filter(user -> user.getStatus() == UserStatus.ACTIVE && !busy.contains(user.getId()))
      .map(user -> new WorkOrderDtos.MechanicResponse(user.getId(), user.getUsername())).toList();
  }

  // Resuelve la siguiente secuencia diaria. Actor: sistema. Tecnica: contador bloqueado y formato OT-AAAAMMDD-NNN.
  private String nextFolio(LocalDate date) {
    folios.ensureRow(date);
    WorkOrderFolio counter = folios.findForUpdate(date).orElseGet(() -> folios.save(folioFactory.create(date)));
    int number = counter.nextNumber();
    folios.save(counter);
    return WorkOrderPolicy.FOLIO_PREFIX + "-" + date.format(DateTimeFormatter.BASIC_ISO_DATE) + "-" + String.format("%03d", number);
  }

  private WorkOrder load(UUID id) { return orders.findById(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Order not found")); }

  private UserAccount actor(String actorId) {
    try { return users.findById(UUID.fromString(actorId)).orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Unknown actor")); }
    catch (IllegalArgumentException invalid) { throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Unknown actor"); }
  }

  private UserAccount availableMechanic(UUID userId, UUID orderId) {
    UserAccount user = users.findForAssignment(userId).orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Responsible not found"));
    if (user.getStatus() != UserStatus.ACTIVE || !hasRole(user, "MECANICO")) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Responsible must be a mechanic");
    if (!orders.findOpenOrdersForAssignment(user, orderId, WorkOrderPolicy.CLOSED_STATUSES).isEmpty()) {
      throw new ResponseStatusException(HttpStatus.CONFLICT, "Mechanic already has an open order");
    }
    return user;
  }

  private boolean hasRole(UserAccount user, String role) { return user.getRoles().stream().anyMatch(row -> role.equalsIgnoreCase(row.getName())); }
  private boolean isAdmin(UserAccount user) { return hasRole(user, "ADMINISTRADOR"); }
  private boolean isMechanicOnly(UserAccount user) { return hasRole(user, "MECANICO") && !isAdmin(user) && !hasRole(user, "RECEPCIONISTA"); }
  private boolean isAssignedMechanic(WorkOrder order, UserAccount user) { return order.getResponsible() != null && order.getResponsible().getId().equals(user.getId()); }

  private void requireView(WorkOrder order, UserAccount actor) {
    if (isAdmin(actor) || hasRole(actor, "RECEPCIONISTA")) return;
    if (isAssignedMechanic(order, actor)) return;
    throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Order is not visible for this role");
  }

  private void requireOpen(WorkOrder order) { if (order.isClosed()) throw new ResponseStatusException(HttpStatus.CONFLICT, "Order is closed"); }

  private void validatePage(int page, int size) {
    if (page < WorkOrderPolicy.PAGE_MIN) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid page");
    if (size < 1 || size > WorkOrderPolicy.PAGE_SIZE_MAX) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid size");
  }

  private String normalizeStatus(String status) {
    if (status == null || status.isBlank()) return null;
    String normalized = status.trim().toUpperCase(Locale.ROOT);
    if (!WorkOrderPolicy.ALL_STATUSES.contains(normalized)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid status");
    return normalized;
  }

  private void validateDates(LocalDate entry, LocalDate exit) {
    if (entry == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Entry date is required");
    if (exit != null && exit.isBefore(entry)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Exit date cannot be before entry date");
  }

  private void validateItem(WorkOrderDtos.OrderItemRequest row) {
    if (row == null || row.description() == null || row.description().isBlank()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid item description");
    if (row.quantity() == null || row.quantity() < 1 || row.quantity() > WorkOrderPolicy.MAX_QUANTITY) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid quantity");
    if (row.unitPrice() == null || row.unitPrice().signum() < 0 || row.unitPrice().compareTo(WorkOrderPolicy.MAX_UNIT_PRICE) > 0) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid unit price");
  }

  private List<MultipartFile> cleanFiles(List<MultipartFile> files) { return files == null ? List.of() : files.stream().filter(file -> file != null && !file.isEmpty()).toList(); }

  private void validateEvidence(List<MultipartFile> files) {
    if (files.size() > WorkOrderPolicy.MAX_EVIDENCE) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Maximum evidence reached");
    for (MultipartFile file : files) {
      if (file.getSize() > WorkOrderPolicy.MAX_EVIDENCE_BYTES) throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "Evidence exceeds 15 MB");
      String mime = Objects.toString(file.getContentType(), "").toLowerCase(Locale.ROOT);
      if (!WorkOrderPolicy.ALLOWED_EVIDENCE_MIMES.contains(mime)) throw new ResponseStatusException(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "Evidence must be PNG, JPEG or WebP");
    }
  }

  private WorkOrderEvidence saveEvidence(WorkOrder order, short position, MultipartFile file) {
    validateEvidence(List.of(file));
    try {
      String name = Objects.toString(file.getOriginalFilename(), "evidencia").replaceAll("[^a-zA-Z0-9._-]", "_");
      return evidence.save(evidenceFactory.create(new WorkOrderEvidenceFactory.EvidenceParams(order, position, file.getBytes(), Objects.toString(file.getContentType(), "").toLowerCase(Locale.ROOT), name)));
    } catch (java.io.IOException exception) { throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unreadable evidence"); }
  }

  private Signature decodeSignature(String dataUrl) {
    if (dataUrl == null || dataUrl.isBlank()) return null;
    int comma = dataUrl.indexOf(',');
    if (comma < 0 || !dataUrl.substring(0, comma).contains(";base64")) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid signature");
    String header = dataUrl.substring(0, comma);
    String mime = header.substring(5, header.indexOf(';')).toLowerCase(Locale.ROOT);
    if (!WorkOrderPolicy.ALLOWED_SIGNATURE_MIMES.contains(mime)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid signature format");
    try {
      byte[] content = Base64.getDecoder().decode(dataUrl.substring(comma + 1));
      if (content.length == 0 || content.length > WorkOrderPolicy.MAX_SIGNATURE_BYTES) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid signature size");
      return new Signature(content, mime);
    } catch (IllegalArgumentException invalid) { throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid signature"); }
  }

  private WorkOrderDtos.OrderResponse toResponse(WorkOrder order) {
    return toResponse(order, items.findByWorkOrderIdOrderByPositionAsc(order.getId()), evidence.findMetadata(List.of(order.getId())));
  }

  private WorkOrderDtos.OrderResponse toResponse(WorkOrder order, List<WorkOrderItem> rows,
      List<WorkOrderEvidenceRepository.EvidenceMetadata> photos) {
    Totals totals = totals(rows);
    List<WorkOrderDtos.OrderItemResponse> itemRows = rows.stream().map(row -> new WorkOrderDtos.OrderItemResponse(row.getId(), row.getDescription(), row.getQuantity(), row.getUnitPrice(), row.getLineTotal())).toList();
    List<WorkOrderDtos.EvidenceResponse> evidenceRows = photos.stream().map(row -> new WorkOrderDtos.EvidenceResponse(row.getId(), row.getPosition(), row.getName(), row.getMimeType())).toList();
    Vehicle vehicle = order.getVehicle();
    return new WorkOrderDtos.OrderResponse(order.getId(), order.getFolio(), order.getStatus(), order.getClient().getId(), clientName(order.getClient()),
      vehicle.getId(), vehicle.getPlate(), vehicle.getVin(), vehicle.getBrand(), vehicle.getModel(), vehicle.getYear(),
      order.getWorkshop() == null ? null : order.getWorkshop().getId(), workshopName(order.getWorkshop()),
      order.getMileageKm(), order.getFuelPercent(), order.getSymptoms(), order.getEntryDate(), order.getExitDate(), order.getDiagnosis(), order.getReplacedParts(),
      order.getResponsible() == null ? null : order.getResponsible().getId(), order.getResponsible() == null ? null : order.getResponsible().getUsername(),
      order.getReceivedBy().getUsername(), order.isOrderConfirmed(), order.getTransferredAt(), order.getQuotedAt(), order.getDeliveredAt(),
      order.getCancelledAt(), order.getCancelReason(), order.getCreatedAt(), order.getUpdatedAt(),
      totals.subtotal(), totals.tax(), totals.total(), itemRows, evidenceRows,
      order.getClientSignature() != null && order.getClientSignature().length > 0,
      order.getBusinessSignature() != null && order.getBusinessSignature().length > 0,
      order.getPdfBlob() != null && order.getPdfBlob().length > 0, order.getPdfName());
  }

  private Totals totals(List<WorkOrderItem> rows) {
    BigDecimal subtotal = rows.stream().map(WorkOrderItem::getLineTotal).reduce(BigDecimal.ZERO, BigDecimal::add).setScale(WorkOrderPolicy.MONEY_SCALE, RoundingMode.HALF_UP);
    BigDecimal tax = subtotal.multiply(WorkOrderPolicy.TAX_RATE).setScale(WorkOrderPolicy.MONEY_SCALE, RoundingMode.HALF_UP);
    return new Totals(subtotal, tax, subtotal.add(tax).setScale(WorkOrderPolicy.MONEY_SCALE, RoundingMode.HALF_UP));
  }

  private String clientName(ClientRecord client) {
    try { return crypto.decrypt(client.getNameCiphertext(), client.getNameNonce()); }
    catch (Exception ignored) { return "Cliente protegido"; }
  }

  private String workshopName(Workshop workshop) {
    if (workshop == null) return null;
    try { return crypto.decrypt(workshop.getNameCiphertext(), workshop.getNameNonce()); }
    catch (Exception ignored) { return "Taller protegido"; }
  }

  private void audit(ClientRecord client, String action, String detail, UserAccount actor) {
    String safe = detail.length() > 280 ? detail.substring(0, 280) : detail;
    history.save(historyFactory.create(new ClientHistoryFactory.HistoryParams(client, action, safe, actor.getUsername())));
  }

  public record EvidenceFile(byte[] content, String mime, String name) { }
  public record PdfFile(byte[] content, String name) { }
  private record Signature(byte[] content, String mime) { }
  private record Totals(BigDecimal subtotal, BigDecimal tax, BigDecimal total) { }
}
