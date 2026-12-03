package pl.wnioski.uzytkownik;

import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Logowanie ({@code POST /api/auth/login}) i wylogowanie ({@code POST /api/auth/logout})
 * obsługuje Spring Security — patrz SecurityConfig.
 */
@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final UzytkownicyService service;

    public AuthController(UzytkownicyService service) {
        this.service = service;
    }

    /**
     * Pusty endpoint, którego wywołanie gwarantuje ustawienie ciasteczka XSRF-TOKEN
     * (np. przed logowaniem, gdy token został unieważniony przy wylogowaniu).
     */
    @GetMapping("/csrf")
    ResponseEntity<Void> csrf() {
        return ResponseEntity.noContent().build();
    }

    /** Dane zalogowanego użytkownika (401, jeśli nikt nie jest zalogowany). */
    @GetMapping("/me")
    UzytkownikDto ja(@AuthenticationPrincipal BiezacyUzytkownik ja) {
        return service.pobierz(ja.login());
    }
}
