package mx.portaltransporte.orders;

import com.lowagie.text.Document;
import com.lowagie.text.Element;
import com.lowagie.text.Font;
import com.lowagie.text.FontFactory;
import com.lowagie.text.Image;
import com.lowagie.text.PageSize;
import com.lowagie.text.Paragraph;
import com.lowagie.text.Phrase;
import com.lowagie.text.pdf.PdfPCell;
import com.lowagie.text.pdf.PdfPTable;
import com.lowagie.text.pdf.PdfWriter;
import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.time.format.DateTimeFormatter;
import java.util.List;
import mx.portaltransporte.domain.WorkOrder;
import mx.portaltransporte.domain.WorkOrderEvidence;
import mx.portaltransporte.domain.WorkOrderItem;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

// Actor: RECEPCIONISTA genera el PDF de la orden; el cliente recibe una copia.
// Generador de PDF. Tecnica: OpenPDF con encabezado, refacciones, IVA, firmas y evidencia.
@Service
public class WorkOrderPdfService {
  private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("dd/MM/yyyy");
  private final Font title = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 16);
  private final Font subtitle = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 11);
  private final Font body = FontFactory.getFont(FontFactory.HELVETICA, 9);
  private final Font small = FontFactory.getFont(FontFactory.HELVETICA, 8);

  // Construye el PDF completo de una orden. Actor: sistema. Tecnica: tablas y firmas opcionales.
  public byte[] render(WorkOrder order, List<WorkOrderItem> items, List<WorkOrderEvidence> evidence,
      String clientName, String workshopName, String responsibleName, BigDecimal subtotal, BigDecimal tax, BigDecimal total) {
    try (ByteArrayOutputStream out = new ByteArrayOutputStream()) {
      Document document = new Document(PageSize.A4, 36, 36, 36, 36);
      PdfWriter.getInstance(document, out);
      document.open();
      document.add(new Paragraph("Orden de servicio", title));
      document.add(new Paragraph("Folio: " + order.getFolio() + "    Estado: " + statusLabel(order.getStatus()), subtitle));
      if (workshopName != null && !workshopName.isBlank()) document.add(new Paragraph("Taller: " + workshopName, body));
      document.add(new Paragraph("Entrada: " + order.getEntryDate().format(DATE) + "    Salida: " + (order.getExitDate() == null ? "Pendiente" : order.getExitDate().format(DATE)), body));
      document.add(new Paragraph("Cliente: " + clientName, body));
      document.add(new Paragraph("Vehículo: " + order.getVehicle().getPlate() + " · " + order.getVehicle().getBrand() + " " + order.getVehicle().getModel() + " " + order.getVehicle().getYear(), body));
      document.add(new Paragraph("VIN / No. serie: " + (order.getVehicle().getVin() == null ? "No registrado" : order.getVehicle().getVin()), body));
      document.add(new Paragraph("Kilometraje: " + (order.getMileageKm() == null ? "No registrado" : order.getMileageKm() + " km") + "    Combustible: " + order.getFuelPercent() + "%", body));
      document.add(new Paragraph("Síntomas reportados: " + order.getSymptoms(), body));
      document.add(new Paragraph("Diagnóstico: " + (order.getDiagnosis() == null || order.getDiagnosis().isBlank() ? "Pendiente" : order.getDiagnosis()), body));
      if (order.getReplacedParts() != null && !order.getReplacedParts().isBlank()) {
        document.add(new Paragraph("Refacciones reemplazadas: " + order.getReplacedParts(), body));
      }
      document.add(new Paragraph("Recibió: " + order.getReceivedBy().getUsername() + "    Responsable de diagnóstico: " + (responsibleName == null ? "Sin asignar" : responsibleName), body));
      document.add(new Paragraph(" "));
      document.add(new Paragraph("Refacciones y servicios", subtitle));
      PdfPTable table = new PdfPTable(new float[] { 6, 34, 10, 18, 18 });
      table.setWidthPercentage(100);
      header(table, "No.", "Descripción", "Cant.", "Precio unitario", "Importe");
      for (WorkOrderItem item : items) {
        cell(table, String.valueOf(item.getPosition()), Element.ALIGN_CENTER);
        cell(table, item.getDescription(), Element.ALIGN_LEFT);
        cell(table, String.valueOf(item.getQuantity()), Element.ALIGN_CENTER);
        cell(table, money(item.getUnitPrice()), Element.ALIGN_RIGHT);
        cell(table, money(item.getLineTotal()), Element.ALIGN_RIGHT);
      }
      if (items.isEmpty()) cell(table, "Sin refacciones registradas", Element.ALIGN_LEFT, 5);
      document.add(table);
      document.add(new Paragraph(" "));
      PdfPTable totals = new PdfPTable(new float[] { 70, 30 });
      totals.setWidthPercentage(45);
      totals.setHorizontalAlignment(Element.ALIGN_RIGHT);
      totalRow(totals, "Subtotal", money(subtotal));
      totalRow(totals, "IVA (16%)", money(tax));
      totalRow(totals, "Total", money(total));
      document.add(totals);
      document.add(new Paragraph(" "));
      document.add(new Paragraph("Firmas", subtitle));
      PdfPTable signatures = new PdfPTable(new float[] { 50, 50 });
      signatures.setWidthPercentage(100);
      signatures.addCell(signatureCell("Firma del cliente", order.getClientSignature()));
      signatures.addCell(signatureCell("Firma del negocio", order.getBusinessSignature()));
      document.add(signatures);
      if (!evidence.isEmpty()) {
        document.add(new Paragraph("Evidencia (" + evidence.size() + " adjunto(s))", subtitle));
        document.add(new Paragraph("Las fotografías de recepción se conservan en el expediente digital de la orden.", small));
      }
      document.close();
      return out.toByteArray();
    } catch (Exception exception) {
      throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "No fue posible generar el PDF");
    }
  }

  private void header(PdfPTable table, String... labels) {
    for (String label : labels) { PdfPCell cell = new PdfPCell(new Phrase(label, FontFactory.getFont(FontFactory.HELVETICA_BOLD, 9))); cell.setBackgroundColor(new Color(36, 90, 70)); cell.setPadding(4); cell.setPhrase(new Phrase(label, FontFactory.getFont(FontFactory.HELVETICA_BOLD, 9, Color.WHITE))); table.addCell(cell); }
  }
  private void cell(PdfPTable table, String value, int alignment) { PdfPCell cell = new PdfPCell(new Phrase(value, body)); cell.setHorizontalAlignment(alignment); cell.setPadding(4); table.addCell(cell); }
  private void cell(PdfPTable table, String value, int alignment, int colspan) { PdfPCell cell = new PdfPCell(new Phrase(value, body)); cell.setHorizontalAlignment(alignment); cell.setPadding(4); cell.setColspan(colspan); table.addCell(cell); }
  private void totalRow(PdfPTable table, String label, String value) { table.addCell(new PdfPCell(new Phrase(label, body))); PdfPCell cell = new PdfPCell(new Phrase(value, body)); cell.setHorizontalAlignment(Element.ALIGN_RIGHT); table.addCell(cell); }
  private PdfPCell signatureCell(String label, byte[] image) {
    PdfPCell cell = new PdfPCell();
    cell.setPadding(6);
    cell.setMinimumHeight(76);
    boolean hasDigitalSignature = false;
    if (image != null && image.length > 0) {
      try {
        Image signature = Image.getInstance(image);
        signature.scaleToFit(150, 50);
        cell.addElement(signature);
        hasDigitalSignature = true;
      } catch (Exception ignored) {
        // Las firmas antiguas ilegibles conservan el espacio para firmar en papel.
      }
    }
    if (!hasDigitalSignature) cell.addElement(new Paragraph("________________________________", small));
    cell.addElement(new Paragraph(hasDigitalSignature ? label : label + " (en papel)", small));
    cell.setVerticalAlignment(Element.ALIGN_BOTTOM);
    return cell;
  }
  private String money(BigDecimal value) { return "$" + String.format("%,.2f", value); }
  private String statusLabel(String status) {
    return switch (status) {
      case WorkOrderPolicy.STATUS_RECEIVED -> "Recibida";
      case WorkOrderPolicy.STATUS_DIAGNOSIS -> "En diagnóstico";
      case WorkOrderPolicy.STATUS_QUOTED -> "Cotizada";
      case WorkOrderPolicy.STATUS_DELIVERED -> "Entregada";
      case WorkOrderPolicy.STATUS_CANCELLED -> "Cancelada";
      default -> status;
    };
  }
}
