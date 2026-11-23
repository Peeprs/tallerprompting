package mx.portaltransporte.security;

import jakarta.servlet.*;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentLinkedDeque;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;

// Actor: sistema protege endpoints de autenticación contra fuerza bruta.
// Rate limiting por IP: máximo 15 intentos por minuto para /auth/login y /auth/recovery/*.
// Emite cabeceras estándar X-RateLimit-* y Retry-After según RFC y CWE-307.
@Component
public class RateLimitingFilter implements Filter {
  private static final int MAX_REQUESTS_PER_MINUTE = 15;
  private static final long WINDOW_MS = 60_000L;
  private final ConcurrentHashMap<String, ConcurrentLinkedDeque<Long>> requestCounts = new ConcurrentHashMap<>();

  @Override
  public void doFilter(ServletRequest servletRequest, ServletResponse servletResponse, FilterChain chain)
      throws IOException, ServletException {
    HttpServletRequest request = (HttpServletRequest) servletRequest;
    HttpServletResponse response = (HttpServletResponse) servletResponse;

    String uri = request.getRequestURI();
    if (isProtectedPath(uri, request.getMethod())) {
      String clientIp = extractClientIp(request);
      long now = System.currentTimeMillis();

      ConcurrentLinkedDeque<Long> timestamps = requestCounts.computeIfAbsent(clientIp, k -> new ConcurrentLinkedDeque<>());
      cleanExpired(timestamps, now);

      if (timestamps.size() >= MAX_REQUESTS_PER_MINUTE) {
        response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.setHeader("Retry-After", "60");
        response.setHeader("X-RateLimit-Limit", String.valueOf(MAX_REQUESTS_PER_MINUTE));
        response.setHeader("X-RateLimit-Remaining", "0");
        response.getWriter().write("{\"code\":\"TOO_MANY_REQUESTS\",\"message\":\"Demasiados intentos. Espera 1 minuto antes de reintentar.\"}");
        return;
      }

      timestamps.addLast(now);
      int remaining = Math.max(0, MAX_REQUESTS_PER_MINUTE - timestamps.size());
      response.setHeader("X-RateLimit-Limit", String.valueOf(MAX_REQUESTS_PER_MINUTE));
      response.setHeader("X-RateLimit-Remaining", String.valueOf(remaining));
    }

    chain.doFilter(servletRequest, servletResponse);
  }

  private boolean isProtectedPath(String uri, String method) {
    if (!"POST".equalsIgnoreCase(method)) return false;
    return uri.contains("/api/v1/auth/login") || uri.contains("/api/v1/auth/recovery");
  }

  private String extractClientIp(HttpServletRequest request) {
    String xff = request.getHeader("X-Forwarded-For");
    if (xff != null && !xff.isBlank()) {
      return xff.split(",")[0].trim();
    }
    String cfIp = request.getHeader("CF-Connecting-IP");
    if (cfIp != null && !cfIp.isBlank()) {
      return cfIp.trim();
    }
    return request.getRemoteAddr();
  }

  private void cleanExpired(ConcurrentLinkedDeque<Long> deque, long now) {
    while (!deque.isEmpty() && (now - deque.peekFirst()) > WINDOW_MS) {
      deque.pollFirst();
    }
  }
}
