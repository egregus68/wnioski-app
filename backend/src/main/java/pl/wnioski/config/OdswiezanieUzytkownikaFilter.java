package pl.wnioski.config;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.web.filter.OncePerRequestFilter;
import pl.wnioski.uzytkownik.BiezacyUzytkownik;
import pl.wnioski.uzytkownik.UzytkownicyService;

/**
 * Przy każdym żądaniu wczytuje zalogowanego użytkownika z bazy, aby zmiana roli lub dezaktywacja konta
 * przez administratora działała od razu, a nie dopiero po ponownym zalogowaniu.
 */
class OdswiezanieUzytkownikaFilter extends OncePerRequestFilter {

    private final UzytkownicyService uzytkownicy;

    OdswiezanieUzytkownikaFilter(UzytkownicyService uzytkownicy) {
        this.uzytkownicy = uzytkownicy;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
            throws ServletException, IOException {
        var ctx = SecurityContextHolder.getContext();
        if (ctx.getAuthentication() != null && ctx.getAuthentication().getPrincipal() instanceof BiezacyUzytkownik ja) {
            BiezacyUzytkownik aktualny = null;
            try {
                aktualny = (BiezacyUzytkownik) uzytkownicy.loadUserByUsername(ja.login());
            } catch (UsernameNotFoundException ignored) {
                // konto usunięte — traktujemy jak wylogowanie
            }
            if (aktualny == null || !aktualny.isEnabled()) {
                SecurityContextHolder.clearContext();
                var sesja = req.getSession(false);
                if (sesja != null) sesja.invalidate();
            } else if (aktualny.rola() != ja.rola()) {
                var nowy = SecurityContextHolder.createEmptyContext();
                nowy.setAuthentication(UsernamePasswordAuthenticationToken.authenticated(
                        aktualny, null, aktualny.getAuthorities()));
                SecurityContextHolder.setContext(nowy);
            }
        }
        chain.doFilter(req, res);
    }
}
