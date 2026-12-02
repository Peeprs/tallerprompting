package mx.portaltransporte.orders;

import java.math.BigDecimal;
import java.util.Set;

// Actor: RECEPCIONISTA registra/corrige, ADMINISTRADOR cancela, MECANICO dictamina.
// Constantes de ordenes de taller. Tecnica: evita literales duplicados entre controlador y servicio.
public final class WorkOrderPolicy {
  // Estados del ciclo de vida. Tecnica: solo ENTREGADA y CANCELADA liberan el vehiculo.
  public static final String STATUS_RECEIVED = "RECIBIDA";
  public static final String STATUS_DIAGNOSIS = "EN_DIAGNOSTICO";
  public static final String STATUS_QUOTED = "COTIZADA";
  public static final String STATUS_DELIVERED = "ENTREGADA";
  public static final String STATUS_CANCELLED = "CANCELADA";
  public static final Set<String> CLOSED_STATUSES = Set.of(STATUS_DELIVERED, STATUS_CANCELLED);
  public static final Set<String> ALL_STATUSES = Set.of(STATUS_RECEIVED, STATUS_DIAGNOSIS, STATUS_QUOTED, STATUS_DELIVERED, STATUS_CANCELLED);

  // Paginacion validada. Tecnica: pagina 1, 10 registros, tope 50.
  public static final int PAGE_MIN = 1;
  public static final int PAGE_SIZE_DEFAULT = 10;
  public static final int PAGE_SIZE_MAX = 50;

  // Evidencia adjunta. Tecnica: misma politica que las fotos de vehiculo.
  public static final int MAX_EVIDENCE = 6;
  public static final long MAX_EVIDENCE_BYTES = 15L * 1024L * 1024L;
  public static final Set<String> ALLOWED_EVIDENCE_MIMES = Set.of("image/png", "image/jpeg", "image/webp");

  // Firmas capturadas por lienzo. Tecnica: data URL decodificada a PNG/JPEG.
  public static final int MAX_SIGNATURE_BYTES = 2 * 1024 * 1024;
  public static final Set<String> ALLOWED_SIGNATURE_MIMES = Set.of("image/png", "image/jpeg");

  // Cotizacion: refacciones 1..N con IVA. Tecnica: tasa fija de Mexico.
  public static final BigDecimal TAX_RATE = new BigDecimal("0.16");
  public static final int MAX_ITEMS = 50;
  public static final int MAX_QUANTITY = 999;
  public static final BigDecimal MAX_UNIT_PRICE = new BigDecimal("9999999.99");
  public static final int MONEY_SCALE = 2;

  // Folio OT-AAAAMMDD-NNN. Tecnica: prefijo unico y secuencia diaria.
  public static final String FOLIO_PREFIX = "OT";
  public static final String FOLIO_PATTERN = "^OT-[0-9]{8}-[0-9]{3,}$";

  // Accion de historial del cliente. Tecnica: el PDF y la orden quedan en su historico.
  public static final String HISTORY_ORDER = "ORDEN";
  public static final String HISTORY_ORDER_UPDATED = "ORDEN_ACTUALIZADA";
  public static final String HISTORY_ORDER_CANCELLED = "ORDEN_CANCELADA";

  private WorkOrderPolicy() { }
}
