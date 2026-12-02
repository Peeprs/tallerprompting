-- Ordenes de taller: recepcion, evidencia, traspaso a diagnostico, refacciones, firmas y PDF.
-- Actor: RECEPCIONISTA registra, ADMINISTRADOR cancela, MECANICO dictamina. Tecnica: folio unico por dia.
CREATE TABLE work_order (
  id BINARY(16) NOT NULL,
  folio VARCHAR(24) NOT NULL,
  client_id BINARY(16) NOT NULL,
  vehicle_id BINARY(16) NOT NULL,
  workshop_id BINARY(16) NULL,
  status VARCHAR(24) NOT NULL,
  mileage_km INT NULL,
  fuel_percent SMALLINT NOT NULL,
  symptoms VARCHAR(1200) NOT NULL,
  entry_date DATE NOT NULL,
  exit_date DATE NULL,
  diagnosis VARCHAR(2000) NULL,
  responsible_user_id BINARY(16) NULL,
  received_by_id BINARY(16) NOT NULL,
  order_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  client_signature_blob LONGBLOB NULL,
  client_signature_mime VARCHAR(40) NULL,
  business_signature_blob LONGBLOB NULL,
  business_signature_mime VARCHAR(40) NULL,
  pdf_blob LONGBLOB NULL,
  pdf_name VARCHAR(160) NULL,
  transferred_at TIMESTAMP(6) NULL,
  quoted_at TIMESTAMP(6) NULL,
  delivered_at TIMESTAMP(6) NULL,
  cancelled_at TIMESTAMP(6) NULL,
  cancel_reason VARCHAR(280) NULL,
  created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  CONSTRAINT uk_work_order_folio UNIQUE (folio),
  CONSTRAINT ck_work_order_fuel CHECK (fuel_percent BETWEEN 0 AND 100),
  CONSTRAINT fk_work_order_client FOREIGN KEY (client_id) REFERENCES client(id),
  CONSTRAINT fk_work_order_vehicle FOREIGN KEY (vehicle_id) REFERENCES vehicle(id),
  CONSTRAINT fk_work_order_workshop FOREIGN KEY (workshop_id) REFERENCES workshop(id),
  CONSTRAINT fk_work_order_responsible FOREIGN KEY (responsible_user_id) REFERENCES user_account(id),
  CONSTRAINT fk_work_order_received FOREIGN KEY (received_by_id) REFERENCES user_account(id)
);
CREATE INDEX idx_work_order_client ON work_order (client_id);
CREATE INDEX idx_work_order_vehicle ON work_order (vehicle_id);
CREATE INDEX idx_work_order_status ON work_order (status);
CREATE INDEX idx_work_order_responsible ON work_order (responsible_user_id);

-- Contador diario del folio. Actor: sistema. Tecnica: bloqueo pesimista evita folios repetidos.
CREATE TABLE work_order_folio (
  seq_date DATE NOT NULL,
  last_number INT NOT NULL,
  PRIMARY KEY (seq_date)
);

-- Refacciones de la cotizacion, de 1 a N por orden. Actor: RECEPCIONISTA.
CREATE TABLE work_order_item (
  id BINARY(16) NOT NULL,
  work_order_id BINARY(16) NOT NULL,
  position SMALLINT NOT NULL,
  description VARCHAR(200) NOT NULL,
  quantity INT NOT NULL,
  unit_price DECIMAL(12,2) NOT NULL,
  PRIMARY KEY (id),
  CONSTRAINT uk_work_order_item_position UNIQUE (work_order_id, position),
  CONSTRAINT ck_work_order_item_quantity CHECK (quantity > 0),
  CONSTRAINT fk_work_order_item_order FOREIGN KEY (work_order_id) REFERENCES work_order(id) ON DELETE CASCADE
);

-- Evidencia fotografica adjunta a la orden. Actor: RECEPCIONISTA.
CREATE TABLE work_order_evidence (
  id BINARY(16) NOT NULL,
  work_order_id BINARY(16) NOT NULL,
  position SMALLINT NOT NULL,
  evidence_blob LONGBLOB NOT NULL,
  evidence_mime VARCHAR(40) NOT NULL,
  evidence_name VARCHAR(160) NOT NULL,
  PRIMARY KEY (id),
  CONSTRAINT uk_work_order_evidence_position UNIQUE (work_order_id, position),
  CONSTRAINT fk_work_order_evidence_order FOREIGN KEY (work_order_id) REFERENCES work_order(id) ON DELETE CASCADE
);
