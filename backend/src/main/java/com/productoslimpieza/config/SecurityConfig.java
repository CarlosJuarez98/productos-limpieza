package com.productoslimpieza.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpServletResponse;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.authentication.configuration.AuthenticationConfiguration;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.provisioning.InMemoryUserDetailsManager;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.HttpStatusEntryPoint;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

@Configuration
@EnableWebSecurity
public class SecurityConfig {

  @Value("${app.auth.admin.username:admin}")
  private String adminUser;

  @Value("${app.auth.admin.password:1Amorcas23}")
  private String adminPass;

  @Value("${app.auth.mama.username:mama}")
  private String mamaUser;

  @Value("${app.auth.mama.password:1Mama23}")
  private String mamaPass;

  @Value("${app.auth.eloisa.username:eloisa}")
  private String eloisaUser;

  @Value("${app.auth.eloisa.password:1Eloisa23}")
  private String eloisaPass;

  @Value("${app.auth.overrides-file}")
  private String overridesFile;

  @Value("${app.cors.allowed-origins}")
  private String allowedOrigins;

  @Bean
  PasswordEncoder passwordEncoder() {
    return new BCryptPasswordEncoder();
  }

  @Bean
  UserDetailsService userDetailsService(PasswordEncoder encoder) {
    Map<String, String> overrides =
        AuthPasswordOverrides.load(Path.of(overridesFile).toAbsolutePath().normalize());
    String adminPlain =
        AuthPasswordOverrides.resolvePassword(adminUser, adminPass, overrides);
    String mamaPlain = AuthPasswordOverrides.resolvePassword(mamaUser, mamaPass, overrides);
    String eloisaPlain =
        AuthPasswordOverrides.resolvePassword(eloisaUser, eloisaPass, overrides);
    UserDetails admin = User.withUsername(adminUser.trim().toLowerCase())
        .password(encoder.encode(adminPlain))
        .roles("ADMIN")
        .build();
    UserDetails mama = User.withUsername(mamaUser.trim().toLowerCase())
        .password(encoder.encode(mamaPlain))
        .roles("USER")
        .build();
    UserDetails eloisa = User.withUsername(eloisaUser.trim().toLowerCase())
        .password(encoder.encode(eloisaPlain))
        .roles("USER")
        .build();
    return new InMemoryUserDetailsManager(admin, mama, eloisa);
  }

  @Bean
  LoginRateLimitFilter loginRateLimitFilter() {
    return new LoginRateLimitFilter();
  }

  @Bean
  AuthenticationManager authenticationManager(AuthenticationConfiguration config) throws Exception {
    return config.getAuthenticationManager();
  }

  @Bean
  SecurityContextRepository securityContextRepository() {
    return new HttpSessionSecurityContextRepository();
  }

  @Bean
  SecurityFilterChain filterChain(
      HttpSecurity http,
      ObjectMapper mapper,
      SecurityContextRepository securityContextRepository,
      LoginRateLimitFilter loginRateLimitFilter) throws Exception {
    http
        .cors(Customizer.withDefaults())
        .csrf(csrf -> csrf.disable())
        .addFilterBefore(loginRateLimitFilter, UsernamePasswordAuthenticationFilter.class)
        .securityContext(sc -> sc.securityContextRepository(securityContextRepository))
        .sessionManagement(sm -> sm.sessionCreationPolicy(SessionCreationPolicy.IF_REQUIRED))
        .authorizeHttpRequests(auth -> auth
            .requestMatchers(HttpMethod.POST, "/api/auth/login").permitAll()
            .requestMatchers(HttpMethod.GET, "/api/auth/me").permitAll()
            .requestMatchers(HttpMethod.GET, "/api/health").permitAll()
            .requestMatchers(HttpMethod.POST, "/api/auth/logout").permitAll()
            .requestMatchers(HttpMethod.GET, "/api/publicidad/galeria/archivo/**").permitAll()
            .requestMatchers(HttpMethod.HEAD, "/api/publicidad/galeria/archivo/**").permitAll()
            .requestMatchers(HttpMethod.GET, "/api/publicidad/media/**").permitAll()
            .requestMatchers(HttpMethod.HEAD, "/api/publicidad/media/**").permitAll()
            .requestMatchers(HttpMethod.GET, "/api/publicidad/categorias/archivo/**").permitAll()
            .requestMatchers(HttpMethod.HEAD, "/api/publicidad/categorias/archivo/**").permitAll()
            // Solo el administrador cambia los menus de cada usuario.
            .requestMatchers("/api/permisos/usuarios", "/api/permisos/usuarios/**").hasRole("ADMIN")
            .requestMatchers("/api/**").authenticated()
            .anyRequest().permitAll())
        .exceptionHandling(ex -> ex
            .authenticationEntryPoint(new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED))
            .accessDeniedHandler((req, res, e) -> {
              res.setStatus(HttpServletResponse.SC_FORBIDDEN);
              res.setContentType(MediaType.APPLICATION_JSON_VALUE);
              mapper.writeValue(res.getOutputStream(), Map.of("error", "Acceso denegado"));
            }))
        .logout(logout -> logout.disable())
        .httpBasic(basic -> basic.disable())
        .formLogin(form -> form.disable());
    return http.build();
  }

  @Bean
  CorsConfigurationSource corsConfigurationSource() {
    CorsConfiguration config = new CorsConfiguration();
    List<String> origins = Arrays.stream(allowedOrigins.split(","))
        .map(String::trim)
        .filter(s -> !s.isEmpty())
        .toList();
    // Patrones: permite cel en WiFi (192.168.x.x:4202) sin listar cada IP.
    config.setAllowedOriginPatterns(origins);
    config.setAllowedMethods(List.of("GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"));
    config.setAllowedHeaders(List.of("*"));
    config.setAllowCredentials(true);
    config.setMaxAge(3600L);
    UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
    source.registerCorsConfiguration("/api/**", config);
    return source;
  }
}
