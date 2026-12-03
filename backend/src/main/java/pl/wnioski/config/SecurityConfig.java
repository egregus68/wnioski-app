package pl.wnioski.config;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.DisabledException;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.crypto.factory.PasswordEncoderFactories;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.ExceptionTranslationFilter;
import org.springframework.security.web.authentication.logout.HttpStatusReturningLogoutSuccessHandler;
import org.springframework.security.web.csrf.CsrfException;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.security.web.csrf.CsrfFilter;
import org.springframework.web.filter.OncePerRequestFilter;
import pl.wnioski.blad.OdpowiedzBledu;
import pl.wnioski.uzytkownik.BiezacyUzytkownik;
import pl.wnioski.uzytkownik.UzytkownicyService;
import tools.jackson.databind.json.JsonMapper;

/**
 * Logowanie sesyjne (ciasteczko JSESSIONID) z ochroną CSRF w wariancie dla SPA:
 * serwer ustawia ciasteczko XSRF-TOKEN, a Angular odsyła je w nagłówku X-XSRF-TOKEN.
 */
@Configuration
public class SecurityConfig {

    @Bean
    PasswordEncoder passwordEncoder() {
        return PasswordEncoderFactories.createDelegatingPasswordEncoder();
    }

    @Bean
    SecurityFilterChain securityFilterChain(HttpSecurity http, JsonMapper json, UzytkownicyService uzytkownicy)
            throws Exception {
        http.authorizeHttpRequests(a -> a
                        .requestMatchers(HttpMethod.POST, "/api/auth/login").permitAll()
                        .requestMatchers("/api/health", "/api/auth/csrf").permitAll()
                        .requestMatchers("/api/uzytkownicy/**", "/h2-console/**").hasRole("ADMIN")
                        .requestMatchers("/api/**").authenticated()
                        .anyRequest().permitAll())
                .csrf(c -> c.spa().ignoringRequestMatchers("/h2-console/**"))
                .addFilterAfter(new CsrfCookieFilter(), CsrfFilter.class)
                .headers(h -> h.frameOptions(f -> f.sameOrigin()))
                .formLogin(f -> f
                        .loginPage("/logowanie")
                        .loginProcessingUrl("/api/auth/login")
                        .usernameParameter("login")
                        .passwordParameter("haslo")
                        .successHandler((req, res, auth) -> {
                            var ja = (BiezacyUzytkownik) auth.getPrincipal();
                            // po zalogowaniu token CSRF jest wymieniany — od razu wysyłamy nowy
                            if (req.getAttribute(CsrfToken.class.getName()) instanceof CsrfToken t) t.getToken();
                            wyslij(json, res, HttpStatus.OK, uzytkownicy.pobierz(ja.login()));
                        })
                        .failureHandler((req, res, e) -> wyslij(json, res, HttpStatus.UNAUTHORIZED,
                                new OdpowiedzBledu(e instanceof DisabledException
                                        ? "Konto jest nieaktywne. Skontaktuj się z administratorem."
                                        : "Niepoprawny login lub hasło."))))
                .logout(l -> l
                        .logoutUrl("/api/auth/logout")
                        .logoutSuccessHandler(new HttpStatusReturningLogoutSuccessHandler(HttpStatus.NO_CONTENT)))
                .exceptionHandling(e -> e
                        .authenticationEntryPoint((req, res, ex) ->
                                wyslij(json, res, HttpStatus.UNAUTHORIZED, new OdpowiedzBledu("Zaloguj się.")))
                        .accessDeniedHandler((req, res, ex) -> wyslij(json, res, HttpStatus.FORBIDDEN,
                                new OdpowiedzBledu(ex instanceof CsrfException
                                        ? "Sesja wygasła lub token bezpieczeństwa jest nieaktualny. Odśwież stronę."
                                        : "Brak uprawnień."))))
                .addFilterBefore(new OdswiezanieUzytkownikaFilter(uzytkownicy), ExceptionTranslationFilter.class);
        return http.build();
    }

    private static void wyslij(JsonMapper json, HttpServletResponse res, HttpStatus status, Object tresc)
            throws IOException {
        res.setStatus(status.value());
        res.setContentType(MediaType.APPLICATION_JSON_VALUE);
        res.setCharacterEncoding("UTF-8");
        json.writeValue(res.getOutputStream(), tresc);
    }

    /** Wymusza wysłanie ciasteczka XSRF-TOKEN, żeby Angular mógł je odczytać przed pierwszym zapisem. */
    static final class CsrfCookieFilter extends OncePerRequestFilter {
        @Override
        protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
                throws ServletException, IOException {
            if (req.getAttribute(CsrfToken.class.getName()) instanceof CsrfToken token) token.getToken();
            chain.doFilter(req, res);
        }
    }
}
