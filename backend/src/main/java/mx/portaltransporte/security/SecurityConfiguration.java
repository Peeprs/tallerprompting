package mx.portaltransporte.security;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.*;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.web.cors.*;
import java.util.List;

@Configuration @EnableMethodSecurity @EnableConfigurationProperties({CryptoProperties.class, FrontendProperties.class, SessionProperties.class, mx.portaltransporte.auth.RecoveryProperties.class, mx.portaltransporte.config.AdminSeedProperties.class})
public class SecurityConfiguration {
  @Bean PasswordEncoder passwordEncoder() { return new BCryptPasswordEncoder(12); }

  @Bean FilterRegistrationBean<SessionAuthenticationFilter> sessionFilterRegistration(SessionAuthenticationFilter filter) {
    FilterRegistrationBean<SessionAuthenticationFilter> registration = new FilterRegistrationBean<>(filter);
    registration.setEnabled(false);
    return registration;
  }

  @Bean FilterRegistrationBean<RateLimitingFilter> rateLimitingFilterRegistration(RateLimitingFilter filter) {
    FilterRegistrationBean<RateLimitingFilter> registration = new FilterRegistrationBean<>(filter);
    registration.setEnabled(false);
    return registration;
  }

  @Bean SecurityFilterChain securityFilterChain(HttpSecurity http, SessionAuthenticationFilter sessionFilter, RateLimitingFilter rateFilter, FrontendProperties props) throws Exception {
    return http
      .csrf(csrf -> csrf.disable())
      .cors(cors -> cors.configurationSource(corsConfigurationSource(props)))
      .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
      .headers(headers -> headers
        .frameOptions(frame -> frame.deny())
        .contentTypeOptions(content -> {})
        .cacheControl(cache -> {})
        .httpStrictTransportSecurity(hsts -> hsts.includeSubDomains(true).maxAgeInSeconds(31536000))
      )
      .authorizeHttpRequests(auth -> auth
        .dispatcherTypeMatchers(jakarta.servlet.DispatcherType.ERROR).permitAll()
        .requestMatchers("/api/v1/auth/**", "/actuator/health", "/actuator/health/**").permitAll()
        .anyRequest().authenticated()
      )
      .addFilterBefore(rateFilter, org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter.class)
      .addFilterBefore(sessionFilter, org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter.class)
      .build();
  }

  @Bean CorsConfigurationSource corsConfigurationSource(FrontendProperties props) {
    CorsConfiguration config = new CorsConfiguration();
    // Restringe orígenes a localhost y al dominio oficial de Vercel (sin comodín genérico *.vercel.app para evitar CWE-942)
    config.setAllowedOriginPatterns(List.of(
      "http://localhost:*",
      "http://127.0.0.1:*"
    ));
    config.setAllowedOrigins(List.of(
      "https://tallerprompting.vercel.app"
    ));
    if (props.frontendOrigin() != null && !props.frontendOrigin().isBlank() && !config.getAllowedOrigins().contains(props.frontendOrigin())) {
      config.addAllowedOrigin(props.frontendOrigin());
    }
    config.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
    config.setAllowedHeaders(List.of("*"));
    config.setExposedHeaders(List.of("X-Request-Id", "X-Trace-Id", "X-RateLimit-Limit", "X-RateLimit-Remaining", "Retry-After"));
    config.setAllowCredentials(true);
    UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
    source.registerCorsConfiguration("/**", config);
    return source;
  }
}
