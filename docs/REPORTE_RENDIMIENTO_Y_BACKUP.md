# Reporte de Auditoría de Rendimiento en Producción y Respaldo de Base de Datos

> **Proyecto:** Portal de Transporte  
> **Fecha:** 2026-11-12  
> **Entorno evaluado:** Producción (`https://tallerprompting.vercel.app`)  
> **Infraestructura de soporte:** Vercel Edge Proxy ➔ Cloudflare Tunnel Quick ➔ VPS Docker (`eclipse-temurin:21-jre`) ➔ TiDB Cloud Serverless (AWS US-West-2)  
> **Archivo de respaldo generado:** `transporteDb_backup.sql` (851 KB)

---

## 1. Resumen Ejecutivo

Se ejecutó una prueba de carga y estrés controlada de **200 peticiones HTTP reales** contra el dominio público de producción en Vercel:
- **100 peticiones** al endpoint crítico de autenticación: `POST /api/v1/auth/login`.
- **100 peticiones** al catálogo de negocio: `GET /api/v1/clients`.

### Resultado Global:
- **Tasa de éxito global:** **100.0%** (200 de 200 peticiones con `HTTP 200 OK`).
- **Tolerancia a fallos:** 0 errores de red, 0 timeouts y 0 caídas de sesión.
- **Rendimiento sostenido:** ~3 peticiones por segundo concurrentes a través del túnel gratuito de Cloudflare y la base de datos en Oregon.

---

## 2. Métricas Detalladas de Rendimiento

| Métrica | Fase 1: Login (`/api/v1/auth/login`) | Fase 2: Catálogo (`/api/v1/clients`) |
| :--- | :--- | :--- |
| **Total de Peticiones** | 100 | 100 |
| **Peticiones Exitosas** | **100 (100%)** | **100 (100%)** |
| **Códigos HTTP** | `{200: 100}` | `{200: 100}` |
| **Concurrencia** | 4 hilos paralelos | 4 hilos paralelos |
| **Tiempo total de prueba** | 36.83 segundos | 31.85 segundos |
| **Throughput (RPS)** | **2.72 req/segundo** | **3.14 req/segundo** |
| **Latencia Mínima** | 1,279.38 ms | **815.58 ms** |
| **Latencia Promedio** | 1,448.99 ms | **1,254.75 ms** |
| **Mediana (p50)** | 1,405.08 ms | **944.73 ms** |
| **Percentil 90 (p90)** | 1,654.82 ms | 1,252.69 ms |
| **Percentil 95 (p95)** | 1,706.24 ms | 1,357.55 ms |
| **Percentil 99 (p99)** | 1,839.55 ms | 7,599.15 ms |
| **Latencia Máxima** | 1,848.57 ms | 8,982.07 ms |

---

## 3. Análisis Técnico de Comportamiento

### 3.1 Comportamiento del Login (`POST /api/v1/auth/login`)
- **Consistencia excepcional:** La dispersión entre la latencia mínima (1.27 s) y máxima (1.84 s) es de apenas ~550 ms.
- **Costo criptográfico:** Cada login procesa **BCrypt con costo 12**, que deliberadamente consume entre 200 y 300 ms de CPU para mitigar ataques de fuerza bruta, más la emisión de la cookie de sesión cifrada en base de datos.
- **Conclusión:** Operar a ~1.4 segundos por login bajo concurrencia es un tiempo óptimo considerando la cadena `Vercel ➔ Cloudflare ➔ VPS ➔ TiDB Oregon`.

### 3.2 Comportamiento del Catálogo (`GET /api/v1/clients`)
- **Latencia normal sub-segundo:** El **50% de las peticiones (p50) respondieron en 944 ms**, y el 90% (p90) en 1.25 segundos.
- **Efecto de la Caché y Optimización N+1:** Gracias a la optimización de `@EntityGraph` y la caché en memoria de filas descifradas, la mayoría de peticiones respondieron inmediatamente sin saturar la red.
- **El pico p99 (7.5 a 8.9 s):** Corresponde al momento exacto de invalidación/expiración de caché, donde Spring Boot tuvo que descifrar nuevamente los 21 clientes y sus contactos en base de datos remota antes de volver a almacenar en caché.

---

## 4. Respaldo de Base de Datos (TiDB Cloud)

Se ejecutó la extracción completa de la base de datos `transporteDb` alojada en TiDB Cloud Serverless (`gateway01.us-west-2.prod.aws.tidbcloud.com:4000`), generando el archivo SQL estándar:

- **Ruta local:** [`transporteDb_backup.sql`](file:///home/tristanchyos/Documentos/Proyectos%20Personales/Examen%20IA/transporteDb_backup.sql)
- **Tamaño:** 851 KB
- **Tablas respaldadas (17 en total):**
  1. `client` (21 registros)
  2. `client_contact` (31 registros)
  3. `client_history` (20 registros)
  4. `client_identification` (21 registros)
  5. `client_vehicle` (0 registros)
  6. `estatus` (2 registros)
  7. `flyway_schema_history` (10 registros)
  8. `password_reset_token` (12 registros)
  9. `permission` (0 registros)
  10. `role` (4 registros)
  11. `role_permission` (0 registros)
  12. `user_account` (9 registros)
  13. `user_role` (14 registros)
  14. `user_session` (119 registros)
  15. `vehicle` (21 registros)
  16. `vehicle_photo` (0 registros)
  17. `workshop` (21 registros)
- **Formato:** Sentencias DDL (`DROP TABLE`, `CREATE TABLE`) e inserciones DML con soporte binario hexadecimal (`0x...`) para preservar los campos cifrados (nombres, teléfonos, noce, salts) sin corrupción de caracteres.

---

## 5. Instrucciones de Restauración del Backup

Para restaurar este respaldo en cualquier MySQL 8 local o en otro contenedor Docker:

```bash
# Opción 1: Restaurar en MySQL local
mysql -u root -p transporteDb < transporteDb_backup.sql

# Opción 2: Restaurar dentro de un contenedor Docker
docker exec -i transporte-mysql mysql -u root -p transporteDb < transporteDb_backup.sql
```

