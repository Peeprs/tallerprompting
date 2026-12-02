package mx.portaltransporte.repository;

import jakarta.persistence.LockModeType;
import java.time.LocalDate;
import java.util.Optional;
import mx.portaltransporte.domain.WorkOrderFolio;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface WorkOrderFolioRepository extends JpaRepository<WorkOrderFolio, LocalDate> {
  // Crea el contador del dia si no existe sin fallar por concurrencia. Actor: sistema. Tecnica: ON DUPLICATE KEY.
  @Modifying
  @Query(value = "INSERT INTO work_order_folio (seq_date, last_number) VALUES (:date, 0) ON DUPLICATE KEY UPDATE last_number = last_number", nativeQuery = true)
  void ensureRow(@Param("date") LocalDate date);
  // Bloquea el contador del dia para no repetir folios. Actor: sistema. Tecnica: PESSIMISTIC_WRITE.
  @Lock(LockModeType.PESSIMISTIC_WRITE)
  @Query("select f from WorkOrderFolio f where f.seqDate = :date")
  Optional<WorkOrderFolio> findForUpdate(@Param("date") LocalDate date);
}
